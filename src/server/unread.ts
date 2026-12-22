// What agents changed and the owner has not looked at yet. Each edit is kept
// with the state it was made on, so it can be taken back on its own: whatever
// the owner wrote before, after or in between stays.

import * as Y from 'yjs';

import { bring } from '../shared/merge.ts';
import type { Post, Unread } from '../shared/model.ts';
import type { Store } from './store.ts';

interface Row { id: number; post: string; body: string | null; before: Uint8Array | null; data: Uint8Array | null; fields: string | null; by: string; at: string }
type FieldChange = Record<string, { from: unknown; to: unknown }>;

const AGENT = 'agent';
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class UnreadEdits {
  constructor(private store: Store) {}

  private rows(post: string): Row[] {
    return this.store.db.query<Row, [string]>('SELECT * FROM agent_edits WHERE post = ? ORDER BY id').all(post);
  }

  private tell(post: string): void {
    const rows = this.rows(post);
    const all = <T>(values: T[]) => [...new Set(values)];
    const unread: Unread | null = rows.length === 0 ? null : {
      by: all(rows.map((row) => row.by)),
      at: rows.at(-1)!.at,
      bodies: all(rows.flatMap((row) => row.body ?? [])),
      fields: all(rows.flatMap((row) => (row.fields ? Object.keys(JSON.parse(row.fields) as FieldChange) : []))),
    };
    this.store.set('post', post, { unread });
  }

  noteBody(post: string, body: string, before: Uint8Array, data: Uint8Array, by: string): void {
    this.store.db.query('INSERT INTO agent_edits (post, body, before, data, by, at) VALUES (?, ?, ?, ?, ?, ?)').run(post, body, before, data, by, new Date().toISOString());
    this.tell(post);
  }

  noteFields(before: Post, set: Record<string, unknown>, by: string): void {
    const change: FieldChange = {};
    for (const [key, to] of Object.entries(set)) {
      const from = (before as unknown as Record<string, unknown>)[key] ?? (key.includes(':') ? '' : null);
      if (!same(from, to)) change[key] = { from, to };
    }
    if (!Object.keys(change).length) return;
    this.store.db.query('INSERT INTO agent_edits (post, fields, by, at) VALUES (?, ?, ?, ?)').run(before.id, JSON.stringify(change), by, new Date().toISOString());
    this.tell(before.id);
  }

  /** The text as it would stand had no agent touched it since the owner last looked. */
  without(post: string, body: string): Y.Doc | null {
    const rows = this.rows(post).filter((row) => row.body === body);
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
    while (undo.undo()) { /* until there is nothing of theirs left */ }
    undo.destroy();
    return doc;
  }

  keep(post: string): void {
    if (this.store.db.query('DELETE FROM agent_edits WHERE post = ?').run(post).changes) this.tell(post);
  }

  takeBack(post: string, by = 'owner'): void {
    const rows = this.rows(post);
    if (!rows.length) return;
    for (const body of new Set(rows.flatMap((row) => row.body ?? []))) {
      const now = Y.encodeStateVectorFromUpdate(this.store.body(body).state);
      this.store.write(body, Y.encodeStateAsUpdate(this.without(post, body)!, now), by);
    }
    const record = this.store.get('post', post) as unknown as Record<string, unknown> | null;
    const back: Record<string, unknown> = {};
    // Newest first, so a field changed twice ends where it began.
    for (const row of record ? rows.reverse() : []) {
      for (const [key, { from, to }] of Object.entries(row.fields ? (JSON.parse(row.fields) as FieldChange) : {})) {
        // Only what the agent did to it: a tag or a word the owner put there since stays.
        back[key] = bring({ [key]: to }, { [key]: from }, { [key]: back[key] ?? record![key] }, () => true).set[key];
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
    this.keep(post);
  }
}
