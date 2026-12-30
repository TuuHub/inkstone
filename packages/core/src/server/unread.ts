// What agents changed and the owner has not looked at yet. Each edit is kept
// with the state it was made on, so it can be taken back on its own: whatever
// the owner wrote before, after or in between stays. What each of several agents
// did can be looked at, kept and taken back without the others' too, and so can
// what was done for one matter.

import * as Y from 'yjs';

import { changeIn } from '../../../merge/src/yjs.ts';
import { mergeRecord } from '../shared/merge.ts';
import type { Job, Part, Post, Unread } from '../shared/model.ts';
import type { Store } from './store.ts';

const isTold = (field: string) => !field.startsWith('madeFrom:');
interface Row { id: number; post: string; body: string | null; before: Uint8Array | null; data: Uint8Array | null; fields: string | null; by: string; at: string; why: string; kept: string }
type FieldChange = Record<string, { from: unknown; to: unknown }>;

/** One agent, or several whose changes go together. */
type Whose = string | readonly string[];

const AGENT = 'agent';
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What a field is without this one change to it. A tag or a word that came since stays. */
const less = (key: string, value: unknown, { from, to }: { from: unknown; to: unknown }): unknown => mergeRecord({ [key]: to }, { [key]: from }, { [key]: value }, () => true).set[key];

export class UnreadEdits {
  constructor(private store: Store) {}

  /** `by`: only this agent's, or these ones'. `why`: only what it did for that. */
  private rows(post: string, by?: Whose, why?: string): Row[] {
    const agents = by === undefined ? null : [by].flat();
    return this.all(post).filter((row) => !row.kept && (!agents || agents.includes(row.by)) && (why === undefined || row.why === why));
  }

  /** Also what was kept a moment ago and may be asked for again. */
  private all = (post: string): Row[] => this.store.db.query<Row, [string]>('SELECT * FROM agent_edits WHERE post = ? ORDER BY id').all(post);

  private tell(post: string): void {
    const rows = this.rows(post);
    const all = <T>(values: T[]) => [...new Set(values)];
    const unread: Unread | null = rows.length === 0 ? null : {
      by: all(rows.map((row) => row.by)),
      at: rows.at(-1)!.at,
      bodies: all(rows.flatMap((row) => row.body ?? [])),
      fields: all(rows.flatMap((row) => (row.fields ? Object.keys(JSON.parse(row.fields) as FieldChange).filter(isTold) : []))),
      jobs: [...new Map(rows.map(({ by, why, at }): [string, Job] => [`${by}\n${why}`, { by, why, at }])).values()],
    };
    this.store.set('post', post, { unread });
  }

  noteBody(post: string, body: string, before: Uint8Array, data: Uint8Array, by: string, why = ''): void {
    this.store.db.query('INSERT INTO agent_edits (post, body, before, data, by, at, why) VALUES (?, ?, ?, ?, ?, ?, ?)').run(post, body, before, data, by, new Date().toISOString(), why);
    this.tell(post);
  }

  noteFields(before: Post, set: Record<string, unknown>, by: string, why = ''): void {
    const change: FieldChange = {};
    for (const [key, to] of Object.entries(set)) {
      const from = (before as unknown as Record<string, unknown>)[key] ?? (key.includes(':') ? '' : null);
      if (!same(from, to)) change[key] = { from, to };
    }
    if (!Object.keys(change).length) return;
    this.store.db.query('INSERT INTO agent_edits (post, fields, by, at, why) VALUES (?, ?, ?, ?, ?)').run(before.id, JSON.stringify(change), by, new Date().toISOString(), why);
    this.tell(before.id);
  }

  /** What a translation was made from goes back with what was written in it, and is nothing to be told of by itself. */
  noteMade(before: Post, set: Record<string, unknown>, by: string, why = ''): void {
    if (this.rows(before.id, by, why).some(({ body }) => body)) this.noteFields(before, set, by, why);
  }

  /** What each did, in the order they began. */
  parts(post: string, whose?: string, why?: string): Part[] {
    return [...Map.groupBy(this.rows(post, whose, why), ({ by }) => by)].map(([by, rows]) => {
      const fields: FieldChange = {};
      for (const row of rows) {
        for (const [key, { from, to }] of Object.entries(row.fields ? (JSON.parse(row.fields) as FieldChange) : {})) fields[key] = { from: key in fields ? fields[key]!.from : from, to };
      }
      return { by, at: rows.at(-1)!.at, bodies: [...new Set(rows.flatMap((row) => row.body ?? []))], fields: Object.fromEntries(Object.entries(fields).filter(([key, { from, to }]) => isTold(key) && !same(from, to))) };
    });
  }

  /** The text as it would stand had no agent, or not this one, touched it since the owner last looked. */
  without(post: string, body: string, by?: string, why?: string): Y.Doc | null { return this.undoing(post, body, by, why)?.doc ?? null; }

