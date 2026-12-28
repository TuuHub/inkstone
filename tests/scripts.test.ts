// The operations over HTTP, each by its own name. The verbs agents have for them are in verbs.test.ts.

import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { App } from '#core/server/app.ts';
import { Place } from './fakes.ts';

type Any = Record<string, any>;
const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start(); });
afterAll(() => at.stop());

const app = async (method: string, path: string, body?: unknown) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie: at.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return await answer.json() as Any;
};
/** Lets a script in, and gives what it asks with. */
async function script(name: string, leave: object) {
  const { key, agent } = await app('POST', 'agents', { name, may: 'read' });
  await app('PATCH', `agents/${agent.id}`, leave);
  const ask = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const answer = await fetch(`${at.origin}/v1${path}`, { headers: { authorization: `Bearer ${key}`, ...headers }, ...(body === undefined ? {} : { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }) });
    return { status: answer.status, data: await answer.json() as Any, headers: answer.headers };
  };
  const mcp = async (method: string, params: object = {}) => ((await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()) as Any).result as Any;
  return { id: agent.id as string, key: key as string, ask, mcp };
}

test('nobody comes in without a key, nor from a page elsewhere', async () => {
  const { key } = await script('Door', { may: 'read' });
  for (const path of ['', '/openapi.json', '/list_posts', '/nothing']) {
    const answer = await fetch(`${at.origin}/v1${path}`, { headers: { cookie: at.cookie } });
    expect([path, answer.status, answer.headers.get('www-authenticate')]).toEqual([path, 401, 'Bearer realm="inkstone"']);
  }
  expect((await fetch(`${at.origin}/v1`, { headers: { authorization: `Bearer ${key}`, origin: 'https://elsewhere.example' } })).status).toBe(403);
});

test('a key says whose it is and how far it goes', async () => {
  const wren = await script('Wren', { may: 'write', asks: ['publish', 'delete'], spaces: ['default'] });
  const { data } = await wren.ask('');
  expect(data).toMatchObject({ you: 'Wren', may: { read: 'do', suggest: 'do', write: 'do', publish: 'ask', delete: 'ask', manage: 'no' }, document: `${at.origin}/v1/openapi.json` });
  expect(data.spaces).toHaveLength(1);
  expect(data.operations).toContain('delete');
  expect(data.operations).not.toContain('set_settings');
});

