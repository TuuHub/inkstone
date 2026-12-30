// Cloudflare gives so much a day for nothing, and shuts the door for the rest of the day on whoever takes more. What
// each thing takes is measured in its own runtime by edge-cost.ts. Here is what must hold for that to be so little.

import { afterEach, expect, setSystemTime, test } from 'bun:test';
import * as Y from 'yjs';

import { Ink, type Drop } from '#core/server/ink.ts';
import { openDatabase } from '#core/server/machine.ts';
import { packedIn } from '#core/server/packed.ts';
import { BODY, PING, PONG, readBody, writeBody } from '#core/shared/protocol.ts';
import { first, person, quiet, shut } from './edge-person.ts';
import type { Client, Edge } from './edge.ts';

afterEach(() => { shut(); setSystemTime(); });

const acks = (line: Client) => line.messages.filter((m): m is Uint8Array => typeof m !== 'string').map(readBody).filter(({ kind }) => kind === BODY.ack);
const count = (world: Edge, table: string) => world.db.query<{ n: number }, []>(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n;
const changes = (world: Edge) => world.db.query<{ n: number }, []>('SELECT total_changes() AS n').get()!.n;

/** Letters of one writer, each of them as it is sent. */
function hand(doc = new Y.Doc()) {
  const text = () => {
    const all = doc.getXmlFragment('default');
    if (!all.length) { const paragraph = new Y.XmlElement('paragraph'); paragraph.insert(0, [new Y.XmlText('')]); all.push([paragraph]); }
    return (all.get(0) as Y.XmlElement).get(0) as Y.XmlText;
  };
  return {
    doc,
    says: () => (doc.getXmlFragment('default').length ? text().toString() : ''),
    adds(words: string) { const before = Y.encodeStateVector(doc); text().insert(text().length, words); return Y.encodeStateAsUpdate(doc, before); },
  };
}

// --- What wakes it, and what does not -----------------------------------------------------------------

test('a page that is looked at says so without waking anybody, and is known to be looked at', async () => {
  const { world, me } = await first();
  const line = await me.line();
  await line.send({ type: 'awake', is: true, zone: 'UTC', tongue: 'en' });
  await world.sleep();
  const { lives } = world;
  // For half an hour, where otherwise nobody would be thought to look after 75 seconds.
  for (let n = 0; n < 60; n += 1) { await world.advance(30_000); await line.send(PING); }
  expect(world.lives).toBe(lives);
  expect(line.messages.filter((message) => message === PONG)).toHaveLength(60);
  const { app } = (world.make().it as unknown as { app: { lines: Iterable<{ awake: number }> } });
  expect([...app.lines].map(({ awake }) => awake > Date.now())).toEqual([true]);
  await world.advance(80_000);
  const later = (world.make().it as unknown as { app: { lines: Iterable<{ awake: number }> } }).app;
  expect([...later.lines].map(({ awake }) => awake > Date.now())).toEqual([false]);
  quiet(world);
});

test('one that nobody uses sleeps, with a page open and an agent that asked once', async () => {
  const { world, me } = await first();
  await me.line();
  const { key } = (await me.ask('POST', '/api/agents', { name: 'Waits', may: 'write' })).data as { key: string };
  await me.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'events/poll', params: { name: 'comment.created' } }, { authorization: `Bearer ${key}` });
  await world.sleep();
  await world.advance(10 * 60_000);
  const { lives } = world;
  await world.advance(12 * 60 * 60_000);
  expect([world.alarm, world.lives]).toEqual([null, lives]);
  quiet(world);
});

