// Files, widgets in what went out and links between posts stand under this server's whole address, so that
// a page anywhere can show them. When Inkstone moves to another address, all of
// them are given the new one, once, before anybody reads them.

import * as Y from 'yjs';

import { postOfBody } from '../shared/model.ts';
import { postsAt } from '../shared/text/posts.ts';
import type { Store } from './store.ts';

const FILE = /https?:\/\/[^\s"'<>()\\/]+\/(media|widget)\/([a-f0-9]{32}\.\w+)/gu;

export function moveIn(store: Store, origin: string): void {
  const { db } = store;
  const before = db.query<{ home: string | null }, []>('SELECT home FROM about').get()!.home;
  if (before === origin) return;
  // Before it was written down where home is, a name that is known here says enough.
  const known = db.query('SELECT 1 FROM files WHERE name = ?');
  const here = (text: string) => (before ? text.replaceAll(postsAt(before), postsAt(origin)) : text).replace(FILE, (address, folder: string, name: string) => (address.startsWith(`${before}/${folder}/`) || known.get(name) ? `${origin}/${folder}/${name}` : address));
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
  // What was deleted may come back.
  for (const { model, id, fields } of db.query<{ model: string; id: string; fields: string }, []>('SELECT model, id, fields FROM trash').all()) {
    const next = here(fields);
    if (next !== fields) db.query('UPDATE trash SET fields = ? WHERE model = ? AND id = ?').run(next, model, id);
  }
  for (const [body, rev] of Object.entries(store.newest())) {
    const { state } = store.body(body);
    if (!['/media/', '/p/'].some((part) => Buffer.from(state).includes(part))) continue;
    const doc = store.docFrom(state);
    const since = Y.encodeStateVector(doc);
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
          for (const { insert, attributes } of child.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]) {
            const length = typeof insert === 'string' ? insert.length : 1;
            const next = moved(attributes);
            if (next) { child.format(at, length, next); changed = true; }
            at += length;
          }
        }
      }
    };
    doc.transact(() => visit(doc.getXmlFragment('default')));
    if (changed) store.whereItLies(postOfBody(body), () => store.restate(body, Y.encodeStateAsUpdate(doc, since), rev));
    doc.destroy();
  }
  // What went out goes on being the same release.
  for (const { post, content } of db.query<{ post: string; content: string }, []>('SELECT post, content FROM published').all()) {
    const next = here(content);
    if (next !== content) db.query('UPDATE published SET content = ? WHERE post = ?').run(next, post);
  }
  db.query('UPDATE about SET home = ?').run(origin);
}
