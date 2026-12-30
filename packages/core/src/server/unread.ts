// What agents changed and the owner has not looked at yet. Each edit is kept
// with the state it was made on, so it can be taken back on its own: whatever
// the owner wrote before, after or in between stays. What each of several agents
// did can be looked at, kept and taken back without the others' too, and so can
// what was done for one matter.

import * as Y from 'yjs';

import { mergeKept } from '../../../merge/src/words.ts';
import { changeIn } from '../../../merge/src/yjs.ts';
import { baseOf, liveName, readLive, writeLive } from '../../../widgets/src/board-live.ts';
import { adrift, boardCode, type Item, type Line, type Node } from '../../../widgets/src/board.ts';
import { mergeRecord } from '../shared/merge.ts';
import type { Job, Part, Post, Unread } from '../shared/model.ts';
import { widgetName } from '../shared/text/widgets.ts';
import type { Store } from './store.ts';

const isTold = (field: string) => !field.startsWith('madeFrom:');
interface Row { id: number; post: string; body: string | null; before: Uint8Array | null; data: Uint8Array | null; fields: string | null; by: string; at: string; why: string; board: number }
type FieldChange = Record<string, { from: unknown; to: unknown }>;

const AGENT = 'agent';
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const docOf = (...updates: Uint8Array[]): Y.Doc => {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc;
};
const codeOf = (item: Item | undefined): string => (item && 'code' in item ? item.code ?? '' : '');
/** The things of a board by their id, as a state of the document has them. */
const thingsOf = (doc: Y.Doc, name: string): Map<string, Item> => new Map(readLive(doc.getMap(name))?.items.map((item) => [item.id, item]));

/**
 * What people wrote on a board stays when what agents did around it is taken
 * back. Yjs takes back letter by letter, which would leave a line that somebody
 * wrote on stuck to the one before it, and drop a thing that somebody wrote in
 * because an agent put it there. So the words are taken back line by line, one
 * change after the other, out of what stands there.
 */
function keepWords(doc: Y.Doc, name: string, rows: Row[], now: Y.Doc): void {
  const current = thingsOf(now, name);
  const words = new Map([...current].map(([id, item]) => [id, item.text ?? '']));
  const codes = new Map([...current].map(([id, item]) => [id, codeOf(item)]));
  const written = new Set<string>();
  const put = new Set<string>();
  /** How each stood last while it was html. */
  const html = new Map([...current].filter(([, item]) => item.kind === 'html'));
  for (const { before, data } of rows.toReversed()) {
    const [was, did] = [thingsOf(docOf(before!), name), thingsOf(docOf(before!, data!), name)];
    for (const [id, item] of did) {
      const [then, made, stands] = [was.get(id), item.text ?? '', words.get(id)];
      for (const one of [item, then]) if (one?.kind === 'html' && !html.has(id)) html.set(id, one);
      if (!then) put.add(id);
      if (stands === undefined) continue;
      if (!then) { if (stands !== made || codes.get(id) !== codeOf(item)) written.add(id); continue; }
      if ((then.text ?? '') !== made) words.set(id, mergeKept(made, then.text ?? '', stands).text);
      // Code that nobody wrote on since is as it was before, so that a later change of theirs is not taken for a person's.
      if (codes.get(id) === codeOf(item)) codes.set(id, codeOf(then));
    }
  }
  const map = doc.getMap(name);
  const board = readLive(map);
  if (!board) return;
  const there = new Set(board.items.map((item) => item.id));
  const back: Item[] = [];
  // With a line what it joins, or it could not be drawn.
  const bring = (id: string) => {
    const item = current.get(id);
    if (!item || there.has(id)) return;
    there.add(id);
    back.push(item);
    if (item.kind === 'line') for (const end of [(item as Line).from, (item as Line).to]) if (typeof end === 'string') bring(end);
  };
  // What a person wrote in, and what is theirs and hangs on what goes back.
  for (const id of current.keys()) if (written.has(id) || !put.has(id)) bring(id);
  // What a person wrote the code of is html, whatever an agent made of it before or after. It comes with what they wrote.
  const coded = (item: Item): Item => {
    const code = codes.get(item.id);
    if (!code) return item;
    if (item.kind === 'html') return back.includes(item) ? { ...item, code } as Item : item;
    return html.has(item.id) ? { ...html.get(item.id)!, code, ...(item.kind === 'line' ? {} : { x: (item as Node).x, y: (item as Node).y }) } as Item : item;
  };
  const all = [...board.items, ...back].map(coded).map((item) => (words.has(item.id) ? { ...item, text: words.get(item.id) || undefined } : item)) as Item[];
  // What a line was joined to may be a line again: its words stand by themselves then.
  const nodes = new Set(all.filter((item) => item.kind !== 'line').map((item) => item.id));
  const items = all.map((item) => (item.kind === 'line' && item.text && [(item as Line).from, (item as Line).to].some((end) => typeof end === 'string' && !nodes.has(end)) ? adrift(item as Line, new Map([...current, ...all.map((one) => [one.id, one] as const)])) : item));
  // And what each is a part of.
  const known = { ...readLive(now.getMap(name))?.parts, ...board.parts };
  const parts = { ...board.parts };
  for (const { kind } of items) if (Object.hasOwn(known, kind)) parts[kind] = known[kind]!;
  doc.transact(() => writeLive(map, { ...board, parts, items }));
}

