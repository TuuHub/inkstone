// What an agent may do only when the owner says yes.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Auth } from '#core/server/auth.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Wants, type Said } from '#core/server/wants.ts';
import { NEW_BLOCK } from '#core/shared/blocks/define.ts';
import { ABILITIES, ASKABLE, LEVELS, levelIn, may, way, withLeave } from '#core/shared/may.ts';
import { BLOCKS, type FromServer, type Want } from '#core/shared/protocol.ts';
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
  socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
  const wants = () => heard.findLast((message) => message.type === 'wants')?.wants;
  await until(() => heard.some(({ type }) => type === 'agents'));
  return { wants, close: () => socket.close() };
}
async function until(is: () => unknown): Promise<void> {
  for (let tries = 0; tries < 200; tries += 1) { if (is()) return; await Bun.sleep(10); }
  throw new Error('It never came to that.');
}

test('how far somebody goes in a space is the most that lets them', () => {
  const since = '2026-01-01T00:00:00Z';
  const reach = { may: 'read', without: [], spaces: [], places: { 'space-club': { may: 'suggest', since } } } as const;
  expect(levelIn(reach, 'space-club')).toBe('suggest');
  expect(levelIn(reach, 'space-other')).toBe('read');
  expect(levelIn({ ...reach, may: 'write', spaces: null }, 'space-club')).toBe('write');
});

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