test('the document has what this key may do, each as it is meant', async () => {
  for (const [name, leave] of [['All', { may: 'publish' }], ['Some', { may: 'write' }], ['Look', { may: 'read' }]] as const) {
    const one = await script(name, leave);
    const { data } = await one.ask('/openapi.json');
    const { agents, auth } = at.up!.app as App;
    const tools = agents.offers(auth.agents().find((agent) => agent.name === name)!);
    expect(Object.keys(data.paths)).toEqual(tools.map((tool) => `/${tool.name}`));
    for (const tool of tools) {
      const [method, said] = Object.entries(data.paths[`/${tool.name}`])[0] as [string, Any];
      expect([tool.name, method, said.operationId, said.description]).toEqual([tool.name, tool.needs === 'read' ? 'get' : 'post', tool.name, tool.description]);
      const takes = method === 'get' ? said.parameters.map((one: Any) => one.name) : Object.keys(said.requestBody.content['application/json'].schema.properties);
      expect([tool.name, takes]).toEqual([tool.name, Object.keys(tool.schema.properties)]);
      expect([tool.name, Boolean(said.responses[202])]).toEqual([tool.name, name === 'Some' && tool.name === 'publish_post' || name === 'Some' && ['retry_release', 'unpublish_post', 'share_note', 'answer_suggestion', 'make_speech'].includes(tool.name)]);
    }
    // Whatever it points at is there.
    for (const [, kind, what] of JSON.stringify(data).matchAll(/#\/components\/(\w+)\/(\w+)/gu)) expect(data.components[kind!][what!]).toBeDefined();
  }
});

test('it does what it is asked, and says in a word and a sentence what went wrong', async () => {
  const ada = await script('Ada', { may: 'write' });
  const made = await ada.ask('/create_post', { title: 'From a script', slug: 'from-a-script', markdown: 'One.' });
  expect([made.status, made.data.title]).toEqual([200, 'From a script']);
  expect((await ada.ask('/read_post?post=from-a-script')).data.markdown).toBe('One.');
  expect((await ada.ask('/read_post', { post: 'from-a-script' })).data.markdown).toBe('One.');
  await ada.ask('/create_post', { title: 'Another' });
  // A number behind a question mark is a number.
  expect((await ada.ask('/list_posts?limit=1')).data.posts).toHaveLength(1);
  // What it read there it has read: a change of the text goes on from it.
  expect((await ada.ask('/edit_post', { post: 'from-a-script', edits: [{ find: 'One.', replace: 'Two.' }] })).data.changed).toBe(true);

  const wrong = async (path: string, body?: unknown) => { const { status, data } = await ada.ask(path, body); expect(data.message).toBeString(); return [status, data.error]; };
  expect(await wrong('/read_post?post=nobody')).toEqual([404, 'missing']);
  expect(await wrong('/read_post')).toEqual([400, 'invalid']);
  expect(await wrong('/read_post?post=from-a-script&loud=1')).toEqual([400, 'invalid']);
  expect(await wrong('/fly', {})).toEqual([404, 'unknown']);
  expect(await wrong('/fly')).toEqual([404, 'unknown']);
  expect(await wrong('/set_settings', { name: 'Mine' })).toEqual([403, 'may']);
  expect(await wrong('/create_post', 'not json')).toEqual([400, 'invalid']);
  expect(await wrong('/create_post', '["a"]')).toEqual([400, 'invalid']);
  // A link that somebody follows never changes anything.
  const followed = await ada.ask('/create_post?title=Followed');
  expect([followed.status, followed.data.error, followed.headers.get('allow')]).toEqual([405, 'method', 'POST']);
  expect((await ada.ask('/list_posts?query=followed')).data.total).toBe(0);
});

test('what takes the word of the owner waits for it here too', async () => {
  const bee = await script('Bee', { may: 'write', asks: ['manage'] });
  const rename = () => bee.ask('/set_settings', { name: 'Hive' });
  expect(await rename()).toMatchObject({ status: 202, data: { waits_for_the_owner: true } });
  expect((await rename()).status).toBe(202);
  const waiting = at.up!.app.agents.wants.waiting() as Any[];
  expect(waiting).toHaveLength(1);
  await app('POST', `wants/${waiting[0]!.id}/yes`);
  expect(await rename()).toMatchObject({ status: 200, data: { name: 'Hive' } });
  expect((await bee.ask('/save_space', { name: 'Shed', kind: 'notes' })).status).toBe(202);
  await app('POST', `wants/${at.up!.app.agents.wants.waiting()[0].id}/no`);
  expect(await bee.ask('/save_space', { name: 'Shed', kind: 'notes' })).toMatchObject({ status: 403, data: { error: 'refused' } });
});

test('the same request sent twice counts once, where it has a key of its own', async () => {
  const cy = await script('Cy', { may: 'write' });
  const once = (key: string, body: object) => cy.ask('/create_post', body, { 'idempotency-key': key });
  const [first, again] = [await once('a', { title: 'Once' }), await once('a', { title: 'Once' })];
  expect([again.status, again.data.id]).toEqual([200, first.data.id]);
  expect((await once('b', { title: 'Once' })).data.id).not.toBe(first.data.id);
  expect(await once('a', { title: 'Something else' })).toMatchObject({ status: 422, data: { error: 'key_used' } });
  // What went wrong is not kept, and another script has keys of its own.
  expect((await once('c', { title: 'Lost', space: 'nowhere' })).status).toBe(404);
  expect((await once('c', { title: 'Found' })).status).toBe(200);
  const dee = await script('Dee', { may: 'write' });
  expect((await dee.ask('/create_post', { title: 'Once' }, { 'idempotency-key': 'a' })).data.id).not.toBe(first.data.id);
  // Two at the same moment.
  const both = await Promise.all([1, 2, 3].map(() => cy.ask('/add_file', { data: 'iVBORw0KGgo=', type: 'image/png' }, { 'idempotency-key': 'd' })));
  expect(both.filter(({ status }) => status === 200).length).toBeGreaterThan(0);
  expect(both.every(({ status }) => status === 200 || status === 409)).toBe(true);
});

test('all of it can be fetched, as far as the key sees, until the key is gone', async () => {
  const [space] = (await app('GET', 'sites')).sites as Any[];
  const owner = await script('Keeper', { may: 'publish' });
  await owner.ask('/save_space', { name: 'Hidden', kind: 'notes' });
  await owner.ask('/create_post', { title: 'Nobody knows', space: 'Hidden', markdown: 'Hush.' });
  await owner.ask('/create_post', { title: 'Known', markdown: 'Loud.' });
  const eve = await script('Eve', { may: 'read', spaces: [space!.space ?? 'default'] });
  const fetched = async (who: typeof eve) => { const { data: { url } } = await who.ask('/export_all'); return { url, zip: await (await fetch(url)).text() }; };
  expect((await fetched(owner)).zip).toContain('Hush.');
  const { url, zip } = await fetched(eve);
  expect(zip).toContain('Loud.');
  expect(zip).not.toContain('Hush.');
  expect(zip).not.toContain('Nobody knows');
  await app('DELETE', `agents/${eve.id}`);
  expect((await fetch(url)).status).toBe(404);
  expect((await fetch(`${at.origin}/takeout/none`)).status).toBe(404);
});

test('version operations follow the current space of the post they belong to', async () => {
  const keeper = await script('Version keeper', { may: 'publish' });
  const writer = await script('Version writer', { may: 'write', spaces: ['default'] });
  const { data: { id: post } } = await keeper.ask('/create_post', { title: 'Moving draft', markdown: 'Before.' });
  expect((await keeper.ask('/edit_post', { post, edits: [{ find: 'Before.', replace: 'After.' }] })).data.changed).toBe(true);
  const { data: { versions } } = await keeper.ask('/list_versions', { post });
  const { version } = versions[0];
  const aliases = spyOn(at.up!.app.store, 'postsBySlug');
  try {
    expect(await writer.ask('/read_version', { version })).toMatchObject({ status: 200, data: { markdown: 'Before.' } });
    expect(aliases).not.toHaveBeenCalled();
  } finally {
    aliases.mockRestore();
  }
  expect(await writer.ask('/read_version', { version, post: 'Moving draft' })).toMatchObject({ status: 200, data: { markdown: 'Before.' } });
  const { data: { id: other } } = await keeper.ask('/create_post', { title: 'Other draft' });
  expect(await writer.ask('/read_version', { version, post: other })).toMatchObject({ status: 400, data: { error: 'invalid' } });

  expect((await keeper.ask('/save_space', { name: 'Version archive', kind: 'notes' })).status).toBe(200);
  expect((await keeper.ask('/set_post', { post, space: 'Version archive' })).status).toBe(200);
  for (const [path, input] of [
    ['/read_version', { version }],
    ['/restore_version', { version }],
    ['/name_version', { version, name: 'Earlier' }],
  ] as const) {
    expect(await writer.ask(path, input)).toMatchObject({ status: 404, data: { error: 'missing' } });
  }
  expect((await keeper.ask('/read_post', { post })).data.markdown).toBe('After.');
  expect((await keeper.ask('/list_versions', { post })).data.versions).toEqual(versions);
});

test('a post brought from elsewhere counts as out, and only what changed can be asked for', async () => {
  const finn = await script('Finn', { may: 'publish' });
  await finn.ask('/create_post', { title: 'Old', slug: 'old', markdown: 'Old words.' });
  expect((await finn.ask('/publish_post', { post: 'old', already_out: true })).status).toBe(400);
  await finn.ask('/set_post', { post: 'old', published_at: '2020-02-02T00:00:00.000Z' });
  expect((await finn.ask('/publish_post', { post: 'old', already_out: true })).data).toMatchObject({ published: true });
  expect((await finn.ask('/release_status?post=old')).data).toMatchObject({ state: 'live', live_at: '2020-02-02T00:00:00.000Z' });
  expect((await finn.ask('/read_post?post=old')).data).toMatchObject({ status: 'published', published_at: '2020-02-02T00:00:00.000Z' });
  expect((await finn.ask('/publish_post', { post: 'old', already_out: true })).data.message).toContain('already');
  // It is with readers, so there is nothing to send once more.
  expect((await finn.ask('/retry_release', { post: 'old' })).status).toBe(400);

  const since = new Date().toISOString();
  await Bun.sleep(5);
  await finn.ask('/create_post', { title: 'New' });
  expect((await finn.ask(`/list_posts?changed_since=${since}`)).data.posts.map(({ title }: Any) => title)).toEqual(['New']);
  expect((await finn.ask('/list_posts?changed_since=lately')).status).toBe(400);
});

test('what failed can be sent once more', async () => {
  const gil = await script('Gil', { may: 'publish' });
  await gil.ask('/create_post', { title: 'Try', slug: 'try', markdown: 'Words.', excerpt: 'Words.' });
  expect((await gil.ask('/retry_release', { post: 'try' })).status).toBe(400);
  const { data } = await gil.ask('/publish_post', { post: 'try' });
  const state = async () => (await gil.ask('/release_status?post=try')).data.state as string;
  const live = async () => { for (let tries = 0; tries < 200 && await state() !== 'live'; tries += 1) await Bun.sleep(10); return state(); };
  expect(await live()).toBe('live');
  at.store.set('release', data.release, { state: 'failed', error: 'The site is away' });
  expect(await state()).toBe('failed');
  expect((await gil.ask('/retry_release', { post: 'try' })).data).toMatchObject({ release: data.release, error: null });
  expect(await live()).toBe('live');
});

test('every key of a site can be ended', async () => {
  const hal = await script('Hal', { may: 'publish' });
  const { data } = await hal.ask('/connect_site', { new_key: true });
  const read = () => fetch(`${at.origin}/api/site/posts`, { headers: { authorization: `Bearer ${data.new_key}` } });
  expect((await read()).status).toBe(200);
  await hal.ask('/connect_site', { drop_key: true });
  expect((await read()).status).toBe(401);
});

test('what an agent is told at first is never cut off, however many blocks there are', async () => {
  const ivy = await script('Ivy', { may: 'publish' });
  at.store.set('settings', 'settings', { music: true, credits: true });
  const told = async () => (await ivy.mcp('initialize', { protocolVersion: '2025-11-25' })).instructions as string;
  const few = await told();
  expect(few).toContain('You are a user here, Ivy:');
  expect(few.length).toBeLessThanOrEqual(4096);
  for (let n = 0; n < 60; n += 1) {
    const { status } = await ivy.ask('/save_block', { file: `---\nblock: a-place-to-go-to-${n}\nlabel: Place ${n}\nform: mark\nabout: Where something is, with a line about it that is of some length.\nfields:\n  - { key: name, label: Name, type: text }\n---\n<p>{{name}}</p>\n` });
    expect(status).toBe(200);
  }
  const many = await told();
  expect(many.length).toBeLessThanOrEqual(4096);
  expect(many).toContain('list_blocks says how these are written');
  expect(many).toContain('a-place-to-go-to-');
  expect(many).toMatch(/ and \d+ more\.$/u);
});

test('a publisher whose permission changes during preparation cannot finish the release', async () => {
  const { releases, auth, store } = at.up!.app as App;
  const publisher = await script('Publisher in review', { may: 'publish' });
  const { data: { id: post } } = await publisher.ask('/create_post', { title: 'Still private', slug: 'still-private', markdown: 'Waiting for review.' });
  await publisher.ask('/set_post', { post, published_at: '2020-02-02T00:00:00.000Z' });
  const ready = spyOn(releases, 'ready').mockImplementation(async () => {
    auth.allowAgent(publisher.id, { may: 'write', spaces: null });
  });
  try {
    for (const extra of [{}, { already_out: true }, { at: new Date(Date.now() + 60_000).toISOString() }]) {
      auth.allowAgent(publisher.id, { may: 'publish', spaces: null });
      const answer = await publisher.ask('/publish_post', { post, ...extra });
      expect(answer.status).toBe(404);
      expect(store.get('post', post)).toMatchObject({ live: null, due: null });
    }
    expect(ready).toHaveBeenCalledTimes(3);
  } finally { ready.mockRestore(); }
});