const widgetsIn = (of: Y.XmlFragment): Y.XmlElement[] => of.toArray().flatMap((child) => (child instanceof Y.XmlElement ? (child.nodeName === 'widget' ? [child] : widgetsIn(child)) : []));
const srcOf = (doc: Y.Doc, { client, clock }: Y.ID): string | null => {
  const found = widgetsIn(doc.getXmlFragment('default')).find(({ _item }) => _item!.id.client === client && _item!.id.clock === clock);
  return found ? String(found.getAttribute('src') ?? '') : null;
};
/** Whether somebody went on with a board since the picture that stands for it was taken. */
const isAhead = (doc: Y.Doc, name: string): boolean => {
  const [board, base] = [doc.share.has(name) ? readLive(doc.getMap(name)) : null, doc.share.has(name) ? baseOf(doc.getMap(name)) : null];
  return board !== null && boardCode(board) !== base;
};

/**
 * What an agent put in goes when that is taken back, and with a widget that a
 * person went on with all that they did would go: drawn on the board, or changed
 * on the screen. That one stays. Call it before anything is taken back; what it
 * gives, after.
 */
function keepWidgets(doc: Y.Doc, boards: string[], rows: Row[], now: Y.Doc): () => void {
  const all = widgetsIn(doc.getXmlFragment('default')).map((element) => {
    let top = element;
    for (let up = top.parent; up instanceof Y.XmlElement; up = up.parent) top = up;
    return { element, id: element._item!.id, attrs: element.getAttributes(), top };
  });
  const tops = doc.getXmlFragment('default').toArray();
  const first = docOf(rows[0]!.before!);
  return () => {
    const text = doc.getXmlFragment('default');
    for (const { element, id, attrs, top } of all) {
      if (!element._item!.deleted) continue;
      const theirs: string[] = [];
      let own: string | null = null;
      let ahead = false;
      const look = (state: Y.Doc) => {
        const src = srcOf(state, id);
        if (src === null) return src;
        if (!theirs.includes(src)) own = src;
        // A board goes by the name of the first file it had, where its code says no other.
        const names = [...theirs, src].map((one) => liveName(widgetName(one)?.replace(/\.\w+$/u, '') ?? ''));
        const its = boards.filter((name) => names.includes(name));
        ahead ||= (its.length ? its : boards.filter((name) => !first.share.has(name))).some((name) => isAhead(state, name));
        return src;
      };
      for (const { before, data } of rows) {
        const was = look(docOf(before!));
        const did = srcOf(docOf(before!, data!), id);
        if (did !== null && did !== was) theirs.push(did);
      }
      look(now);
      if (own === null && !ahead) continue;
      const stay = new Y.XmlElement('widget');
      for (const [name, value] of Object.entries({ ...attrs, src: own ?? theirs[0] ?? attrs.src })) stay.setAttribute(name, value as string);
      // Behind what stood before it and still does.
      const under = tops.slice(0, tops.indexOf(top)).findLast((one) => !one._item!.deleted);
      doc.transact(() => text.insert(under ? text.toArray().indexOf(under) + 1 : 0, [stay]));
      // The next one goes behind this.
      tops.splice(tops.indexOf(top), 0, stay);
    }
  };
}

/** What a field is without this one change to it. A tag or a word that came since stays. */
const less = (key: string, value: unknown, { from, to }: { from: unknown; to: unknown }): unknown => mergeRecord({ [key]: to }, { [key]: from }, { [key]: value }, () => true).set[key];

export class UnreadEdits {
  constructor(private store: Store) {}

  /** `by`: only this agent's. `why`: only what it did for that. */
  private rows(post: string, by?: string, why?: string): Row[] {
    const rows = this.store.db.query<Row, [string]>('SELECT * FROM agent_edits WHERE post = ? ORDER BY id').all(post);
    return rows.filter((row) => (by === undefined || row.by === by) && (why === undefined || row.why === why));
  }