test('an agent that waits for news asks seldom while nobody is there, and often once somebody is', async () => {
  const { world, me } = await first();
  const { key } = (await me.ask('POST', '/api/agents', { name: 'Waits', may: 'write' })).data as { key: string };
  const asks = async () => (await me.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'events/poll', params: { name: 'comment.created' } }, { authorization: `Bearer ${key}` })).data.result.nextPollMs as number;
  expect(await asks()).toBe(60_000);
  const line = await me.line();
  await line.send({ type: 'awake', is: true, zone: 'UTC', tongue: 'en' });
  await world.sleep();
  expect(await asks()).toBe(5000);
  // Between two of the seldom ones nobody takes it for gone.
  await world.advance(100_000);
  const states = line.said().filter(({ type }) => type === 'agents').at(-1).agents as { listens: boolean }[];
  expect(states.some(({ listens }) => listens)).toBe(true);
  quiet(world);
});

const pollBy = async (world: Awaited<ReturnType<typeof first>>['world'], key: string, params: object) => await (await world.request('/mcp', { method: 'POST', headers: { origin: world.origin, authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'events/poll', params }) })).json() as { result: { events: unknown[]; truncated: boolean } };
/** An agent that asks for news as the answers tell it to, and somebody who has a page open. */
async function asking() {
  const { world, me } = await first();
  const { agent: { id: agent }, key } = (await me.ask('POST', '/api/agents', { name: 'Waits', may: 'write' })).data as { agent: { id: string }; key: string };
  const post = await me.post('Asked about', 'Some words.');
  const line = await me.line();
  const awake = () => line.send({ type: 'awake', is: true, zone: 'UTC', tongue: 'en' });
  await awake();
  const poll = async (cursor: string | null = null, wanted: object = {}, signal?: AbortSignal) => {
    const response = await world.request('/mcp', { method: 'POST', signal, headers: { origin: world.origin, authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'events/poll', params: { name: 'comment.created', cursor, arguments: wanted } }) });
    return await new Response(response.body).json() as { result: { events: { data: { text: string } }[]; cursor: string; nextPollMs: number }; error?: { code: number } };
  };
  const say = (text: string) => line.tx(crypto.randomUUID(), { post, body: post, text, asks: 'Waits', parent: null }, 'create', 'remark');
  /** Null while it stays open. */
  const soon = <Of>(coming: Promise<Of>) => Promise.race([coming, Bun.sleep(50).then(() => null)]);
  return { world, me, agent, key, post, line, awake, poll, say, soon };
}

test('while somebody is there an agent that goes on asking is kept waiting, and told the moment there is something', async () => {
  const { world, poll, say, soon } = await asking();
  const { result: { cursor } } = await poll();
  const coming = poll(cursor);
  expect(await soon(coming)).toBeNull();
  await say('What of this?');
  const { result } = await coming;
  expect(result.events.map(({ data }) => data.text)).toEqual(['What of this?']);
  // And it is not told twice.
  const next = poll(result.cursor);
  expect(await soon(next)).toBeNull();
  await world.advance(25_000);
  expect((await next).result).toMatchObject({ events: [], nextPollMs: 0 });
  quiet(world);
});

test('five minutes of waiting are a dozen questions', async () => {
  const { world, poll, awake } = await asking();
  let { result: { cursor, nextPollMs } } = await poll();
  let asked = 1;
  for (const end = Date.now() + 5 * 60_000; Date.now() < end; asked += 1) {
    await world.advance(nextPollMs);
    await awake();
    const coming = poll(cursor);
    await Bun.sleep(5);
    await world.advance(25_000);
    ({ result: { cursor, nextPollMs } } = await coming);
  }
  expect(asked).toBeLessThanOrEqual(13);
  quiet(world);
});

test('an agent is not kept waiting that asks for several things in turn, or looks in now and then', async () => {
  const { world, poll, soon, awake } = await asking();
  const { result: { cursor } } = await poll();
  for (const wanted of [{ all: true }, {}, { all: true }]) expect(await soon(poll(cursor, wanted))).not.toBeNull();
  await world.advance(10 * 60_000);
  await awake();
  expect(await soon(poll(cursor, { all: true }))).not.toBeNull();
  quiet(world);
});

