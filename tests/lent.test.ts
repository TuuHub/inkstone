// What a stranger with a link gets when the pages under one come along: those,
// for as long as they are there, and not a word of anything else.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { NEW_REMARK } from '#core/shared/model.ts';
import type { GuestNote } from '#core/shared/protocol.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const port = 4796;
const origin = `http://localhost:${port}`;
const { app, server } = start(readConfig({ PORT: String(port), ORIGIN: origin }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(() => { void server.stop(true); });

let made = 0;
const apply = (op: 'create' | 'update' | 'delete', record: string, set: Record<string, unknown> = {}, model: 'post' | 'space' = 'post') =>
  expect(app.store.apply({ id: `change-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner')).not.toHaveProperty('refused');
const say = (body: string, markdown: string) => app.store.write(body, app.texts.difference(app.store.doc(body), app.texts.piece(markdown))!, 'owner');
const cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;
const share = async (how: { open?: boolean; remarks?: boolean; under?: boolean; code?: boolean }, post = 'page-book') =>
  (await (await fetch(`${origin}/api/posts/${post}/share`, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify({ open: true, ...how }) })).json() as { shared: { key: string } | null }).shared?.key as string;
const at = (key: string, page = '', path = '', init: RequestInit = {}) => fetch(`${origin}/api/note/${key}${path}${page && `?page=${page}`}`, init);
const read = async (key: string, page = '') => await (await at(key, page)).json() as GuestNote;
const names = async (key: string) => (await read(key)).pages.map(({ title }) => title);

apply('create', 'space-shelf', { name: 'Shelf', icon: '', kind: 'notes', order: 9, address: '', translation: '' }, 'space');
const page = (id: string, title: string, under: string, order: number) => apply('create', id, { title, space: 'space-shelf', under, order, lang: 'en' });
page('page-above', 'Above all', '', 1);
page('page-book', 'The book', 'page-above', 1);
page('page-two', 'Two', 'page-book', 2);
page('page-one', 'One', 'page-book', 1);
page('page-deep', 'Deep', 'page-one', 1);
page('page-away', 'Secret plans', 'page-above', 2);
say('page-book', `On to [one](${origin}/p/page-one), [deep](${origin}/p/page-deep#here), [plans](${origin}/p/page-away) and [out](https://example.com/).`);
say('page-deep', `Back to [the book](${origin}/p/page-book).`);
say('page-away', 'Nobody may read this.');

test('one page is one page, until those under it come along', async () => {
  const key = await share({});
  expect((await read(key)).pages).toEqual([]);
  expect(JSON.stringify(await read(key))).not.toContain('/n/');
  for (const other of ['page-one', 'page-away', 'page-above', 'page-none']) expect((await at(key, other)).status).toBe(404);
  expect((await fetch(`${origin}/n/${key}/page-one`)).status).toBe(404);

  expect(await share({ under: true })).toBe(key);
  // Asked for something else, it stays as it is.
  expect(await share({ remarks: false })).toBe(key);
  expect(await names(key)).toEqual(['The book', 'One', 'Deep', 'Two']);
  expect((await read(key, 'page-deep')).note.title).toBe('Deep');
  expect((await read(key)).pages[0]!.under).toBe('');
});

test('a link among them stays among them, and one to anything else is words', async () => {
  const key = await share({});
  const text = JSON.stringify((await read(key)).text);
  expect(text).toContain(`"${origin}/n/${key}/page-one"`);
  expect(text).toContain(`"${origin}/n/${key}/page-deep#here"`);
  expect(text).toContain('"https://example.com/"');
  expect(text).toContain('plans');
  expect(text).not.toContain('page-away');
  expect(text).not.toContain('/p/');
  expect(JSON.stringify((await read(key, 'page-deep')).text)).toContain(`"${origin}/n/${key}/page-book"`);
});

test('nothing outside is told, by any way in', async () => {
  const key = await share({ remarks: true });
  for (const other of ['', 'page-one', 'page-deep', 'page-two']) expect(JSON.stringify(await read(key, other))).not.toMatch(/Secret|Above|page-a|Shelf|Nobody/u);
  for (const other of ['page-away', 'page-above']) {
    expect((await at(key, other)).status).toBe(404);
    const seen = await fetch(`${origin}/n/${key}/${other}`);
    expect([seen.status, (await seen.text()).includes(other === 'page-away' ? 'Secret' : 'Above')]).toEqual([404, false]);
    const body = JSON.stringify({ id: crypto.randomUUID(), name: 'Mia', text: 'Hello' });
    expect((await at(key, other, '/remarks', { method: 'POST', body, headers: { origin } })).status).toBe(404);
  }
  const seen = await fetch(`${origin}/n/${key}/page-one`);
  expect([seen.status, seen.headers.get('x-robots-tag')]).toEqual([200, 'noindex']);
  expect(await seen.text()).toContain('One');
});

test('what is said is said on that page', async () => {
  const key = await share({ remarks: true });
  const said = await at(key, 'page-one', '/remarks', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), name: 'Mia', text: 'Hello' }), headers: { origin } });
  expect(said.status).toBe(201);
  expect(app.store.list('remark').map(({ post, text }) => [post, text])).toEqual([['page-one', 'Hello']]);
  expect((await read(key, 'page-one')).remarks).toHaveLength(1);
  expect((await read(key)).remarks).toHaveLength(0);
  await share({ remarks: false });
  expect((await read(key, 'page-one')).remarks).toBeNull();
});

test('a page made later is there, and one that is moved, put away or deleted is not', async () => {
  const key = await share({});
  page('page-late', 'Late', 'page-two', 1);
  expect(await names(key)).toEqual(['The book', 'One', 'Deep', 'Two', 'Late']);
  apply('update', 'page-late', { under: 'page-away' });
  expect((await at(key, 'page-late')).status).toBe(404);
  apply('update', 'page-one', { archivedAt: new Date().toISOString() });
  expect(await names(key)).toEqual(['The book', 'Two']);
  // Nor what lies under it.
  expect((await at(key, 'page-deep')).status).toBe(404);
  apply('update', 'page-one', { archivedAt: null });
  apply('delete', 'page-two');
  expect((await at(key, 'page-two')).status).toBe(404);
  await share({ under: false });
  expect((await at(key, 'page-one')).status).toBe(404);
  expect((await at(key)).status).toBe(200);
  await share({ open: false });
  expect([(await at(key)).status, (await at(key, 'page-two')).status]).toEqual([403, 403]);
});

test('a whole space goes by one link, and no other space with it', async () => {
  apply('create', 'space-other', { name: 'Drawer', icon: '', kind: 'notes', order: 10, address: '', translation: '' }, 'space');
  apply('create', 'page-other', { title: 'Letters', space: 'space-other', lang: 'en' });
  const all = async (how: object, as = cookie) => await fetch(`${origin}/api/spaces/space-shelf/share`, { method: 'POST', headers: { origin, cookie: as }, body: JSON.stringify(how) });
  expect((await all({ open: true }, '')).status).toBe(401);
  const { shared: { key } } = await (await all({ open: true, remarks: false })).json() as { shared: { key: string } };
  expect((await read(key)).space).toBe('Shelf');
  expect((await read(key)).note.title).toBe('Above all');
  expect(await names(key)).toEqual(['Above all', 'The book', 'One', 'Deep', 'Secret plans', 'Late']);
  expect((await at(key, 'page-other')).status).toBe(404);
  // By date it has no order to be read in, and the link waits until it has one.
  apply('update', 'space-shelf', { sort: 'date' }, 'space');
  expect((await at(key)).status).toBe(404);
  apply('update', 'space-shelf', { sort: 'hand' }, 'space');
  apply('update', 'page-above', { space: 'space-other' });
  expect((await at(key)).status).toBe(404);
  apply('update', 'page-above', { space: 'space-shelf' });
  expect((await at(key, 'page-deep')).status).toBe(200);
  await all({ open: false });
  expect((await at(key)).status).toBe(403);
});

test('what is written for agents comes along with nothing, and goes by a link of its own', async () => {
  page('page-tone', 'House tone', 'page-one', 9);
  page('page-tone-more', 'More on tone', 'page-tone', 1);
  say('page-tone', 'Never name the landlord.');
  say('page-one', `As [we write](${origin}/p/page-tone).`);
  const book = await share({ under: true });
  const shelf = async (open: boolean) => (await (await fetch(`${origin}/api/spaces/space-shelf/share`, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify({ open }) })).json() as { shared: { key: string } | null }).shared?.key ?? '';
  const space = await shelf(true);
  // A page like any other, until a space goes by it. That may be another space.
  for (const key of [book, space]) expect(await names(key)).toEqual(expect.arrayContaining(['House tone', 'More on tone']));
  apply('update', 'space-other', { conventions: 'page-tone' }, 'space');
  for (const key of [book, space]) {
    expect((await names(key)).filter((name) => /tone/u.test(name))).toEqual([]);
    for (const hidden of ['page-tone', 'page-tone-more']) {
      expect((await at(key, hidden)).status).toBe(404);
      const seen = await fetch(`${origin}/n/${key}/${hidden}`);
      expect([seen.status, /House|landlord/u.test(await seen.text())]).toEqual([404, false]);
    }
    const one = JSON.stringify(await read(key, 'page-one'));
    expect([one.includes('we write'), one.includes('page-tone')]).toEqual([true, false]);
  }
  // Where it stood first, the link opens the next.
  page('page-second', 'Second', '', 2);
  apply('update', 'space-other', { conventions: 'page-above' }, 'space');
  expect((await read(space)).note.title).toBe('Second');
  // The owner may well want one read, and shares it.
  apply('update', 'space-other', { conventions: 'page-book' }, 'space');
  expect(await names(book)).toContain('One');
  apply('update', 'space-other', { conventions: '' }, 'space');
  await shelf(false);
  await share({ open: false });
});

test('a link with a code opens for whoever has both', async () => {
  const key = await share({});
  const code = () => app.store.get('post', 'page-book')!.shared!.code;
  expect(code()).toBeUndefined();
  expect(await share({ code: true })).toBe(key);
  const first = code()!;
  expect(first).toMatch(/^[2-9a-hjkmnp-z]{6}$/u);
  // Whatever else is changed about it, the code stays.
  await share({ remarks: true });
  expect(code()).toBe(first);

  // Without it there is not a word of the text, nor of what it is called.
  const shut = await at(key);
  const door = await shut.text();
  expect([shut.status, JSON.parse(door)]).toMatchObject([403, { error: 'code' }]);
  expect(door).not.toContain('The book');
  expect(await (await fetch(`${origin}/n/${key}`)).text()).not.toContain('The book');
  expect((await at(key, '', '/remarks', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), name: 'A', text: 'B' }) })).status).toBe(403);
  expect((await at(key, '', '/songs/1')).status).toBe(403);
  // Whoever writes here needs none.
  expect(await (await at(key, '', '', { headers: { cookie } })).json()).toEqual({ to: { post: 'page-book' } });

  const open = (said: unknown) => at(key, '', '/open', { method: 'POST', body: JSON.stringify({ code: said }) });
  for (const wrong of ['', undefined, null, {}, `${first}x`]) expect([(await open(wrong)).status]).toEqual([400]);
  const let_in = await open(` ${first.toUpperCase()} `);
  expect(let_in.status).toBe(200);
  const pass = let_in.headers.get('set-cookie')!.split(';')[0]!;
  expect(pass).not.toContain(first);
  const seen = await at(key, '', '', { headers: { cookie: `a=b; ${pass}` } });
  expect([seen.status, (await seen.json() as GuestNote).note.title]).toEqual([200, 'The book']);

  // None lets everybody in, and taken up again it is the same one. Another one comes with another link.
  await share({ code: false });
  expect((await at(key)).status).toBe(200);
  await share({ code: true });
  expect([code(), (await at(key, '', '', { headers: { cookie: pass } })).status]).toEqual([first, 200]);

  // Nobody gets to try them all, and whoever is in stays in.
  const now = (await open(code())).headers.get('set-cookie')!.split(';')[0]!;
  let said = 0;
  for (let tries = 0; tries < 25 && said !== 429; tries += 1) said = (await open('wrong')).status;
  expect([said, (await open(code())).status]).toEqual([429, 429]);
  expect((await at(key, '', '', { headers: { cookie: now } })).status).toBe(200);
  await share({ open: false });
});

