// The addresses the server answers, and who opens which.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { deletes, owner, publishes, reads, runs, writes } from '#core/server/doors/door.ts';
import { Place } from './fakes.ts';

const at = new Place();
const ask = (path: string, method = 'GET', body?: unknown, cookie = at.cookie) =>
  fetch(at.origin + path, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start(); });
afterAll(() => at.stop());

/** Answered before anybody is signed in, or for a site and a guest, who have a key to one thing. */
const OPEN = /^\/api\/(?:me$|login\/|note\/|site\/)/u;

test('every address of the app says who may, and lets nobody else in', async () => {
  const rights = new Set<unknown>([owner, runs, publishes, deletes, writes, reads]);
  const routes = at.up!.app.routes as { method: string; path: string; handler: unknown }[];
  const behind = Map.groupBy(routes.filter(({ method, path }) => method !== 'ALL' && path.startsWith('/api/') && !OPEN.test(path)), ({ method, path }) => `${method} ${path}`);
  expect(behind.size).toBeGreaterThan(50);
  expect([...behind].filter(([, handlers]) => !rights.has(handlers[0]!.handler)).map(([what]) => what)).toEqual([]);

  const needs = (what: string) => behind.get(what)?.[0]?.handler;
  expect(needs('POST /api/people')).toBe(owner);
  expect(needs('POST /api/agents')).toBe(owner);
  expect(needs('PUT /api/storage')).toBe(runs);
  expect(needs('POST /api/posts/:id/publish')).toBe(publishes);
  expect(needs('POST /api/media')).toBe(writes);

  // The same from outside, for somebody who may only read.
  const { cookie } = await at.invite({ may: 'read' });
  for (const [what, handlers] of behind) {
    const [method, path] = what.split(' ') as [string, string];
    const address = path.replace(/:version\{[^}]*\}+/u, '1').replace(/:\w+(?:\{.*\})?/gu, 'x');
    expect([what, (await ask(address, method, method === 'GET' ? undefined : {}, '')).status]).toEqual([what, 401]);
    if (handlers[0]!.handler !== reads) expect([what, (await ask(address, method, method === 'GET' ? undefined : {}, cookie)).status]).toEqual([what, 403]);
  }
});