test('nothing is kept waiting with others behind it', async () => {
  const { world, me, poll, soon } = await asking();
  const { result: { cursor } } = await poll();
  const one = { jsonrpc: '2.0', method: 'events/poll', params: { name: 'comment.created', cursor } };
  const { key } = (await me.ask('POST', '/api/agents', { name: 'Many', may: 'write' })).data as { key: string };
  const batch = await soon(me.ask('POST', '/mcp', [{ ...one, id: 1 }, { ...one, id: 2 }, { ...one, id: 3 }], { authorization: `Bearer ${key}` }));
  expect(batch?.data).toHaveLength(3);
  quiet(world);
});

test('one that is kept waiting is not told what is older than it wants', async () => {
  const { world, key, line, post, poll, soon } = await asking();
  const { result: { cursor } } = await poll();
  const coming = pollBy(world, key, { name: 'comment.created', cursor, arguments: {}, maxAgeMs: 1000 });
  expect(await soon(coming)).toBeNull();
  // Said a minute ago, where there was no line.
  await line.send({ type: 'tx', tx: { id: crypto.randomUUID(), model: 'remark', record: crypto.randomUUID(), op: 'create', set: { post, body: post, text: 'Long ago', asks: 'Waits', parent: null }, at: new Date(Date.now() - 60_000).toISOString() } });
  expect(await soon(coming)).toBeNull();
  await world.advance(25_000);
  expect((await coming).result).toMatchObject({ events: [], truncated: true });
  quiet(world);
});

test('one that is sent away while it waits is told so, and one that hangs up misses nothing', async () => {
  const { world, me, agent, poll, say, soon } = await asking();
  const { result: { cursor } } = await poll();
  const gone = new AbortController();
  const left = poll(cursor, {}, gone.signal).catch(() => null);
  expect(await soon(left.then(() => 'answered'))).toBeNull();
  gone.abort();
  await left;
  await say('Still there?');
  const { result } = await poll(cursor);
  expect(result.events.map(({ data }) => data.text)).toEqual(['Still there?']);
  const coming = poll(result.cursor);
  expect(await soon(coming)).toBeNull();
  expect((await me.ask('DELETE', `/api/agents/${agent}`)).status).toBeLessThan(300);
  expect((await coming).error?.code).toBe(-32024);
  quiet(world);
});

test('whoever comes while an agent listens hears when it does not any more', async () => {
  const { world, me } = await first();
  const { key } = (await me.ask('POST', '/api/agents', { name: 'Waits', may: 'write' })).data as { key: string };
  await me.ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'events/poll', params: { name: 'comment.created' } }, { authorization: `Bearer ${key}` });
  await world.sleep();
  const line = await me.line();
  const listens = () => (line.said().filter(({ type }) => type === 'agents').at(-1).agents as { listens: boolean }[]).some((agent) => agent.listens);
  expect(listens()).toBe(true);
  await world.advance(10 * 60_000);
  expect(listens()).toBe(false);
});

test('waking up reads no more of a large library than of a small one', async () => {
  const { world, me } = await first();
  const line = await me.line();
  for (let n = 0; n < 60; n += 1) await line.tx(crypto.randomUUID(), { title: `Post ${n}`, slug: `post-${n}` }, 'create');
  await world.sleep();
  // Once for what is new since.
  await me.ask('GET', '/health');
  await world.sleep();
  const asked: string[] = [];
  world.fault = ({ kind, key }) => { if (kind === 'sql') asked.push(key); return false; };
  const before = changes(world);
  await me.ask('GET', '/health');
  const whole = asked.filter((text) => /\bFROM (?:records|bodies|published|addresses|people|words|files)\b/iu.test(text) && !/\bWHERE\b/iu.test(text));
  expect(whole).toEqual([]);
  expect(changes(world) - before).toBe(0);
});

// --- What is typed ----------------------------------------------------------------------------------------

