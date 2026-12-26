// A library as large as it ever gets, to see how the server does with it:
//   bun tests/load/fill.ts <folder> [posts]
// Everything in it is made up out of the demo's own texts.

import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { demoPosts } from '../../demo/fill.ts';
import { createApp, NO_PAGES } from '#core/server/app.ts';
import { hash } from '#core/server/auth.ts';
import { Folder, openDatabase, readConfig } from '#core/server/machine.ts';
import { MAIN, NEW_REMARK, NEW_SPACE, SETTINGS } from '#core/shared/model.ts';

const [folder, many = '5000'] = process.argv.slice(2) as [string, string?];
const POSTS = Number(many);
const PEOPLE = 200;
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
const db = openDatabase(join(folder, 'inkstone.db'));
db.exec('PRAGMA synchronous = OFF');
const origin = process.env.ORIGIN ?? 'http://localhost:4700';
const app = createApp(readConfig({ ORIGIN: origin, SITE_TOKEN: 'site_load' }, folder), { db, ground: new Folder(join(folder, 'media')), pages: NO_PAGES });
const { store, texts, auth, releases } = app;

const demo = demoPosts(true);
/** Those that Markdown says whole. */
const words = demo.map(({ text }) => text).filter((text) => text.length > 400).map((text) => text.replaceAll(/!\[([^\]]*)\]\((?!https?:)[^)]*\)/gu, '$1'));
const bodies = words.map((text) => { const doc = store.docFrom(new Uint8Array([0, 0])); return texts.difference(doc, texts.piece(text))!; });
console.log(`${bodies.length} texts, ${bodies.map((body) => body.length).join(' ')} bytes`);

const at = (n: number) => new Date(Date.UTC(2020, 0, 1) + n * 3_600_000).toISOString();
const id = (kind: string, n: number) => `${kind}-${String(n).padStart(6, '0')}`;

db.transaction(() => {
  store.set('settings', SETTINGS, { name: 'Load', languages: ['zh', 'en'] });
  store.add('space', 'load-notes', { ...NEW_SPACE, kind: 'notes', name: 'Notes' });
  store.add('space', 'load-second', { ...NEW_SPACE, kind: 'site', name: 'Second' });
  for (let n = 0; n < 100; n += 1) store.add('tag', id('tag', n), { slug: `tag-${n}`, name: `Tag ${n}` });
})();
const insert = db.query('INSERT INTO body_updates (body, data, by, at) VALUES (?, ?, ?, ?)');
db.transaction(() => {
  for (let n = 0; n < POSTS; n += 1) {
    // Six in ten for the first site, one in ten for the second, the rest notes under one another.
    const space = n % 10 < 6 ? MAIN : n % 10 < 7 ? 'load-second' : 'load-notes';
    const post = id('post', n);
    store.add('post', post, {
      space, slug: space === 'load-notes' ? '' : `post-${n}`, title: `Post number ${n}, and what it is about`, excerpt: `What post ${n} says, in a sentence or two that somebody wrote for a list.`,
      lang: 'zh', tags: [id('tag', n % 100), id('tag', (n * 7) % 100)], publishedAt: at(n), order: n, under: space === 'load-notes' && n % 50 > 10 ? id('post', n - (n % 50) + 7) : '',
    });
    insert.run(post, bodies[n % bodies.length]!, 'owner', at(n));
    if (n % 3 === 0) store.add('remark', id('remark', n), { ...NEW_REMARK, post, body: post, text: `Something said about ${n}`, by: 'owner' });
  }
})();
console.log('posts are in');

let out = 0;
const began = performance.now();
for (let n = 0; n < POSTS; n += 1) if (n % 10 < 2) {
  db.exec('BEGIN');
  if (await releases.adopt(id('post', n), 'owner')) out += 1;
  db.exec('COMMIT');
  if (out % 200 === 0) console.log(`${out} published, ${((performance.now() - began) / out).toFixed(1)} ms each`);
}

auth.setPerson('owner', 'Owner', 'owner@example.com');
await auth.setPassword('owner', 'a password for the load');
const cookies: string[] = [];
const session = db.query("INSERT INTO sessions (hash, expires_at, device, created_at, seen_at, person) VALUES (?, ?, 'load', ?, ?, ?)");
const now = new Date();
const later = now.getTime() + 90 * 24 * 3_600_000;
db.transaction(() => {
  const let_in = (person: string, name: string) => { const token = `load_${name}`.padEnd(43, '_'); session.run(hash(token), later, now.toISOString(), new Date(later).toISOString(), person); cookies.push(`inkstone=${token}`); };
  let_in('owner', 'owner');
  for (let n = 0; n < PEOPLE; n += 1) {
    const made = app.people.invite(`one-${n}@example.com`, { may: 'write', spaces: n % 2 ? null : [MAIN] });
    if (!('id' in made)) throw new Error(made.wrong);
    auth.setPerson(made.id, `Person ${n}`, `one-${n}@example.com`);
    let_in(made.id, String(n));
  }
})();
// They have been here for a while.
db.exec('UPDATE people SET let_in = 0');
const key = auth.keyFor('Loader', 'publish')!;
// As one is that was in use for a while: its address is known, and its texts were read for their words.
app.resume();
app.words.holding('');
app.close();
db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE; VACUUM');
db.close();
await Bun.write(join(folder, 'load.json'), JSON.stringify({ origin, cookies, key, posts: POSTS, out }));
console.log(`${POSTS} posts, ${out} of them out, ${(Bun.file(join(folder, 'inkstone.db')).size / 1e6).toFixed(1)} MB`);
process.exit(0);
