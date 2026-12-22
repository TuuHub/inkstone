// What an agent may do only when the owner says yes.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ABILITIES, ASKABLE, LEVELS, may, way, withLeave } from '../src/shared/may.ts';
import type { FromServer, Want } from '../src/shared/protocol.ts';
import { Place } from './fakes.ts';

const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start(); });
afterAll(() => at.stop());

const call = async (method: string, path: string, body?: unknown, cookie = at.cookie) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: answer.status, data: await answer.json() as any };
};
/** Lets an agent in, and gives what it needs to do something. */
async function agentWith(name: string, leave: object) {
  const { data: { key, agent } } = await call('POST', 'agents', { name, may: 'write' });
  expect((await call('PATCH', `agents/${agent.id}`, leave)).status).toBe(200);
  const mcp = async (method: string, params: object = {}) => (await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()) as any;
  return {
    id: agent.id as string,
    takes: async (verb: string) => ((await mcp('tools/list')).result.tools as { name: string; inputSchema: { properties: Record<string, { description: string }> } }[]).find(({ name }) => name === verb)?.inputSchema.properties,
    tools: async () => Object.fromEntries(((await mcp('tools/list')).result.tools as { name: string; description: string }[]).map((tool) => [tool.name, tool.description])),
    async use(tool: string, input: object) {
      const { result, error } = await mcp('tools/call', { name: tool, arguments: input });
      if (error) return { none: error.message as string };
      const [{ text }] = result.content;
      return { bad: result.isError === true, said: text as string, data: text.startsWith('{') ? JSON.parse(text) : null };
    },
  };
}
/** One page of somebody's, and what it was last told to wait for them. */
async function page(cookie = at.cookie) {
  const heard: FromServer[] = [];
  const socket = new WebSocket(`${at.origin.replace('http', 'ws')}/sync`, { headers: { cookie, origin: at.origin } } as never);
  socket.onmessage = ({ data }) => { if (typeof data === 'string') heard.push(JSON.parse(data) as FromServer); };
  await new Promise((open) => { socket.onopen = open; });
  socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: 99 }));
  const wants = () => heard.findLast((message) => message.type === 'wants')?.wants;
  await until(() => heard.some(({ type }) => type === 'agents'));
  return { wants, close: () => socket.close() };
}
async function until(is: () => unknown): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) { if (is()) return; await Bun.sleep(10); }
  throw new Error('It never came to that.');
}

test('what is asked for is what may not be done, and leave is for that one thing', () => {
  for (const level of LEVELS) for (const without of [[], ['publish'], ['delete', 'manage']] as const) {
    const grant = { may: level, without, asks: ['delete'] as const };
    for (const ability of ABILITIES) {
      expect(way(grant, ability)).toBe(may(grant, ability) ? 'do' : ability === 'delete' ? 'ask' : 'no');
      expect(ABILITIES.filter((other) => may(withLeave(grant, 'delete'), other))).toEqual(ABILITIES.filter((other) => other === 'delete' || may(grant, other)));
    }
  }
  // As it was before anybody could say.
  expect(ASKABLE.map((ability) => way({ may: 'write', without: [] }, ability))).toEqual(['ask', 'no', 'no']);
  expect(way({ may: 'publish', without: ['publish'] }, 'publish')).toBe('ask');
  expect(way({ may: 'suggest', without: [] }, 'publish')).toBe('no');
  expect(way({ may: 'write', without: [], asks: [] }, 'publish')).toBe('no');
});

test('it waits for the owner, is done when they say yes, and the agent hears of it', async () => {
  const wren = await agentWith('Wren', { asks: ['manage', 'delete'] });
  const tools = await wren.tools();
  expect(tools.delete).toContain('The owner is asked first');
  // A tag it may change by itself, so that is said where it is not so.
  expect(tools.write).not.toContain('The owner is asked first');
  expect(tools.publish).toBeUndefined();
  const [owner, other] = [await page(), await page((await at.invite({ may: 'publish' })).cookie)];
  await until(() => owner.wants());
  expect(owner.wants()).toEqual([]);

  const first = await wren.use('set_settings', { name: 'Rain Check', languages: ['en'] });
  expect(first.data).toMatchObject({ done: false, waits_for_the_owner: true });
  await until(() => owner.wants()?.length);
  expect(owner.wants()).toMatchObject([{ agent: 'Wren', what: 'set_settings', given: { name: 'Rain Check' }, post: null }]);
  expect(at.store.settings.name).not.toBe('Rain Check');

  // Asked for again it is the same one, whichever way round it is put.
  expect((await wren.use('set_settings', { languages: ['en'], name: 'Rain Check' })).data).toMatchObject({ done: false });
  expect(owner.wants()).toHaveLength(1);

  const [{ id }] = owner.wants() as [Want];
  const both = await Promise.all([call('POST', `wants/${id}/yes`), call('POST', `wants/${id}/yes`)]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 404]);
  expect(both.find(({ status }) => status === 200)!.data).toEqual({ done: true });
  expect(at.store.settings.name).toBe('Rain Check');
  await until(() => !owner.wants()!.length);
  expect((await wren.use('set_settings', { name: 'Rain Check', languages: ['en'] })).data).toMatchObject({ name: 'Rain Check' });
  expect(owner.wants()).toEqual([]);

  // Nobody but the owner hears of any of it, or has a say.
  expect(other.wants()).toBeUndefined();
  owner.close();
  other.close();
});