test('what is typed without a rest goes to the disk together, and at once when its writer rests', async () => {
  const { world, me } = await first();
  const id = await me.post('Typed', 'First.');
  const line = await me.line();
  const mine = hand();
  const before = count(world, 'body_updates');
  for (let n = 1; n <= 20; n += 1) await line.send(writeBody({ kind: BODY.update, body: id, number: n, data: mine.adds('a') }));
  expect([count(world, 'body_updates') - before, acks(line).length]).toEqual([0, 0]);
  await line.send({ type: 'now' });
  expect(count(world, 'body_updates') - before).toBe(1);
  expect(acks(line).map(({ number }) => number)).toEqual(Array.from({ length: 20 }, (_, n) => n + 1));
  // Without a word it is there after some seconds all the same.
  await line.send(writeBody({ kind: BODY.update, body: id, number: 21, data: mine.adds('b') }));
  await world.advance(5000);
  expect(acks(line).at(-1)!.number).toBe(21);
  quiet(world);
});

test('whoever asks for anything gets what was just typed', async () => {
  const { me } = await first();
  const id = await me.post('Typed', 'First.');
  const agent = await me.agent();
  const line = await me.line();
  await line.send(writeBody({ kind: BODY.update, body: id, number: 1, data: hand().adds('Second.') }));
  expect(JSON.stringify((await agent('read_post', { post: id })).data)).toContain('Second.');
});

test('somebody beside them sees each letter before it is on the disk', async () => {
  const { world, me } = await first();
  const id = await me.post('Typed', 'First.');
  const [line, other] = [await me.line(), await me.line()];
  for (const one of [line, other]) await one.send(writeBody({ kind: BODY.ask, body: id, data: Y.encodeStateVector(new Y.Doc()) }));
  for (const one of [line, other]) await one.send({ type: 'here', body: id });
  const before = count(world, 'body_updates');
  other.messages.length = 0;
  const [mine, theirs] = [hand(), new Y.Doc()];
  for (let n = 1; n <= 5; n += 1) await line.send(writeBody({ kind: BODY.update, body: id, number: n, data: mine.adds('a') }));
  expect(count(world, 'body_updates') - before).toBe(0);
  for (const message of other.messages) if (typeof message !== 'string') Y.applyUpdate(theirs, readBody(message).data);
  expect(theirs.getXmlFragment('default').toString()).toContain('aaaaa');
});

test('what was not on the disk yet when it stopped was never said to be, and comes again', async () => {
  const { world, me } = await first();
  const id = await me.post('Typed', 'First.');
  const line = await me.line();
  const mine = hand();
  const sent = [mine.adds('one '), mine.adds('two')];
  for (const [n, data] of sent.entries()) await line.send(writeBody({ kind: BODY.update, body: id, number: n + 1, data }));
  world.deploy();
  expect(acks(line)).toEqual([]);
  const again = await me.line();
  await again.send(writeBody({ kind: BODY.update, body: id, number: 1, data: Y.mergeUpdates(sent) }));
  await again.send({ type: 'now' });
  expect(acks(again)).toHaveLength(1);
  expect((await me.ask('GET', `/api/export/${id}`)).text).toContain('one two');
});

test('a line that goes takes nothing along', async () => {
  const { world, me } = await first();
  const id = await me.post('Typed', 'First.');
  const line = await me.line();
  const before = count(world, 'body_updates');
  await line.send(writeBody({ kind: BODY.update, body: id, number: 1, data: hand().adds('Last words.') }));
  await line.close();
  expect(count(world, 'body_updates') - before).toBe(1);
});