test('it is given ready, and made anew when anything in it is not what it was', async () => {
  page('tale-whole', 'A tale', 'page-away', 1);
  page('tale-two', 'Its end', 'tale-whole', 1);
  const key = await share({ open: true, remarks: true, under: true }, 'tale-whole');
  apply('create', 'page-site', { title: 'Out there', space: 'default', slug: 'out-there', publishedAt: '2026-01-01T00:00:00.000Z', lang: 'en' });
  say('tale-whole', `The site has [it](${origin}/p/page-site) too.`);
  let mark = '';
  const asked = async (init: RequestInit = {}) => { const answer = await at(key, '', '', { headers: { 'if-none-match': mark, ...init.headers as Record<string, string> } }); mark = answer.headers.get('etag')!; return answer; };
  const first = await (await asked()).text();
  expect(first).toContain('The site has');
  expect(first).not.toContain('out-there');
  expect((await asked()).status).toBe(304);
  // What has nothing to do with it leaves it as it is.
  apply('create', 'page-far', { title: 'Far', space: 'default', slug: 'far', lang: 'en' });
  say('page-away', 'Something else.');
  expect((await asked()).status).toBe(304);

  const anew = async (change: () => unknown, reads: string) => { await change(); const answer = await asked(); expect([reads, answer.status, (await answer.text()).includes(reads)]).toEqual([reads, 200, true]); expect((await asked()).status).toBe(304); };
  await anew(() => app.releases.adopt('page-site', 'owner'), '/read/out-there');
  await anew(() => apply('update', 'tale-whole', { title: 'The great book' }), 'The great book');
  await anew(() => apply('update', 'tale-two', { title: 'Second' }), 'Second');
  await anew(() => say('tale-whole', 'It ends well.'), 'It ends well.');
  await anew(() => app.store.set('settings', 'settings', { name: 'Harbour' }), 'Harbour');
  await anew(() => app.store.add('remark', 'remark-here', { ...NEW_REMARK, post: 'tale-whole', body: 'tale-whole', text: 'Well said', by: 'guest', guest: { id: 'somebody', name: 'Ann' } }), 'Well said');

  // Whoever writes here goes on where they write it, on the page they were led to.
  expect(await (await at(key, '', '', { headers: { cookie } })).json()).toEqual({ to: { post: 'tale-whole' } });
  expect(await (await at(key, 'tale-two', '', { headers: { cookie } })).json()).toEqual({ to: { post: 'tale-two' } });
});

