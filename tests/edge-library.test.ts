// Posts that are thrown away, a big import that is searched, and what the platform does to values.

import { afterEach, expect, test } from 'bun:test';

import { first, quiet, shut } from './edge-person.ts';

afterEach(shut);

for (const [name, id] of [['as a page makes its ids', crypto.randomUUID()], ['with an id as long as ids may be', 'a'.repeat(64)]] as const) {
  test(`a post ${name} is written, thrown away and gone for good`, async () => {
    const { world, me } = await first();
    await me.post('To go', 'Not for long.', id);
    const line = await me.line();
    await line.tx(id, {}, 'delete');
    await world.sleep();
    expect((await me.ask('DELETE', `/api/trash/${id}`)).status).toBe(200);
    expect(world.db.query<{ n: number }, []>('SELECT count(*) AS n FROM trash').get()!.n).toBe(0);
    quiet(world);
  });
}

test('search finds what a big import brought, also with many and long words', async () => {
  const { world, me } = await first();
  const tool = await me.agent();
  for (let at = 0; at < 150; at += 1) expect((await tool('create_post', { title: `Entry ${at}`, markdown: `Words about lake number ${at}.` })).error).toBeNull();
  await world.sleep();
  for (const query of ['lake', 'lake number 149', `${'long '.repeat(20)}lake`, '湖'.repeat(30), '100%_sure']) {
    const found = await tool('list_posts', { query });
    expect([query, found.error]).toEqual([query, null]);
    if (query === 'lake number 149') expect(JSON.stringify(found.data)).toContain('Entry 149');
  }
  expect((await me.ask('GET', '/api/export')).status).toBe(200);
  quiet(world);
}, 60_000);

test('settings come back as they were set', async () => {
  const { world, me } = await first();
  const line = await me.line();
  await line.tx('settings', { languages: ['zh', 'en'], translate: true }, 'update', 'settings');
  await me.ask('PATCH', '/api/account/prefs', { theme: 'dark' });
  await world.sleep();
  const after = await me.line();
  expect(JSON.stringify(after.said())).toContain('"languages":["zh","en"]');
  quiet(world);
});
