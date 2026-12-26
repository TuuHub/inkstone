// What the owner gave an agent is all it has: its key lets nobody in and changes
// nobody's rights, its own included, and one kept to a space changes nothing
// that is everybody's.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { ABILITIES } from '#core/shared/may.ts';
import { MAIN } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'grants-'));
writeFileSync(join(folder, 'index.html'), '<title></title>');
const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(async () => { await server.stop(true); rmSync(folder, { recursive: true, force: true }); });
const at = `http://localhost:${server.port}`;

/** An agent that may do everything there is to give, in these spaces or in all. */
const agent = (name: string, spaces: string[] | null = null) => {
  const { key, agent: { id } } = app.auth.addAgent(name, 'publish', spaces)!;
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  return {
    id,
    ask: (method: string, path: string, body?: object) => fetch(`${at}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }),
    async use(tool: string, input: object) {
      const answer = await (await fetch(`${at}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) })).json() as { result: { isError?: boolean; content: { text: string }[] } };
      return { bad: answer.result.isError === true, said: answer.result.content[0]!.text };
    },
  };
};

test('with its key an agent lets nobody in, and gives neither itself nor another anything', async () => {
  const [wren, finch] = [agent('Wren'), agent('Finch', [MAIN])];
  app.auth.allowAgent(wren.id, { without: ['manage'], asks: [] });
  const before = JSON.stringify(app.auth.agents().map(({ seenAt: _, ...rest }) => rest));
  const more = { may: 'publish', without: [], asks: [...ABILITIES].slice(2), spaces: null };
  for (const [method, path, body] of [
    ['GET', '/api/agents'], ['POST', '/api/agents', { name: 'Third', ...more }], ['PATCH', `/api/agents/${wren.id}`, more], ['PATCH', `/api/agents/${finch.id}`, more],
    ['POST', '/api/wants/any/yes'], ['POST', '/api/oauth/allow', { name: 'Wren', may: 'publish' }], ['POST', '/api/people', { email: 'me@example.com', may: 'publish' }],
  ] as const) expect([path, (await wren.ask(method, path, body)).status]).toEqual([path, 401]);
  expect(JSON.stringify(app.auth.agents().map(({ seenAt: _, ...rest }) => rest))).toBe(before);
  expect(app.people.all()).toEqual([]);
});

// As storage, backups, preferences, blocks and the voice are refused it, and as a person who sees
// only some spaces is refused the settings.
test('an agent kept to some spaces does not change the settings of the whole library', async () => {
  const rail = agent('Rail', [MAIN]);
  const was = app.store.settings.name;
  const answer = await rail.use('set_settings', { name: 'Renamed by Rail' });
  expect([app.store.settings.name, answer.bad]).toEqual([was, true]);
});

// Readers see it before anybody has said yes to it.
test('the picture of a tag takes the permission to publish, and its name does not', async () => {
  app.store.apply({ id: 'change-tag-dusk', model: 'tag', record: 'tag-dusk', op: 'create', set: { name: 'Dusk', slug: 'dusk' }, at: new Date().toISOString() }, 'owner');
  const [plover, heron] = [agent('Plover'), agent('Heron')];
  app.auth.allowAgent(plover.id, { without: ['publish'], asks: [] });
  const image = 'https://example.com/dusk.jpg';
  expect((await plover.use('save_tag', { tag: 'dusk', image })).bad).toBe(true);
  expect((await plover.use('save_tag', { tag: 'dusk', name: 'Late dusk' })).bad).toBe(false);
  expect(app.store.get('tag', 'tag-dusk')).toMatchObject({ name: 'Late dusk', image: '' });
  expect((await heron.use('save_tag', { tag: 'dusk', image, image_by: { name: 'Lin' } })).bad).toBe(false);
  expect(app.store.get('tag', 'tag-dusk')).toMatchObject({ image, imageBy: { name: 'Lin', url: '' } });
  // Another picture is not by whoever the last one was.
  await heron.use('save_tag', { tag: 'dusk', image: 'https://example.com/night.jpg' });
  expect(app.store.get('tag', 'tag-dusk')).toMatchObject({ imageBy: null });
  app.store.apply({ id: 'change-tag-dusk-2', model: 'tag', record: 'tag-dusk', op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
});

// A tag is on posts of every space, and a person needs all of them to delete one.
test('an agent kept to some spaces does not delete a tag of the whole library', async () => {
  app.store.apply({ id: 'change-tag-soup', model: 'tag', record: 'tag-soup', op: 'create', set: { name: 'Soup', slug: 'soup' }, at: new Date().toISOString() }, 'owner');
  const answer = await agent('Lark', [MAIN]).use('delete', { tag: 'soup' });
  expect([app.store.list('tag').map(({ name }) => name), answer.bad]).toEqual([['Soup'], true]);
});

test('nor does it change one that is only on posts it does not see', async () => {
  const lent = [{ id: 'space-lent', name: 'Lent' }, { id: 'space-own', name: 'Own' }];
  const add = (model: 'space' | 'tag' | 'post', record: string, set: object) => app.store.apply({ id: `change-${record}`, model, record, op: 'create', set: { ...set }, at: new Date().toISOString() }, 'owner');
  for (const { id, name } of lent) add('space', id, { name, kind: 'notes' });
  add('tag', 'tag-hidden', { name: 'Hidden', slug: 'hidden' });
  add('post', 'post-hidden', { title: 'Hidden', space: 'space-own', tags: ['tag-hidden'] });
  const crake = agent('Crake', ['space-lent']);
  for (const input of [{ tag: 'hidden', name: 'Changed' }, { name: 'Hidden', slug: 'changed' }]) expect((await crake.use('save_tag', input)).bad).toBe(true);
  expect(app.store.get('tag', 'tag-hidden')).toMatchObject({ name: 'Hidden', slug: 'hidden' });
  add('post', 'post-seen', { title: 'Seen', space: 'space-lent', tags: ['tag-hidden'] });
  expect((await crake.use('save_tag', { tag: 'hidden', name: 'Changed' })).bad).toBe(false);
});
