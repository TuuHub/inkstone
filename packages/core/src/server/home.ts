// Files, faces, widgets in what went out and links to posts stand under this server's whole address, so that
// a page anywhere can show them. When Inkstone moves to another address, all of
// them are given the new one, once, before anybody reads them.

import * as Y from 'yjs';

import { changeIn } from '../../../merge/src/yjs.ts';
import { postOfBody } from '../shared/model.ts';
import type { Store } from './store.ts';
import { contentOf, inPieces } from './out.ts';

/** What else has an address here: links between posts, the built-in pages and drawn faces. */
const OURS = ['p', 'read', 'face'];
const FILE = /https?:\/\/[^\s"'<>()\\/]+\/(media|widget)\/([a-f0-9]{32}\.\w+)/gu;

export function moveIn(store: Store, origin: string): void {
  const { db } = store;
  const before = db.query<{ home: string | null }, []>('SELECT home FROM about').get()!.home;
  if (before === origin) return;
  // Before it was written down where home is, a name that is known here says enough.
  const known = db.query('SELECT 1 FROM files WHERE name = ?');
  const here = (text: string) => (before ? OURS.reduce((all, folder) => all.replaceAll(`${before}/${folder}/`, `${origin}/${folder}/`), text) : text).replace(FILE, (address, folder: string, name: string) => (address.startsWith(`${before}/${folder}/`) || known.get(name) ? `${origin}/${folder}/${name}` : address));
  /** The same with every address in it as it is now, or undefined when there is none to change. */
  const moved = <Of>(value: Of): Of | undefined => {
    const whole = JSON.stringify(value) ?? '';
    const next = here(whole);
    return next === whole ? undefined : JSON.parse(next) as Of;
  };

  for (const { model, record } of store.all()) {
    const set = Object.fromEntries(Object.entries(record).flatMap(([name, value]) => { const next = moved(value); return next === undefined ? [] : [[name, next]]; }));
    if (Object.keys(set).length) store.set(model, record.id, set);
  }
  // Somebody may take back what stood in a field before.
  for (const { sync, was } of db.query<{ sync: number; was: string }, []>("SELECT sync, was FROM log WHERE was LIKE '%://%'").all()) {
    const next = here(was);
    if (next !== was) db.query('UPDATE log SET was = ? WHERE sync = ?').run(next, sync);
  }
  // What was deleted may come back.
  for (const { model, id, fields } of db.query<{ model: string; id: string; fields: string }, []>('SELECT model, id, fields FROM trash').all()) {
    const next = here(fields);
    if (next !== fields) db.query('UPDATE trash SET fields = ? WHERE model = ? AND id = ?').run(next, model, id);
  }
  /** Gives a text's addresses the new one. Whether there were any. */
  const move = (doc: Y.Doc): boolean => {
    let changed = false;
    const visit = (parent: Y.XmlFragment | Y.XmlElement): void => {
      for (const child of parent.toArray()) {
        if (child instanceof Y.XmlElement) {
          for (const [name, value] of Object.entries(child.getAttributes())) {
            const next = moved(value);
            if (next !== undefined) { child.setAttribute(name, next as string); changed = true; }
          }
          visit(child);
        } else if (child instanceof Y.XmlText) {
          let at = 0;
          const words: { at: number; old: string; next: string; attributes: Record<string, unknown> }[] = [];
          for (const { insert, attributes } of child.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
            const length = typeof insert === 'string' ? insert.length : 1;
            const next = moved(attributes);
            if (next) { child.format(at, length, next); changed = true; }
            // Some blocks are written as text, with addresses in it.
            if (typeof insert === 'string') for (const { 0: old, index } of insert.matchAll(/https?:\/\/[^\s"'<>()]+/gu)) {
              if (here(old) !== old) words.push({ at: at + index, old, next: here(old), attributes: next ?? attributes ?? {} });
            }
            at += length;
          }
          for (const word of words.reverse()) {
            child.delete(word.at, word.old.length);
            child.insert(word.at, word.next, word.attributes);
            changed = true;
          }
        }
      }
    };
    doc.transact(() => visit(doc.getXmlFragment('default')));
    return changed;
  };
  const mayHold = (state: Uint8Array) => ['/media/', ...OURS.map((folder) => `/${folder}/`)].some((part) => Buffer.from(state).includes(part));
  for (const [body, rev] of Object.entries(store.newest())) {
    const { state } = store.body(body);
    if (!mayHold(state)) continue;
    const doc = store.docFrom(state);
    const change = changeIn(doc, () => { move(doc); });
    if (change) store.whereItLies(postOfBody(body), () => store.restate(body, change, rev, 'server'));
    doc.destroy();
  }
  // Somebody may go back to one of these.
  store.restateVersions((state) => {
    if (!mayHold(state)) return null;
    const doc = store.docFrom(state);
    const next = move(doc) ? Y.encodeStateAsUpdate(doc) : null;
    doc.destroy();
    return next;
  });
  for (const { id, avatar } of db.query<{ id: string; avatar: string }, []>('SELECT id, avatar FROM people WHERE avatar IS NOT NULL').all()) {
    const next = here(avatar);
    if (next !== avatar) db.query('UPDATE people SET avatar = ? WHERE id = ?').run(next, id);
  }
  // What went out goes on being the same release.
  for (const { post, content } of db.query<{ post: string; content: string }, []>('SELECT post, content FROM published').all()) {
    const was = contentOf(db, post, content);
    const next = here(was);
    if (next !== was) db.transaction(() => { db.query('UPDATE published SET content = ? WHERE post = ?').run(inPieces(db, post, next), post); })();
  }
  // And what was taken down a moment ago may go out again as it was.
  for (const { post, content } of db.query<{ post: string; content: string }, []>('SELECT post, content FROM taken').all()) {
    const was = contentOf(db, post, content, 'taken_pieces');
    const next = here(was);
    if (next !== was) db.transaction(() => { db.query('UPDATE taken SET content = ? WHERE post = ?').run(inPieces(db, post, next, 'taken_pieces'), post); })();
  }
  db.query('UPDATE about SET home = ?').run(origin);
}