/** What an agent asks for instead, by the names of agents.ts. Whoever adds an address says so here, or below why it is for people alone. */
const SAME: Record<string, string> = {
  'POST /api/posts/:id/publish': 'publish_post', 'POST /api/posts/:id/schedule': 'publish_post', 'POST /api/posts/:id/unschedule': 'publish_post', 'POST /api/posts/:id/adopt': 'publish_post',
  'POST /api/posts/:id/unpublish': 'unpublish_post', 'POST /api/posts/:id/put-back': 'publish_post', 'POST /api/posts/:id/share': 'share_note', 'POST /api/spaces/:id/share': 'share_note', 'POST /api/posts/:id/link': 'share_note', 'POST /api/spaces/:id/link': 'share_note', 'POST /api/posts/:id/draft': 'preview_post', 'GET /api/sites/:id/look': 'preview_post', 'POST /api/releases/:id/retry': 'retry_release',
  'GET /api/posts/:id/links': 'read_post', 'GET /api/posts/:id/beside': 'add_comment', 'POST /api/posts/:id/take-back': 'undo_changes', 'GET /api/versions/:body': 'list_versions', 'GET /api/versions/:version{[0-9]+}': 'read_version', 'POST /api/versions/:version{[0-9]+}': 'restore_version', 'PUT /api/versions/:version{[0-9]+}': 'name_version', 'PUT /api/versions/:body': 'name_version',
  'POST /api/trash/:id': 'restore_post', 'GET /api/export': 'export_all', 'GET /api/export/:id': 'export_post', 'GET /api/pages/:id': 'export_post', 'GET /api/pages/:id/picture': 'export_post', 'GET /api/account/prefs': 'set_preferences', 'PATCH /api/account/prefs': 'set_preferences', 'GET /api/backups': 'set_backups', 'PATCH /api/backups': 'set_backups', 'POST /api/drive/copies': 'set_backups',
  'GET /api/sites': 'list_spaces', 'POST /api/sites/look': 'save_space', 'POST /api/sites/feed': 'save_space', 'POST /api/sites/:id/says': 'connect_site', 'DELETE /api/sites/:id/says': 'connect_site', 'PATCH /api/sites/:id': 'connect_site', 'POST /api/sites/:id/notices': 'connect_site', 'POST /api/sites/:id/notices/:listener/test': 'connect_site', 'DELETE /api/sites/:id/notices/:listener': 'connect_site', 'POST /api/sites/:id/key': 'connect_site', 'DELETE /api/sites/:id/key': 'connect_site',
  'POST /api/sites/:id/outlet': 'connect_site', 'PUT /api/sites/:id/outlet': 'connect_site', 'DELETE /api/sites/:id/outlet': 'connect_site',
  'GET /api/version': 'get_settings', 'GET /api/storage': 'connect_storage', 'PUT /api/storage': 'connect_storage', 'DELETE /api/storage': 'connect_storage', 'POST /api/storage/buckets/:id': 'connect_storage', 'POST /api/storage/move': 'connect_storage', 'POST /api/storage/lean': 'connect_storage', 'GET /api/storage/usage': 'connect_storage',
  'GET /api/speech': 'set_speech', 'PATCH /api/speech': 'set_speech', 'POST /api/speech/tries': 'set_speech', 'GET /api/speech/of/:body': 'read_speech', 'PATCH /api/speech/of/:body': 'edit_speech', 'POST /api/speech/of/:body': 'make_speech', 'POST /api/speech/out/:body': 'make_speech',
  'POST /api/media': 'add_file', 'POST /api/media/from': 'add_file', 'GET /api/photos': 'find_photos', 'GET /api/songs/search': 'find_songs', 'GET /api/songs/:id{[0-9]{1,20}}': 'find_songs', 'GET /api/face': 'make_link_card', 'GET /api/player': 'make_link_card', 'GET /api/work': 'find_work', 'GET /api/models': 'find_models', 'GET /api/model': 'find_models',
  'GET /api/blocks': 'list_blocks', 'POST /api/blocks/redraw': 'redraw_blocks', 'GET /api/blocks/skill': 'how_to_make_a_block', 'GET /api/widgets/:name': 'read_widget', 'POST /api/widgets': 'make_widget', 'GET /api/widgets': 'how_to_make_a_widget',
};
const PEOPLE: [RegExp, string][] = [
  [/ \/api\/(?:account(?!\/prefs)|logout|devices|passkey|people|places|knocks|agents|oauth)/u, 'who gets in, and how'],
  [/ \/api\/reminders/u, 'where a person is reached, which an agent could otherwise write to'],
  [/^POST \/api\/version$/u, 'which version runs, after which everything restarts'],
  [/^POST \/api\/report$/u, 'words in public, which only whoever wrote them sends'],
  [/ \/api\/wants\//u, 'the word an agent waits for'],
  [/ \/api\/(?:library$|texts)/u, 'the copy that a new browser keeps'],
  [/ \/api\/posts\/:id\/(?:keep|unkeep|dismiss|parts|without)$/u, 'looking over what agents did'],
  [/^DELETE \/api\/(?:trash|storage\/unused)/u, 'after which nothing brings it back'],
  [/^(?:PUT|DELETE) \/api\/drive$|^POST \/api\/drive\/(?:sign-in|key|key\/safe)$/u, 'where everything is copied to, and the key that opens it'],
  [/\/restore$/u, 'takes back all that anybody did since, and who may do what'],
  [/ \/api\/(?:backups\/:name|speech\/key\/:maker|photos\/key|model\/(?:settings|key\/:maker|test))$/u, 'the keys to everything, and to what costs money'],
  [/ \/api\/(?:restate\/:body|media\/:name\/preview|photos|mark\/:name|piece|speech\/tries\/:id|widgets\/:name)$/u, 'what an open page needs to draw, or says of what it drew'],
  [/ \/api\/(?:ask|blocks\/design|widgets\/design|posts\/:id\/translate)$/u, 'asking a model, which an agent is'],
];

test('what a person can do here an agent can too, but for what is theirs alone', () => {
  const { auth, agents, routes, store } = at.up!.app;
  store.set('settings', 'settings', { music: true, credits: true });
  const names = new Set((agents.offers({ ...auth.addAgent('Everything', 'publish').agent }) as { name: string }[]).map(({ name }) => name));
  const all = [...new Set((routes as { method: string; path: string }[]).filter(({ method, path }) => method !== 'ALL' && path.startsWith('/api/') && !OPEN.test(path)).map(({ method, path }) => `${method} ${path}`))];
  expect(all.filter((what) => !(what in SAME) && !PEOPLE.some(([which]) => which.test(what)))).toEqual([]);
  expect(Object.keys(SAME).filter((what) => !all.includes(what))).toEqual([]);
  // Only backups still require external configuration.
  expect([...new Set(Object.values(SAME))].filter((name) => !names.has(name)).sort()).toEqual(['set_backups']);
});

test('an address that is not there, and one that is asked in a way it does not know', async () => {
  expect((await ask('/api/nothing')).status).toBe(404);
  expect((await ask('/api/nothing', 'POST', {})).status).toBe(404);
  const wrong = await ask('/api/storage', 'PATCH', {});
  expect([wrong.status, wrong.headers.get('allow')]).toEqual([405, 'GET, HEAD, PUT, DELETE']);
  // A reader who is lost gets the way back.
  for (const path of ['/read/no-such-post', '/read/a/b/c', '/read/~nowhere']) {
    const lost = await ask(path);
    expect([path, lost.status, lost.headers.get('cache-control')]).toEqual([path, 404, 'no-store']);
    expect(await lost.text()).toMatch(/<h1>404<\/h1><p class="meta"><a href="[^"]+\/read">/u);
  }
  expect((await ask('/p/abc')).status).toBe(200);
  // Nobody who wants a picture is helped by the app's page.
  for (const path of ['/media', '/media/none.png', '/media/a/b.png', '/widget', '/draft', '/n']) expect([path, (await ask(path)).status]).toEqual([path, 404]);
});

test('what cannot be read is taken as nothing said', async () => {
  for (const body of ['', 'not json', 'null', '7']) {
    const answer = await fetch(`${at.origin}/api/agents`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body });
    expect([body, answer.status]).toEqual([body, 400]);
  }
});

test('HEAD says of a file what GET does, and how long it is', async () => {
  const film = crypto.getRandomValues(new Uint8Array(5000));
  const kept = await fetch(`${at.origin}/api/media`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie, 'content-type': 'video/mp4' }, body: film });
  const { url } = await kept.json() as { url: string };
  const [head, get] = [await fetch(url, { method: 'HEAD' }), await fetch(url)];
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe('5000');
  expect(head.headers.get('content-type')).toBe(get.headers.get('content-type'));
  expect((await get.arrayBuffer()).byteLength).toBe(5000);
});
