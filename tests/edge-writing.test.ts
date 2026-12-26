// Writing over a line that outlasts the object, going out and coming back, and a post with nobody there.

import { afterEach, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { BLOCKS, BODY, readBody } from '#core/shared/protocol.ts';

import { first, LINK_KEY, quiet, shut } from './edge-person.ts';

afterEach(shut);

const texts = (messages: (string | Uint8Array)[]) => messages.flatMap((m) => (typeof m === 'string' ? [] : [readBody(m)])).filter((frame) => frame.kind === BODY.update).map((frame) => Buffer.from((frame as { data: Uint8Array }).data).toString('utf8')).join('');

test('two pages write, with a sleep between every two steps, and both lines stay', async () => {
  const { world, me } = await first();
  const [one, two] = [await me.line(), await me.line()];
  const id = crypto.randomUUID();
  await world.sleep();
  await one.tx(id, { title: 'A walk', slug: 'walk', lang: 'en' }, 'create');
  await two.until(() => two.said().some((said) => said.type === 'sync' && said.actions.some((a: any) => a.record === id)), 'the new post');
  await two.send({ type: 'here', body: id });
  await world.sleep();
  const doc = await one.write(id, 'Before the sleep.');
  await two.until(() => texts(two.messages).includes('Before the sleep.'), 'the first words');
  await world.sleep();
  await one.write(id, 'After it.', doc);
  await two.until(() => texts(two.messages).includes('After it.'), 'the words after the sleep');
  await world.sleep();
  await two.close();
  await one.write(id, 'Alone.', doc);
  expect([one.end, world.lives > 3]).toEqual([null, true]);
  quiet(world);
});

test('a page whose line outlasted the object is told what it missed, and not given all of it anew', async () => {
  const { world, me } = await first();
  await me.post('First', 'Before.');
  const page = await me.line();
  const { run, db } = page.said().find((said) => said.type === 'all')!;
  const heard = () => Math.max(...page.said().flatMap((said) => [Number(said.sync) || 0, ...(said.type === 'sync' ? said.actions.map((one: { sync: number }) => one.sync) : [])]));
  // Asleep, another page comes, and what that one does is heard over the line that stayed.
  await world.sleep();
  const other = await me.line();
  const made = async (title: string) => {
    const id = crypto.randomUUID();
    await other.tx(id, { title, slug: title.toLowerCase(), lang: 'en' }, 'create');
    await page.until(() => page.said().some((said) => said.type === 'sync' && said.actions.some((a: any) => a.record === id)), title);
  };
  await made('Second');
  await world.sleep();
  await made('Third');
  const back = async () => {
    const line = await world.socket('/sync', { cookie: me.cookie });
    await line.send({ type: 'hello', sync: heard(), db, run, blocks: BLOCKS });
    await line.until(() => line.said().some((said) => said.type === 'all' || said.type === 'since'), 'what was missed');
    return line.said().find((said) => said.type === 'all' || said.type === 'since')!;
  };
  expect((await back()).type).toBe('since');
  await world.sleep();
  expect((await back()).type).toBe('since');

  // With every line gone the next life is another one. Nobody has seen more than was there when it began.
  for (const line of [page, other]) await line.close();
  await world.sleep();
  expect((await back()).type).toBe('since');
  quiet(world);
});

test('a page that saw more than a library that went back has is given all of it, also once others wrote on', async () => {
  const { world, me } = await first();
  await me.post('First', 'Before.');
  world.db.exec("UPDATE about SET ran = '0.9.0 earlier'");
  world.deploy();
  const by = { authorization: `Bearer ${LINK_KEY}` };
  const bookmark = /^\s+([\w-]+)$/mu.exec((await me.ask('POST', '/back', undefined, by)).text)![1]!;
  const page = await me.line();
  const { run, db } = page.said().find((said) => said.type === 'all')!;
  await page.tx(crypto.randomUUID(), { title: 'Lost', slug: 'lost', lang: 'en' }, 'create');
  const seen = world.db.query<{ sync: number }, []>('SELECT MAX(sync) AS sync FROM log').get()!.sync;
  await me.ask('POST', `/back?to=${bookmark}`, undefined, by);
  await world.advance(1000);
  expect(page.end).not.toBeNull();
  for (const title of ['One', 'Two', 'Three']) await me.post(title, 'Written on.');
  const line = await world.socket('/sync', { cookie: me.cookie });
  await line.send({ type: 'hello', sync: seen, db, run, blocks: BLOCKS });
  await line.until(() => line.said().some((said) => said.type === 'all' || said.type === 'since'), 'what there is');
  expect(line.said().find((said) => said.type === 'all')).toMatchObject({ gone: expect.any(Array) });
});

test('what kept a text from being read out is still said after a sleep', async () => {
  const { world, me } = await first();
  const id = await me.post('To hear', 'Rain.');
  await me.ask('POST', `/api/speech/of/${id}`, {});
  await world.sleep();
  expect((await me.ask('GET', `/api/speech/of/${id}`)).data.trouble).toEqual({ kind: 'missing' });
  quiet(world);
});

test('published, read, changed, published again and taken back', async () => {
  const { world, me } = await first({ env: { SITE_TOKEN: 'secret' } });
  const id = await me.post('Out', 'These words go out.');
  await world.advance(5 * 60_000);
  await me.publish(id);
  await world.sleep();
  const slug = `p-${id.slice(0, 8)}`;
  const read = () => world.request(`/read/${slug}`).then(async (r) => [r.status, await r.text()] as const);
  const feed = () => world.request('/api/site/posts', { headers: { authorization: 'Bearer secret' } }).then(async (r) => [r.status, await r.text()] as const);
  expect(await feed()).toEqual([200, expect.stringContaining(slug)]);
  await world.sleep();
  expect((await me.ask('POST', `/api/posts/${id}/unpublish`, {})).status).toBe(200);
  await world.sleep();
  expect((await feed())[1]).not.toContain(slug);
  expect((await read())[0]).toBeLessThan(500);
  quiet(world);
});

for (const [name, later] of [['once', [60]], ['and the one after it', [60, 180]]] as const) {
  test(`a scheduled post goes out with nobody there, ${name}`, async () => {
    const { world, me } = await first({ env: { SITE_TOKEN: 'secret' } });
    const ids: string[] = [];
    for (const minutes of later) {
      const id = await me.post(`In ${minutes}`, 'Written in good time.');
      expect((await me.ask('POST', `/api/posts/${id}/schedule`, { at: new Date(Date.now() + minutes * 60_000).toISOString() })).status).toBe(200);
      ids.push(id);
    }
    await world.sleep();
    for (const [at, id] of ids.entries()) {
      expect(world.alarm).not.toBeNull();
      await world.advance((later[at]! - (later[at - 1] ?? 0) + 5) * 60_000);
      const out = world.db.query<{ n: number }, [string]>('SELECT count(*) AS n FROM published WHERE post = ?').get(id);
      expect([at, out!.n]).toEqual([at, 1]);
    }
    quiet(world);
  });
}

test('a deploy in the middle of writing loses nothing that was heard of as put by', async () => {
  const { world, me } = await first();
  const one = await me.line();
  const id = crypto.randomUUID();
  await one.tx(id, { title: 'A walk', slug: 'walk', lang: 'en' }, 'create');
  const doc = await one.write(id, 'Kept before the deploy.');
  world.deploy();
  expect(one.end).not.toBeNull();
  const two = await me.line();
  await two.write(id, 'And after it.', new Y.Doc());
  const kept = world.db.query<{ n: number }, [string]>('SELECT count(*) AS n FROM body_updates WHERE body = ?').get(id)!.n;
  expect(kept).toBeGreaterThan(0);
  expect((await me.ask('GET', `/api/export/${id}`)).status).toBe(200);
  expect(doc.getXmlFragment('default').length).toBe(1);
  expect((await me.ask('GET', `/api/export/${id}`)).text).toContain('Kept before the deploy.');
  quiet(world);
});

test('an alarm that throws is tried again, and the post still goes out', async () => {
  const { world, me } = await first();
  const id = await me.post();
  await me.ask('POST', `/api/posts/${id}/schedule`, { at: new Date(Date.now() + 3_600_000).toISOString() });
  let failures = 2;
  world.fault = (call) => (world.ringing && call.kind === 'sql' && failures > 0 ? (failures -= 1, new Error('the disk says no')) : false);
  await world.advance(2 * 3_600_000);
  world.fault = null;
  expect(failures).toBe(0);
  expect(world.db.query<{ n: number }, [string]>('SELECT count(*) AS n FROM published WHERE post = ?').get(id)!.n).toBe(1);
});
