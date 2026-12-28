// One post leads to another by what it is, and readers get where it is.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { moveIn } from '#core/server/home.ts';
import { contentOf, inPieces, PIECE } from '#core/server/out.ts';
import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import type { Published } from '#core/server/release.ts';
import { readPostLink } from '#core/shared/text/posts.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const told: { event: string; posts?: { id: string }[] }[] = [];
const hook = Bun.serve({ port: 0, async fetch(request) { told.push(await request.json() as never); return new Response(); } });
const port = 4795;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'secret', SITE_HOOK: hook.url.href }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => { void server.stop(true); void hook.stop(true); });

let made = 0;
const apply = (op: 'create' | 'update', record: string, set: Record<string, unknown>) =>
  expect(app.store.apply({ id: `change-${made += 1}`, model: 'post', record, op, set, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
const say = (body: string, markdown: string) => app.store.write(body, app.texts.difference(app.store.doc(body), app.texts.piece(markdown))!, 'owner');
const out = async (id: string) => expect(await app.releases.publish(id, 'owner')).toHaveProperty('release');
const asked = async (query = '') => (await (await fetch(`${origin}/api/site/posts/post-first${query}`, { headers: { authorization: 'Bearer secret' } })).json() as { post: Published }).post;
const hrefs = (html: string) => [...html.matchAll(/<a[^>]* href="([^"]*)"/gu)].map(([, to]) => to);
const rounds = async () => { for (let n = 0; n < 40 && app.busy; n += 1) await Bun.sleep(5); return told.splice(0).filter(({ event }) => event === 'blocks').map(({ posts }) => posts!.map(({ id }) => id)); };

test('an address in here is read for what it leads to', () => {
  const read = (address: string) => readPostLink('https://ink.example', address);
  expect(read('https://ink.example/p/post-rain')).toEqual({ id: 'post-rain', lang: null, hash: '' });
  expect(read('https://ink.example/p/post-rain/zh-Hant#在云里')).toEqual({ id: 'post-rain', lang: 'zh-Hant', hash: '#在云里' });
  for (const other of ['https://ink.example/p/', 'https://ink.example/read/post-rain', 'https://else.example/p/post-rain', '/p/post-rain', 'https://ink.example/p/post-rain/zh/more']) expect(read(other)).toBeNull();
});

test('readers get the words until the other post is out, and then its address, whatever that becomes', async () => {
  const link = `${origin}/p/post-second`;
  apply('create', 'post-second', { title: 'Second', slug: 'second', lang: 'en', langs: ['zh'], 'title:zh': '第二篇' });
  say('post-second', '## Later on\n\nWords.');
  say('post-second:zh', '字。');
  apply('create', 'post-first', { title: 'First', slug: 'first', lang: 'en', langs: ['zh'], 'title:zh': '第一篇' });
  say('post-first', `See [**the** second](${link}) and [later](${link}#later-on), [out](https://example.com/).\n\n- In a list: [it](${link})\n\n:::button {href="${link}"}\nGo\n:::\n\n:::callout 💡\nAnd [here](${link}).\n:::\n\n[${link}](${link})`);
  say('post-first:zh', `看[第二篇](${link})，或[英文](${link}/en)。`);
  await rounds();
  const waits = () => app.releases.check(app.store.get('post', 'post-first')!).filter(({ message }) => message.includes('linked post')).map(({ level, lang }) => [level, lang]);
  // Said once, though both languages link to it.
  expect(waits()).toEqual([['warn', 'en']]);
  await out('post-first');
  expect(await rounds()).toEqual([]);
  for (const query of ['', '?plain', '?parts', '?draws=*']) {
    const post = await asked(query);
    expect(hrefs(post.texts.en!.html).filter(Boolean)).toEqual(['https://example.com/']);
    expect(post.texts.en!.html).toContain('See <strong>the</strong> second and later');
    expect(post.texts.en!.markdown).toContain('See **the** second and later, [out](https://example.com/)');
    expect(post.texts.zh!.markdown).toContain('看第二篇，或英文。');
    expect(JSON.stringify(post)).not.toContain(`(${link}`);
  }

  // Whoever leads there is told, and so is their site.
  await out('post-second');
  expect(await rounds()).toEqual([['post-first']]);
  expect(waits()).toEqual([]);
  const at = `${origin}/read/second`;
  for (const query of ['', '?plain', '?draws=*']) {
    const { en, zh } = (await asked(query)).texts;
    // The bold word is a link of its own.
    expect(hrefs(en!.html)).toEqual([at, at, `${at}#later-on`, 'https://example.com/', at, at, at, at]);
    expect(en!.html).toContain(`>${at}</a>`);
    expect(hrefs(zh!.html)).toEqual([`${at}/zh`, at]);
    expect(en!.markdown).toContain(`[later](${at}#later-on)`);
    expect(en!.markdown).toContain(`{href="${at}"}`);
  }
  expect(JSON.stringify(await asked('?parts'))).not.toContain('/p/post-second');
  const page = await (await fetch(`${origin}/read/first`)).text();
  expect(hrefs(page)).toContain(at);
  expect(page).not.toContain('/p/post-second');
  expect(await (await fetch(`${origin}/read/feed.xml`)).text()).not.toContain('/p/post-second');

  // The same once more changes nothing for anybody.
  await out('post-second');
  expect(await rounds()).toEqual([]);
  apply('update', 'post-second', { slug: 'moved' });
  await out('post-second');
  expect(await rounds()).toEqual([['post-first']]);
  expect(hrefs((await asked()).texts.en!.html)[0]).toBe(`${origin}/read/moved`);
  app.releases.unpublish('post-second', 'owner');
  expect(await rounds()).toEqual([['post-first']]);
  expect(hrefs((await asked()).texts.en!.html).filter(Boolean)).toEqual(['https://example.com/']);
});

test('a post knows what leads to it, drafts too, and not what did once', async () => {
  const from = (id: string) => app.links.from(id).map((post) => post.id).sort();
  apply('create', 'post-third', { title: 'Third', lang: 'en', langs: [] });
  say('post-third', `Not out, and it [leads](${origin}/p/post-second/zh#later-on) there. This one [does not](${origin}/p/post-second-else).`);
  expect(from('post-second')).toEqual(['post-first', 'post-third']);
  expect(from('post-third')).toEqual([]);
  say('post-third', `[Itself](${origin}/p/post-third), and no more.`);
  expect([from('post-second'), from('post-third')]).toEqual([['post-first'], []]);
  // A language that is not written any more says nothing.
  say('post-third:zh', `[去](${origin}/p/post-second)`);
  expect(from('post-second')).toEqual(['post-first']);
  apply('update', 'post-third', { langs: ['zh'] });
  expect(from('post-second')).toEqual(['post-first', 'post-third']);
});

test('links go along when Inkstone gets another address', () => {
  moveIn(app.store, origin);
  moveIn(app.store, 'https://new.example');
  const text = app.texts.toMarkdown(app.texts.read(app.store.doc('post-first')));
  expect(text).toContain('(https://new.example/p/post-second#later-on)');
  expect(text).not.toContain(`(${origin}/p/`);
});

test('and so does everything else that has an address here', () => {
  const [old, now] = ['https://new.example', 'https://newer.example'];
  const picture = `/media/${'b'.repeat(32)}.jpg`;
  app.auth.setPerson('owner', 'Ana', 'ana@example.com', `${old}${picture}`);
  apply('create', 'post-cat', { title: 'Cat', slug: 'cat' });
  // The words around it stay as they are, and so does what is somebody else's.
  const lines = (at: string) => `See [it](${at}/read/rain) and **${at}${picture}**, not https://else.example/read/rain.\n\n\`\`\`conversation\n@cat [Cat] avatar=${at}${picture}\nHi, and ${at}/read/rain\n\`\`\``;
  say('post-cat', lines(old));
  const before = app.texts.html(app.texts.read(app.store.doc('post-cat')));
  expect(before).toContain(old);
  app.store.db.query('INSERT INTO versions (body, title, at, state, before) VALUES (?, ?, ?, ?, ?)').run('post-cat', 'Cat', new Date().toISOString(), app.store.body('post-cat').state, 'owner');
  app.store.db.query('INSERT INTO published (post, release, slug, content, at) VALUES (?, ?, ?, ?, ?)').run('post-cat', 'release-cat', 'cat', JSON.stringify({ url: `${old}/read/cat`, authors: [{ avatar: `${old}/face/12.svg` }] }), new Date().toISOString());
  // Taken down a moment ago, and longer than one row holds.
  const long = 'word '.repeat(PIECE / 4);
  app.store.db.query('INSERT INTO taken (post, space, content, live, at) VALUES (?, ?, ?, ?, ?)').run('post-dog', 'space', inPieces(app.store.db, 'post-dog', JSON.stringify({ url: `${old}/read/dog`, text: long }), 'taken_pieces'), '{}', new Date().toISOString());
  moveIn(app.store, now);
  expect(app.auth.looks()).toContain(`${now}${picture}`);
  expect(app.texts.html(app.texts.read(app.store.doc('post-cat')))).toBe(before.replaceAll(old, now));
  const { state } = app.store.version(app.store.versions('post-cat')[0]!.id)!;
  expect(app.texts.html(app.texts.read(app.store.docFrom(state)))).toBe(before.replaceAll(old, now));
  expect(app.store.db.query<{ content: string }, []>("SELECT content FROM published WHERE post = 'post-cat'").get()!.content).not.toContain(old);
  const { content } = app.store.db.query<{ content: string }, []>("SELECT content FROM taken WHERE post = 'post-dog'").get()!;
  expect(JSON.parse(contentOf(app.store.db, 'post-dog', content, 'taken_pieces'))).toEqual({ url: `${now}/read/dog`, text: long });
});