test('one that was let in before there was a choice asks for posts to go out, as it did', async () => {
  const { data: { agent } } = await call('POST', 'agents', { name: 'Heron', may: 'write' });
  expect(agent.asks).toBeNull();
  const tools = await (await agentWith('Egret', {})).tools();
  expect(tools.publish).not.toContain('The owner is asked first');
  expect(tools.delete).toBeUndefined();
  const stork = await agentWith('Stork', { asks: ['publish'] });
  const { off, link, at: when } = (await stork.takes('publish'))!;
  for (const held of [off, link, (await stork.takes('comment'))!.take]) expect(held!.description).toContain('The owner is asked first');
  expect(when!.description).not.toContain('The owner is asked first');
  expect((await stork.tools()).delete).toBeUndefined();
});

test('a no stays a no, and one that cannot be done says why', async () => {
  const lark = await agentWith('Lark', { asks: ['manage', 'delete'] });
  const post = (await lark.use('create_post', { title: 'Drizzle' })).data;
  at.store.set('space', 'default', { sort: 'hand' });
  await lark.use('create_post', { title: 'Drops', under: post.id });
  const owner = await page();
  await lark.use('delete', { post: post.id });
  await until(() => owner.wants()?.length);
  expect(owner.wants()).toMatchObject([{ what: 'delete', post: post.id }]);
  // Another lies under it, which the agent is told as it would be if it had done it itself.
  const said = await call('POST', `wants/${owner.wants()![0]!.id}/yes`);
  expect(said.data).toMatchObject({ done: false, why: expect.stringContaining('1 more lie under it') });
  expect(await lark.use('delete', { post: post.id })).toMatchObject({ bad: true, said: expect.stringContaining('1 more lie under it') });

  await lark.use('save_space', { name: 'Puddles', kind: 'notes' });
  await until(() => owner.wants()?.length);
  const { id } = owner.wants()![0]!;
  expect((await call('POST', `wants/${id}/no`)).status).toBe(200);
  expect((await call('POST', `wants/${id}/yes`)).status).toBe(404);
  for (const _ of [1, 2]) expect(await lark.use('save_space', { name: 'Puddles', kind: 'notes' })).toMatchObject({ bad: true, said: expect.stringContaining('said no') });
  expect(at.store.list('space').map(({ name }: { name: string }) => name)).not.toContain('Puddles');
  owner.close();
});

test('it hears what came of a deletion though the post is gone', async () => {
  const finch = await agentWith('Finch', { asks: ['delete'] });
  const post = (await finch.use('create_post', { title: 'Hail' })).data;
  await finch.use('delete', { post: post.id });
  const owner = await page();
  await until(() => owner.wants()?.length);
  expect((await call('POST', `wants/${owner.wants()![0]!.id}/yes`)).data).toEqual({ done: true });
  expect(at.store.get('post', post.id)).toBeNull();
  expect((await finch.use('delete', { post: post.id })).data).toEqual({ deleted: true, can_be_restored_for_days: 30 });
  owner.close();
});

test('keys are kept from the screen, and all goes with the agent', async () => {
  const crow = await agentWith('Crow', { asks: ['manage'] });
  await crow.use('connect_storage', { endpoint: 'https://bucket.example.com', bucket: 'b', key: 'AKIA', secret: 'hush' });
  const owner = await page();
  await until(() => owner.wants()?.length);
  expect(owner.wants()![0]!.given).toEqual({ endpoint: 'https://bucket.example.com', bucket: 'b' });
  await call('DELETE', `agents/${crow.id}`);
  await until(() => !owner.wants()!.length);
  owner.close();
});

test('too much at once is not taken in', async () => {
  const rook = await agentWith('Rook', { asks: ['manage'] });
  for (let index = 0; index < 20; index += 1) expect((await rook.use('save_space', { name: `Pool ${index}`, kind: 'notes' })).bad).toBe(false);
  expect(await rook.use('save_space', { name: 'Pool 20', kind: 'notes' })).toMatchObject({ bad: true, said: expect.stringContaining('20 things wait') });
  expect((await call('PATCH', `agents/${rook.id}`, { asks: ['write'] })).status).toBe(400);
});