  private tell(post: string): void {
    const rows = this.rows(post);
    const all = <T>(values: T[]) => [...new Set(values)];
    const bodies = all(rows.flatMap((row) => row.body ?? []));
    const boards = bodies.filter((body) => rows.every((row) => row.body !== body || row.board));
    const unread: Unread | null = rows.length === 0 ? null : {
      by: all(rows.map((row) => row.by)),
      at: rows.at(-1)!.at,
      bodies,
      ...(boards.length ? { boards } : {}),
      fields: all(rows.flatMap((row) => (row.fields ? Object.keys(JSON.parse(row.fields) as FieldChange).filter(isTold) : []))),
      jobs: [...new Map(rows.map(({ by, why, at }): [string, Job] => [`${by}\n${why}`, { by, why, at }])).values()],
    };
    this.store.set('post', post, { unread });
  }

  /** `board`: the change was to a board in it and to nothing else. */
  noteBody(post: string, body: string, before: Uint8Array, data: Uint8Array, by: string, why = '', board = false): void {
    this.store.db.query('INSERT INTO agent_edits (post, body, before, data, by, at, why, board) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(post, body, before, data, by, new Date().toISOString(), why, Number(board));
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
  private undoing(post: string, body: string, by?: string, why?: string): { doc: Y.Doc; change: Uint8Array | null } | null {
    const rows = this.rows(post, by, why).filter((row) => row.body === body);
    if (!rows.length) return null;
    const doc = new Y.Doc();
    // The same steps in the same order, so that Yjs can tell whose is whose.
    Y.applyUpdate(doc, rows[0]!.before!);
    // Boards too, field by field: the picture of one goes back, and what people did on it stays.
    const boards = [...this.store.doc(body).share.keys()].filter((name) => name.startsWith(liveName('')));
    const undo = new Y.UndoManager([doc.getXmlFragment('default'), ...boards.map((name) => doc.getMap(name))], { trackedOrigins: new Set([AGENT]), captureTimeout: Infinity });
    for (const row of rows) {
      Y.applyUpdate(doc, row.before!);
      Y.applyUpdate(doc, row.data!, AGENT);
    }
    const { state } = this.store.body(body);
    Y.applyUpdate(doc, state);
    const now = docOf(state);
    const keep = keepWidgets(doc, boards, rows, now);
    const change = changeIn(doc, () => {
      while (undo.undo()) { /* until there is nothing of theirs left */ }
      undo.destroy();
      keep();
      for (const name of boards) keepWords(doc, name, rows, now);
    });
    return { doc, change };
  }

  keep(post: string, whose?: string, why?: string): void {
    const rows = this.rows(post, whose, why);
    if (!rows.length) return;
    this.store.db.transaction(() => { for (const { id } of rows) this.store.db.query('DELETE FROM agent_edits WHERE id = ?').run(id); })();
    this.tell(post);
  }

  /** Gives the texts it wrote in, whose boards' pictures may now be behind them (`refreshBoards`). */
  takeBack(post: string, by = 'owner', whose?: string, why?: string): string[] {
    const rows = this.rows(post, whose, why);
    if (!rows.length) return [];
    const bodies = [...new Set(rows.flatMap((row) => row.body ?? []))];
    for (const body of bodies) {
      const { change } = this.undoing(post, body, whose, why)!;
      if (change) this.store.write(body, change, by);
    }
    this.passOn(post, rows);
    const record = this.store.get('post', post) as unknown as Record<string, unknown> | null;
    const back: Record<string, unknown> = {};
    // Newest first, so a field changed twice ends where it began.
    for (const row of record ? rows.reverse() : []) {
      for (const [key, { from, to }] of Object.entries(row.fields ? (JSON.parse(row.fields) as FieldChange) : {})) {
        back[key] = less(key, back[key] ?? record![key], { from, to });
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
    this.keep(post, whose, why);
    return bodies;
  }

  /** Whoever came after them went on from what is taken back now. Their part is told, and later taken back, as if it had not been there. */
  private passOn(post: string, gone: Row[]): void {
    const before: FieldChange[] = [];
    for (const row of this.rows(post)) {
      if (!row.fields) continue;
      const change = JSON.parse(row.fields) as FieldChange;
      if (gone.some(({ id }) => id === row.id)) { before.unshift(change); continue; }
      const passed = Object.fromEntries(Object.entries(change).map(([key, { from, to }]) => [key, before.reduce((step, one) => (one[key] ? { from: less(key, step.from, one[key]), to: less(key, step.to, one[key]) } : step), { from, to })] as const).filter(([, { from, to }]) => !same(from, to)));
      if (!Object.keys(passed).length) this.store.db.query('DELETE FROM agent_edits WHERE id = ?').run(row.id);
      else if (!same(change, passed)) this.store.db.query('UPDATE agent_edits SET fields = ? WHERE id = ?').run(JSON.stringify(passed), row.id);
    }
  }
}