  /** The same, and the change that takes it there from how it stands. */
  private undoing(post: string, body: string, by?: Whose, why?: string): { doc: Y.Doc; change: Uint8Array | null } | null {
    const rows = this.rows(post, by, why).filter((row) => row.body === body);
    if (!rows.length) return null;
    const doc = new Y.Doc();
    // The same steps in the same order, so that Yjs can tell whose is whose.
    Y.applyUpdate(doc, rows[0]!.before!);
    const undo = new Y.UndoManager(doc.getXmlFragment('default'), { trackedOrigins: new Set([AGENT]), captureTimeout: Infinity });
    for (const row of rows) {
      Y.applyUpdate(doc, row.before!);
      Y.applyUpdate(doc, row.data!, AGENT);
    }
    Y.applyUpdate(doc, this.store.body(body).state);
    const change = changeIn(doc, () => { while (undo.undo()) { /* until there is nothing of theirs left */ } });
    undo.destroy();
    return { doc, change };
  }

  /** Gives back what `unkeep` goes by, or null when there was nothing. */
  keep(post: string, whose?: Whose, why?: string): string | null {
    const rows = this.rows(post, whose, why);
    if (!rows.length) return null;
    const kept = `${new Date().toISOString()} ${crypto.randomUUID()}`;
    this.store.db.transaction(() => {
      this.store.letGoKept();
      for (const { id } of rows) this.store.db.query('UPDATE agent_edits SET kept = ? WHERE id = ?').run(kept, id);
    })();
    this.tell(post);
    return kept;
  }

  /** It is to be looked over again after all, as if nobody had kept it. Gives back whose it is: nobody's when it was too long ago. */
  unkeep(post: string, kept: string): string[] {
    const rows = kept ? this.all(post).filter((row) => row.kept === kept) : [];
    if (!rows.length) return [];
    this.store.db.query("UPDATE agent_edits SET kept = '' WHERE post = ? AND kept = ?").run(post, kept);
    this.tell(post);
    return [...new Set(rows.map(({ by }) => by))];
  }

  /** Of several at once, for where one wrote over another it is only together that nothing of them stays. */
  takeBack(post: string, by = 'owner', whose?: Whose, why?: string): void {
    const rows = this.rows(post, whose, why);
    if (!rows.length) return;
    for (const body of new Set(rows.flatMap((row) => row.body ?? []))) {
      const { change } = this.undoing(post, body, whose, why)!;
      if (change) this.store.write(body, change, by);
    }
    this.passOn(post, rows);
    const record = this.store.get('post', post) as unknown as Record<string, unknown> | null;
    const back: Record<string, unknown> = {};
    // Newest first, so a field changed twice ends where it began.
    for (const row of record ? rows.reverse() : []) {
      for (const [key, { from, to }] of Object.entries(row.fields ? (JSON.parse(row.fields) as FieldChange) : {})) {
        back[key] = less(key, key in back ? back[key] : record![key], { from, to });
      }
    }
    for (const key of Object.keys(back)) if (same(back[key], record![key])) delete back[key];
    while (Object.keys(back).length) {
      const done = this.store.apply({ id: crypto.randomUUID(), model: 'post', record: post, op: 'update', set: back, at: new Date().toISOString() }, by);
      if (!('refused' in done)) break;
      // What cannot go back, such as an address somebody else took, stays. The rest can.
      const stays = done.refused === 'live' ? ['space', 'under'] : [done.refused];
      if (!stays.some((key) => key in back)) break;
      for (const key of stays) delete back[key];
    }
    this.store.db.transaction(() => { for (const { id } of rows) this.store.db.query('DELETE FROM agent_edits WHERE id = ?').run(id); })();
    this.tell(post);
  }

  /** Whoever came after them went on from what is taken back now. Their part is told, and later taken back, as if it had not been there. */
  private passOn(post: string, gone: Row[]): void {
    const before: FieldChange[] = [];
    for (const row of this.all(post)) {
      if (!row.fields) continue;
      const change = JSON.parse(row.fields) as FieldChange;
      if (gone.some(({ id }) => id === row.id)) { before.unshift(change); continue; }
      const passed = Object.fromEntries(Object.entries(change).map(([key, { from, to }]) => [key, before.reduce((step, one) => (one[key] ? { from: less(key, step.from, one[key]), to: less(key, step.to, one[key]) } : step), { from, to })] as const).filter(([, { from, to }]) => !same(from, to)));
      if (!Object.keys(passed).length) this.store.db.query('DELETE FROM agent_edits WHERE id = ?').run(row.id);
      else if (!same(change, passed)) this.store.db.query('UPDATE agent_edits SET fields = ? WHERE id = ?').run(JSON.stringify(passed), row.id);
    }
  }
}