test('each guest is told which words are theirs, and strangers that none are', async () => {
  const key = await share({ open: true, remarks: true, under: true }, 'tale-whole');
  const talk = async (name: string) => (await at(key, 'tale-two', '/remarks', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), name, text: `${name} was here` }), headers: { origin } })).headers.get('set-cookie')!.split(';')[0]!;
  const mia = await talk('Mia');
  // They are told in the order they came, which two of one millisecond have none of.
  await Bun.sleep(5);
  const leo = await talk('Leo');
  const seen = async (as?: string) => { const { me, remarks } = await (await at(key, 'tale-two', '', as ? { headers: { cookie: as } } : {})).json() as GuestNote; return [me, ...remarks!.map(({ guest }) => guest!.id)]; };
  for (let twice = 0; twice < 2; twice += 1) {
    expect(await seen()).toEqual([null, 'guest-1', 'guest-2']);
    expect(await seen(mia)).toEqual(['Mia', 'me', 'guest-1']);
    expect(await seen(leo)).toEqual(['Leo', 'guest-1', 'me']);
  }
  const again = await at(key, 'tale-two', '', { headers: { cookie: mia } });
  expect((await at(key, 'tale-two', '', { headers: { cookie: mia, 'if-none-match': again.headers.get('etag')! } })).status).toBe(304);
});

test('only songs that are in what they were given are looked up', async () => {
  const key = await share({ open: true, under: true }, 'tale-whole');
  for (const [name, id] of [[':1111', '1111'], [':2222', '2222'], ['tape:1111', '1111'], [':3333', '3333'], [':111', '111']] as const) app.store.db.query('INSERT INTO songs (key, song, at) VALUES (?, ?, ?)').run(name, JSON.stringify({ id, title: 'Rain', artist: 'Nobody', artwork: '', url: '' }), Date.now());
  const has = async (id: string, more = '') => (await fetch(`${origin}/api/note/${key}/songs/${id}${more}`)).ok;
  say('page-away', '[!music id=2222]');
  expect([await has('1111'), await has('2222')]).toEqual([false, false]);
  say('tale-two', 'The number 3333 is only a number.\n\n[!music id=1111]');
  expect([await has('1111'), await has('111'), await has('3333'), await has('2222'), await has('1111', '?source=tape')]).toEqual([true, false, false, false, false]);
  say('tale-two', 'Silence.');
  expect(await has('1111')).toBe(false);
});