test('two who write at once each keep their own in one piece, and it all fits together in the order it is put by', () => {
  for (let round = 0; round < 40; round += 1) {
    const put: Drop<string>[] = [];
    const ink = new Ink<string>(60_000, (_, drops) => put.push(...drops));
    const hands = ['ann', 'bo'].map((name) => ({ name, ...hand() }));
    const whole = new Y.Doc();
    const base = hands[0]!.adds('.');
    for (const { doc } of hands) Y.applyUpdate(doc, base);
    Y.applyUpdate(whole, base);
    let random = round + 1;
    const next = () => (random = (random * 48_271) % 2_147_483_647) / 2_147_483_647;
    const told: Uint8Array[] = [];
    let number = 0;
    for (let n = 0; n < 30; n += 1) {
      const one = hands[Math.floor(next() * 2)]!;
      // Now and then they hear what the other wrote, and write on after that.
      if (next() < 0.2) for (const data of told) Y.applyUpdate(one.doc, data);
      const data = one.adds(String.fromCharCode(97 + n % 26));
      told.push(data);
      expect(ink.holds('post', one.name, one.name, number += 1, data)).toBe(true);
    }
    ink.settle();
    expect(put.flatMap(({ numbers }) => numbers).sort((a, b) => a - b)).toEqual(Array.from({ length: 30 }, (_, n) => n + 1));
    // Nothing leans on what is put by only after it.
    for (const { parts } of put) { Y.applyUpdate(whole, Y.mergeUpdates(parts)); expect((whole.store as unknown as { pendingStructs: unknown }).pendingStructs).toBeNull(); }
    const all = new Y.Doc();
    for (const data of [base, ...told]) Y.applyUpdate(all, data);
    expect(whole.getXmlFragment('default').toString()).toBe(all.getXmlFragment('default').toString());
  }
});

test('more than has room in one row goes to the disk in several', () => {
  const put: Drop<string>[] = [];
  const ink = new Ink<string>(60_000, (_, drops) => put.push(...drops));
  const one = hand();
  for (let number = 1; number <= 5; number += 1) ink.holds('post', 'ann', 'ann', number, one.adds('a'.repeat(400_000)));
  ink.settle();
  expect(put.map(({ numbers }) => numbers)).toEqual([[1, 2], [3, 4], [5]]);
});

test('what was written after something that could not be put by is not said to be there', async () => {
  const { world, me } = await first();
  const id = await me.post('Typed', 'First.');
  const [ann, bo] = [await me.line(), await me.line()];
  const mine = hand();
  const sent = mine.adds('one');
  const other = hand(new Y.Doc());
  Y.applyUpdate(other.doc, sent);
  await ann.send(writeBody({ kind: BODY.update, body: id, number: 1, data: sent }));
  await bo.send(writeBody({ kind: BODY.update, body: id, number: 1, data: other.adds(' two') }));
  let tried = 0;
  world.fault = ({ kind, key }) => (kind === 'sql' && key.includes('INSERT INTO body_updates') && !tried++ ? new Error('disk I/O error') : false);
  await ann.send({ type: 'now' });
  world.fault = null;
  expect([ann, bo].map((line) => [acks(line).length, line.said().filter(({ type }) => type === 'stuck').length])).toEqual([[0, 1], [0, 1]]);
});

// --- What is put by whole -----------------------------------------------------------------------------------