test('asked once more, several it wanted deleted are still the same ones, whatever has their names by then', async () => {
  const bittern = await agentWith('Bittern', { asks: ['delete'] });
  const make = async (title: string, more = {}) => (await bittern.use('create_post', { title, ...more })).data.id as string;
  const [first, second] = [await make('Sleet'), await make('Thaw')];
  const both = { posts: ['Sleet', second] };
  const ask = async () => JSON.parse((await bittern.use('delete', both)).said!) as object[];
  expect(await ask()).toMatchObject([{ waits_for_the_owner: true }, { waits_for_the_owner: true }]);
  const owner = await page();
  const mine = () => owner.wants()?.filter(({ agent }) => agent === 'Bittern') ?? [];
  await until(() => mine().length === 2);
  await call('POST', `wants/${mine().find(({ post }) => post === first)!.id}/yes`);
  expect(at.store.get('post', first)).toBeNull();
  expect(await ask()).toMatchObject([{ deleted: true }, { waits_for_the_owner: true }]);
  // Another is called that now. It was never asked about, and is not after a restart either.
  const later = await make('Sleet');
  expect(await ask()).toMatchObject([{ deleted: true }, { waits_for_the_owner: true }]);
  owner.close();
  at.stop();
  await at.start();
  expect(await ask()).toMatchObject([{ deleted: true }, { waits_for_the_owner: true }]);
  const wait = waitingFor('Bittern')!;
  expect(wait.post).toBe(second);
  await call('POST', `wants/${wait.id}/yes`);
  expect(await ask()).toMatchObject([{ deleted: true }, { deleted: true }]);
  expect(waitingFor('Bittern')).toBeUndefined();
  expect(at.store.get('post', later)).not.toBeNull();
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

test('one that waits hears the answer the moment it is given, once, and one that comes back later hears it too', async () => {
  const swift = await agentWith('Swift', { asks: ['manage', 'delete'] });
  const owner = await page();
  const mine = () => owner.wants()?.find(({ agent }) => agent === 'Swift');
  const answer = async (word: 'yes' | 'no') => { await until(mine); await call('POST', `wants/${mine()!.id}/${word}`); await until(() => !mine()); };
  await swift.use('set_up', { what: 'settings', set: { name: 'Mist' } });
  const waiting = swift.use('wait', { seconds: 5 });
  await answer('yes');
  expect((await waiting).data).toEqual({ threads: [], answers: [{ what: 'set_up for settings', given: { name: 'Mist' }, done: true, result: expect.objectContaining({ name: 'Mist' }) }] });
  // While nobody listened. What was heard by asking again is not said once more.
  await swift.use('set_up', { what: 'space', set: { name: 'Marsh', kind: 'notes' } });
  await answer('no');
  await swift.use('set_up', { what: 'settings', set: { name: 'Haze' } });
  await answer('yes');
  await swift.use('set_up', { what: 'settings', set: { name: 'Haze' } });
  expect((await swift.use('wait', { seconds: 1 })).data).toEqual({ threads: [], answers: [{ what: 'set_up for space', given: { name: 'Marsh', kind: 'notes' }, done: false, message: expect.stringContaining('said no') }] });
  expect((await swift.use('wait', { seconds: 1 })).data).toMatchObject({ threads: [], note: expect.stringContaining('Nothing yet') });
  owner.close();
});

test('it hears how a post went out: what it sent itself, what it asked for, and that it was not wanted', async () => {
  const [wren, tern] = [await agentWith('Plover', { may: 'publish' }), await agentWith('Tern', { asks: ['publish'] })];
  const draft = async (of: typeof wren, title: string) => (await of.use('write', { title, slug: title.toLowerCase(), markdown: 'Rain.', excerpt: 'Rain.', seo_description: 'Rain.' })).data.id as string;
  const own = await draft(wren, 'Sleet');
  expect((await wren.use('publish', { post: own })).data).toMatchObject({ published: true });
  expect((await wren.use('wait', { seconds: 20 })).data.answers).toMatchObject([{ what: 'publish', given: { post: own }, done: true, result: { published: true, readers_have_it: true, url: expect.stringContaining('sleet') } }]);

  const [out, later, never] = [await draft(tern, 'Gale'), await draft(tern, 'Squall'), await draft(tern, 'Drought')];
  for (const post of [out, later, never]) expect((await tern.use('publish', { post })).data).toMatchObject({ asked: true });
  expect((await call('POST', `posts/${out}/publish`, {})).status).toBe(200);
  expect((await tern.use('wait', { seconds: 20 })).data.answers).toMatchObject([{ what: 'publish', given: { post: out }, done: true, result: { published: true } }]);
  expect((await call('POST', `posts/${later}/schedule`, { at: '2099-01-01T00:00:00Z' })).status).toBe(200);
  await call('POST', `posts/${never}/dismiss`);
  expect((await tern.use('wait', { seconds: 1 })).data.answers).toMatchObject([
    { given: { post: later }, done: true, result: { published: false, scheduled: '2099-01-01T00:00:00.000Z' } }, { given: { post: never }, done: false, message: expect.stringContaining('said no') },
  ]);
  // How a post went is no answer to somebody who asks for the same again, another time.
  const off = async () => (await tern.use('publish', { post: out, off: true })).data;
  const isIn = (state: string, kind: string) => until(() => at.store.list('release').some((release: { post: string; state: string; kind: string }) => release.post === out && release.state === state && release.kind === kind));
  const yes = async () => { const { wants } = at.up!.app.agents as unknown as { wants: { waiting(): Want[] } }; expect((await call('POST', `wants/${wants.waiting().find(({ agent }) => agent === 'Tern')!.id}/yes`)).data).toEqual({ done: true }); };
  expect(await off()).toMatchObject({ waits_for_the_owner: true });
  await yes();
  await isIn('live', 'unpublish');
  expect(await off()).toMatchObject({ unpublished: true });
  at.store.db.query('UPDATE wants SET heard_at = 0 WHERE heard_at IS NOT NULL').run();
  expect((await call('POST', `posts/${out}/publish`, {})).status).toBe(200);
  expect(await off()).toMatchObject({ waits_for_the_owner: true });
  await yes();
  expect((await tern.use('wait', { seconds: 20 })).data.answers).toContainEqual(expect.objectContaining({ what: 'publish with off', given: { post: out }, done: true }));
  // It is nobody else's news.
  expect((await wren.use('wait', { seconds: 1 })).data.answers).toBeUndefined();
});

const waitingFor = (agent: string) => (at.up!.app.agents as unknown as { wants: { waiting(): Want[] } }).wants.waiting().find((want) => want.agent === agent);

test('no agent says yes to its own wish, and neither does anybody who was let in', async () => {
  const jay = await agentWith('Jay', { asks: ['manage'] });
  const { data: { key } } = await call('POST', 'agents', { name: 'Magpie', may: 'publish' });
  await jay.use('save_space', { name: 'Nest', kind: 'notes' });
  const { id } = waitingFor('Jay')!;
  const person = await at.invite({ may: 'publish' });
  for (const headers of [{ authorization: `Bearer ${key}` }, { cookie: person.cookie }, {}] as Record<string, string>[]) {
    for (const word of ['yes', 'no']) {
      const answer = await fetch(`${at.origin}/api/wants/${id}/${word}`, { method: 'POST', headers: { origin: at.origin, ...headers } });
      expect([401, 403]).toContain(answer.status);
    }
  }
  expect(waitingFor('Jay')!.id).toBe(id);
  expect(at.store.list('space').map(({ name }: { name: string }) => name)).not.toContain('Nest');
});

test('a yes does nothing for an agent that was sent away or shut out of the space since', async () => {
  const [kite, owl] = [await agentWith('Kite', { asks: ['delete'] }), await agentWith('Owl', { asks: ['delete'] })];
  const posts = [(await kite.use('create_post', { title: 'Stays' })).data.id as string, (await owl.use('create_post', { title: 'Stays too' })).data.id as string];
  await kite.use('delete', { post: posts[0] });
  await owl.use('delete', { post: posts[1] });
  const [first, second] = [waitingFor('Kite')!.id, waitingFor('Owl')!.id];
  await call('DELETE', `agents/${kite.id}`);
  expect((await call('POST', `wants/${first}/yes`)).status).toBe(404);
  at.store.add('space', 'elsewhere', { name: 'Elsewhere', kind: 'notes' });
  expect((await call('PATCH', `agents/${owl.id}`, { spaces: ['elsewhere'] })).status).toBe(200);
  expect((await call('POST', `wants/${second}/yes`)).data).toMatchObject({ done: false });
  for (const post of posts) expect(at.store.get('post', post)).not.toBeNull();
});

test('one that a stop cut short is put to the owner again, and is not said to be done', async () => {
  const db = openDatabase(':memory:');
  const auth = new Auth(db, 'http://localhost');
  const { agent } = auth.addAgent('Wren', 'write')!;
  const before = new Wants(db, auth, () => undefined);
  before.put(agent, 'save_space', { name: 'Shed' }, () => ({ post: null }));
  const [{ id }] = before.waiting() as [Want];
  // It never comes back.
  void before.grant(id, () => new Promise<Said>(() => undefined));
  expect(before.waiting()).toEqual([]);
  expect(before.refuse(id)).toBe(false);
  const after = new Wants(db, auth, () => undefined);
  expect(after.waiting()).toMatchObject([{ id }]);
  expect(after.put(agent, 'save_space', { name: 'Shed' }, () => ({ post: null })).state).toBe('waits');
  expect(after.news(agent).size).toBe(0);
  db.close();
});

// What is asked for by slug or title may be another's by the time the owner
// says yes, and they were shown the one it was when it was asked.
test('a yes is for the post that was asked about, though its slug has gone to another', async () => {
  const dove = await agentWith('Dove', { asks: ['delete'] });
  const meant = (await dove.use('create_post', { title: 'Old draft', slug: 'weather' })).data.id as string;
  await dove.use('delete', { post: 'weather' });
  expect(waitingFor('Dove')!.post).toBe(meant);
  at.store.set('post', meant, { slug: 'weather-before' });
  at.store.add('post', 'post-other', { title: 'Keep me', slug: 'weather' });
  await call('POST', `wants/${waitingFor('Dove')!.id}/yes`);
  expect(at.store.get('post', 'post-other')).not.toBeNull();
  expect(at.store.get('post', meant)).toBeNull();
});

test('and so for a tag and a space', async () => {
  const dotterel = await agentWith('Dotterel', { asks: ['delete'] });
  for (const [model, field] of [['tag', 'slug'], ['space', 'name']] as const) {
    at.store.add(model, `${model}-meant`, { name: 'Old', slug: 'swap' } as never);
    const name = model === 'tag' ? 'swap' : 'Old';
    await dotterel.use('delete', { [model]: name });
    at.store.set(model, `${model}-meant`, { name: 'Before', slug: 'before' } as never);
    at.store.add(model, `${model}-other`, { name: 'Keep', slug: 'keep', [field]: name } as never);
    await call('POST', `wants/${waitingFor('Dotterel')!.id}/yes`);
    expect([at.store.get(model, `${model}-meant`), at.store.get(model, `${model}-other`)]).toEqual([null, expect.anything()]);
  }
});

// A name may go to another and come back in time for the owner to read it.
test('and the owner is shown the one it will be done to', async () => {
  const whimbrel = await agentWith('Whimbrel', { asks: ['publish'] });
  at.store.add('space', 'space-menu', { name: 'Lent', kind: 'notes', sort: 'hand' });
  at.store.add('space', 'space-diary', { name: 'Menu', kind: 'notes', sort: 'hand' });
  await whimbrel.use('share_note', { space: 'Menu', open: true });
  at.store.set('space', 'space-diary', { name: 'Diary' });
  at.store.set('space', 'space-menu', { name: 'Menu' });
  expect(waitingFor('Whimbrel')!.given).toMatchObject({ space: 'space-diary' });
});

test('the page of conventions and a block are held to as well', async () => {
  const knot = await agentWith('Knot', { asks: ['delete', 'manage'] });
  const yes = () => call('POST', `wants/${waitingFor('Knot')!.id}/yes`);
  at.store.add('space', 'space-desk', { name: 'Desk', kind: 'notes' });
  at.store.add('post', 'post-rules', { title: 'House rules', space: 'space-desk' });
  at.store.add('post', 'post-mine', { title: 'Mine', space: 'space-desk' });
  await knot.use('save_space', { space: 'Desk', conventions_page: 'House rules' });
  at.store.set('post', 'post-rules', { title: 'Rules' });
  at.store.set('post', 'post-mine', { title: 'House rules' });
  await yes();
  expect(at.store.get('space', 'space-desk')!.conventions).toBe('post-rules');

  const named = (name: string) => `---\nblock: ${name}\nlabel: New\n---\n<p>x</p>\n`;
  for (const [id, name] of [['one', 'first'], ['two', 'second']] as const) at.store.add('block', `block-${id}`, { ...NEW_BLOCK, name, label: name, template: `<p>${id}</p>` });
  const swap = () => { at.store.set('block', 'block-one', { name: 'before' }); at.store.set('block', 'block-two', { name: 'first' }); };
  for (const input of [{ file: named('third'), was: 'first' }, { file: named('first') }]) {
    at.store.set('block', 'block-two', { name: 'second', label: 'second' });
    at.store.set('block', 'block-one', { name: 'first', label: 'first' });
    await knot.use('save_block', input);
    swap();
    await yes();
    expect(at.store.get('block', 'block-two')!.label).toBe('second');
  }
  at.store.set('block', 'block-two', { name: 'second' });
  at.store.set('block', 'block-one', { name: 'first' });
  await knot.use('delete', { block: 'first' });
  swap();
  await yes();
  expect([at.store.get('block', 'block-one'), at.store.get('block', 'block-two')]).toEqual([null, expect.anything()]);
});

test('what is not there is not put to the owner, who could mean only what takes its name later', async () => {
  const ruff = await agentWith('Ruff', { asks: ['publish', 'delete'] });
  for (const [tool, input] of [['delete', { tag: 'ghost' }], ['delete', { space: 'Ghost' }], ['delete', { block: 'ghost' }], ['share_note', { space: 'Ghost', open: true }]] as const) {
    await ruff.use(tool, input);
    expect(waitingFor('Ruff')).toBeUndefined();
  }
});