test('what was put by comes back as it was, however long, and goes with what it was made of', () => {
  const db = openDatabase(':memory:');
  Object.assign(db, { counted: true });
  const packed = packedIn(db);
  const long = '砚😀'.repeat(1_500_000);
  packed.put('records', 7, { long });
  expect(packed.get('records')).toEqual({ upTo: 7, it: { long } });
  expect(db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM packed WHERE what = 'records'").get()!.n).toBeGreaterThan(1);
  // A few changes are not worth all of it anew.
  packed.put('records', 9, {}, 5);
  expect(packed.get('records')!.upTo).toBe(7);
  packed.put('records', 9, {}, 5000);
  expect(packed.get('records')).toEqual({ upTo: 9, it: {} });
  db.close();
});

test('half of it is never there, and what cannot be put by is not tried again each time', () => {
  const db = openDatabase(':memory:');
  Object.assign(db, { counted: true });
  packedIn(db).put('records', 1, { was: 1 });
  db.exec("CREATE TRIGGER full BEFORE INSERT ON packed WHEN new.n = 1 BEGIN SELECT RAISE(ABORT, 'full'); END");
  const long = { long: 'a'.repeat(3_000_000) };
  expect(packedIn(db).put('records', 2, long)).toBe(false);
  expect(packedIn(db).get('records')).toEqual({ upTo: 1, it: { was: 1 } });
  db.exec('DROP TRIGGER full');
  expect(packedIn(db).put('records', 2, long)).toBe(false);
  setSystemTime(Date.now() + 11 * 60_000);
  expect([packedIn(db).put('records', 2, long), packedIn(db).get('records')!.upTo]).toEqual([true, 2]);
  db.close();
});

test('when to look for reminders is put by as soon as it can be, also just after it could not', () => {
  const db = openDatabase(':memory:');
  Object.assign(db, { counted: true });
  packedIn(db).put('reminders', 0, null);
  db.exec("CREATE TRIGGER full BEFORE INSERT ON packed BEGIN SELECT RAISE(ABORT, 'full'); END");
  expect(packedIn(db).put('reminders', 5, null)).toBe(false);
  db.exec('DROP TRIGGER full');
  expect([packedIn(db).put('reminders', 5, null), packedIn(db).get('reminders')!.upTo]).toEqual([true, 5]);
  db.close();
});

test('nothing is put by where nothing is counted', () => {
  const db = openDatabase(':memory:');
  packedIn(db).put('records', 1, {});
  expect([packedIn(db).get('records'), db.query('SELECT * FROM packed').all()]).toEqual([null, []]);
  db.close();
});

test('after each sleep all is as it lies in its tables, whatever was done before it', async () => {
  const { world, me } = await first();
  let line = await me.line();
  const posts: string[] = [];
  let random = 11;
  const next = (n: number) => (random = (random * 48_271) % 2_147_483_647) % n;
  const members: string[] = [];
  for (let step = 0; step < 90; step += 1) {
    const what = next(11);
    if (what < 2 || !posts.length) { const id = crypto.randomUUID(); await line.tx(id, { title: `Post ${step}`, slug: `post-${step}`, lang: 'en' }, 'create'); await line.write(id, `Words of ${step}.`); posts.push(id); }
    else if (what === 2) await line.tx(posts[next(posts.length)]!, { title: `Renamed ${step}` });
    else if (what === 3) await line.write(posts[next(posts.length)]!, `More ${step}.`);
    else if (what === 4) await me.ask('POST', `/api/posts/${posts[next(posts.length)]!}/publish`, {});
    else if (what === 5) await me.ask('POST', `/api/posts/${posts[next(posts.length)]!}/unpublish`, {});
    else if (what === 6) { const [id] = posts.splice(next(posts.length), 1); await me.ask('POST', `/api/posts/${id!}/unpublish`, {}); await line.tx(id!, {}, 'delete'); if (next(2)) await me.ask('DELETE', `/api/trash/${id}`); }
    else if (what === 7) await me.ask('GET', `/api/posts/${posts[next(posts.length)]!}/links`);
    else if (what === 8 || !members.length) { const made = await me.ask('POST', '/api/people', { name: `Member ${step}`, email: `m${step}@example.com`, may: 'write' }); expect(made.status).toBe(201); members.push(made.data.person.id); }
    else if (what === 9) expect((await me.ask('PATCH', `/api/people/${members[next(members.length)]!}`, { may: (['read', 'suggest', 'write'] as const)[next(3)], spaces: null })).status).toBeLessThan(300);
    else expect((await me.ask('DELETE', `/api/people/${members.splice(next(members.length), 1)[0]!}`)).status).toBeLessThan(300);
    if (next(3)) continue;
    if (next(2)) { world.deploy(); line = await me.line(); } else await world.sleep();
    const { app } = world.make().it as unknown as { app: { people: { member(id: string): { may: string } | null }; store: { trash(): { id: string }[]; heads: { all: Map<string, number> }; list(model: string): { id: string }[] }; releases: { out: { listed(): unknown[] } } } };
    const revs = world.db.query<{ body: string; rev: number }, []>('SELECT body, MAX(rev) AS rev FROM (SELECT body, rev FROM bodies UNION ALL SELECT body, rev FROM body_updates) GROUP BY body').all();
    expect(Object.fromEntries(app.store.heads.all)).toEqual(Object.fromEntries(revs.map(({ body, rev }) => [body, rev])));
    const held = world.db.query<{ id: string }, []>("SELECT id FROM records WHERE model = 'post'").all();
    expect(app.store.list('post').map(({ id }) => id).sort()).toEqual(held.map(({ id }) => id).sort());
    expect(app.store.trash().map(({ id }) => id)).toEqual(world.db.query<{ id: string }, []>("SELECT id FROM trash WHERE model = 'post' AND id = top ORDER BY at DESC, rowid DESC").all().map(({ id }) => id));
    const people = world.db.query<{ id: string; may: string; left_at: string | null }, []>("SELECT id, may, left_at FROM people WHERE id <> 'owner'").all();
    expect(people.map(({ id }) => app.people.member(id)?.may ?? null)).toEqual(people.map(({ may, left_at }) => (left_at === null ? may : null)));
  }
  quiet(world);
});

// --- What stands in front -------------------------------------------------------------------------------------

test('whoever looks for a way into something else wakes nobody, and what is ours is not taken for that', async () => {
  const { world, me } = await first();
  await world.sleep();
  const { lives, workers: before } = world;
  for (const path of ['/wp-login.php', '/wp-admin/setup-config.php', '/.env', '/.git/config', '/xmlrpc.php', '/cgi-bin/luci', '/index.jsp', '/backup.sql', '/config.yml']) {
    expect([path, (await me.ask('GET', path)).status]).toEqual([path, 404]);
  }
  expect(world.lives).toBe(lives);
  // Most of them come so often that not even the Worker is asked.
  expect(world.workers - before).toBeLessThanOrEqual(1);
  for (const path of ['/', '/read', '/llms.txt', '/read/feed.xml', '/read/sitemap.xml', '/app.webmanifest', '/.well-known/oauth-authorization-server', '/docs/install', '/health']) {
    expect([path, (await me.ask('GET', path)).status]).toEqual([path, 200]);
  }
});

test('a file that is looked at takes one look', async () => {
  const { world, me } = await first();
  const { url } = (await me.ask('POST', '/api/media', new Uint8Array(1000).fill(3), { 'content-type': 'video/mp4' })).data as { url: string };
  world.bucket.asked = [];
  expect((await me.ask('GET', new URL(url).pathname)).bytes).toHaveLength(1000);
  expect(world.bucket.asked).toEqual(['get']);
});

for (const asleep of [true, false]) test(`once the day is used up it says so, and until when${asleep ? '' : ', also while it is up'}`, async () => {
  const { world, me } = await first();
  if (asleep) await world.sleep();
  const why = 'Exceeded allowed rows read in Durable Objects free tier.';
  world.fault = ({ kind }) => (kind === 'sql' ? new Error(why) : false);
  const asked = Date.now();
  const answer = await me.ask('GET', '/api/me');
  expect([answer.status, answer.text]).toEqual([503, expect.stringContaining('00:00 UTC')]);
  // In whole seconds, and never before.
  const midnight = (at: number) => 86_400 - (at / 1000) % 86_400;
  const left = Number(answer.headers.get('retry-after'));
  expect(left).toBeGreaterThanOrEqual(midnight(Date.now()));
  expect(left).toBeLessThanOrEqual(midnight(asked) + 1);
  // Anything else that is wrong is not hidden behind that.
  await world.sleep().catch(() => undefined);
  world.fault = ({ kind }) => (kind === 'sql' ? new Error('disk I/O error') : false);
  expect((await me.ask('GET', '/api/me')).status).toBe(500);
});

test('no more files are taken in than cost nothing, unless whoever runs it wants that', async () => {
  const { world, me } = await first({ env: { MEDIA_GB: '0.00001' } });
  const send = (size: number, seed: number) => me.ask('POST', '/api/media', new Uint8Array(size).fill(seed), { 'content-type': 'video/mp4' });
  expect((await send(6000, 1)).status).toBe(201);
  const more = await send(6000, 2);
  expect([more.status, more.data.error]).toEqual([413, 'full']);
  expect(world.bucket.objects.size).toBe(1);
  expect((await me.ask('GET', '/api/storage')).data).toMatchObject({ bytes: 6000, most: 10_000 });
  // What is there already takes no more of it.
  expect((await send(6000, 1)).status).toBe(201);
  // Two that come at once do not both take what is left.
  const both = await Promise.all([send(3000, 3), send(3000, 4)]);
  expect(both.map(({ status }) => status).sort()).toEqual([201, 413]);
  world.deploy({ ...world.env, MEDIA_GB: 'off' });
  expect((await send(6000, 2)).status).toBe(201);
  expect((await me.ask('GET', '/api/storage')).data.most).toBeUndefined();
  world.deploy({ ...world.env, MEDIA_GB: 'lots' });
  expect((await me.ask('GET', '/api/me')).text).toContain('MEDIA_GB');
  world.deploy({ LINK_KEY: 'rain on the roof' });
  expect((await person(world).ask('GET', '/health')).status).toBe(200);
});

test('what the Worker has more to say of than the bucket is still taken from it', async () => {
  const { world } = await first({ env: { MEDIA_URL: 'https://media.example.com/?' } });
  const { app } = world.make().it as unknown as { app: { files: { outside(of: string): string } } };
  const outside = (ending: string) => {
    const name = `${'a'.repeat(32)}.${ending}`;
    world.db.query("INSERT OR IGNORE INTO files (name, size, place) VALUES (?, 1, 'here')").run(name);
    return app.files.outside(`${world.origin}/media/${name}`) === `https://media.example.com/${name}`;
  };
  expect(['png', 'webp', 'jpg', 'mp4', 'mp3'].map(outside)).toEqual([true, true, true, true, true]);
  expect(['svg', 'pdf', 'mov', 'html'].map(outside)).toEqual([false, false, false, false]);
});

test('where the bucket has an address of its own, readers take pictures from there and the Worker is not asked', async () => {
  const { world, me } = await first();
  const { url } = (await me.ask('POST', '/api/media', new Uint8Array(1000).fill(3), { 'content-type': 'image/png' })).data as { url: string };
  const agent = await me.agent();
  const made = await agent('create_post', { title: 'With a picture', slug: 'with-a-picture', markdown: `Look.\n\n![A lake](${url})` });
  expect(made.error).toBeNull();
  const post = made.data.id as string;
  await me.publish(post);
  const read = async () => (await person(world).ask('GET', '/read/with-a-picture')).text;
  const name = url.split('/').at(-1)!;
  expect(await read()).toContain(`/media/${name}`);
  world.deploy({ ...world.env, MEDIA_URL: 'https://media.example.com/' });
  const there = await read();
  expect(there).toContain(`https://media.example.com/${name}`);
  expect(there).not.toContain(`/media/${name}`);
  // It is the address of the very file.
  expect([...world.bucket.objects.keys()]).toEqual([name]);
  // And what was given out before goes on working.
  expect((await me.ask('GET', url)).status).toBe(200);
  quiet(world);
});
