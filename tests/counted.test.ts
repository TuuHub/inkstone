// What a page does where every message to the server counts, as at Cloudflare: it says less, and nobody has to wait for it.

import { afterEach, expect, spyOn, test } from 'bun:test';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';

import { Events } from '#core/server/events.ts';
import { packedIn } from '#core/server/packed.ts';
import { Reminders } from '#core/server/reminders.ts';
import { BODY, writeBody } from '#core/shared/protocol.ts';

import { Browser, line, Place, settled, until, words, write } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
const browser = (...given: ConstructorParameters<typeof Browser>) => { const made = new Browser(...given); browsers.push(made); return made; };
afterEach(() => { for (const { tabs } of browsers.splice(0)) for (const tab of [...tabs]) tab.kill(); for (const at of places.splice(0)) at.stop(); });

async function counted() {
  const at = new Place();
  places.push(at);
  await at.start({ counted: true });
  // No clock runs there, and it is that clock which puts by each second what waits.
  at.up!.app.keepTime = async () => {};
  /** How often something came to be put by. */
  const real = at.store.write.bind(at.store);
  let pieces = 0;
  at.store.write = (...given: unknown[]) => { pieces += 1; return real(...given); };
  return { at, pieces: () => pieces };
}
const types = async (doc: Parameters<typeof write>[0], times: number) => { for (let n = 0; n < times; n += 1) { write(doc, `${n}.`); await Bun.sleep(100); } };

test('alone somebody writes in a few pieces, and it is all there soon after they rest', async () => {
  const { at, pieces } = await counted();
  const tab = await browser(at).open();
  await until(() => tab.sync.status === 'synced');
  const id = tab.sync.createPost({ title: 'One' });
  const text = await tab.text(id);
  write(text, 'first');
  await settled(tab);
  const before = pieces();
  await types(text, 14);
  expect(pieces() - before).toBeLessThanOrEqual(2);
  await until(() => at.text(id) === words(text), 'what was written', 1500);
  await until(() => tab.sync.safety === 'saved', 'the word that it is saved', 1000);
});

for (const who of ['somebody', 'another device of theirs']) test(`with ${who} beside them that has it open, every few letters`, async () => {
  const { at } = await counted();
  const other = who === 'somebody' ? await at.invite({ may: 'write' }) : undefined;
  const [here, there] = [await browser(at).open(), await browser(at, other).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const mine = await here.text(id);
  write(mine, 'first');
  await settled(here, there);
  const theirs = await there.text(id);
  await until(() => here.told.some(({ type }) => type === (other ? 'here' : 'beside')), 'them to know of one another');
  let heard = 0;
  theirs.on('update', () => { heard += 1; });
  await types(mine, 10);
  expect(heard).toBeGreaterThan(3);
  await until(() => words(theirs) === words(mine), 'the letters', 300);
});

test('whoever asks the server for something does not wait for a rest', async () => {
  const { at } = await counted();
  const tab = await browser(at).open();
  await until(() => tab.sync.status === 'synced');
  const id = tab.sync.createPost({ title: 'One' });
  const text = await tab.text(id);
  write(text, 'first');
  await settled(tab);
  write(text, 'last words');
  const began = Date.now();
  await tab.sync.handedOver();
  expect([Date.now() - began < 500, at.text(id)]).toEqual([true, words(text)]);
});

test('what goes out is what is on the screen, also what somebody else is at and is not on the disk yet', async () => {
  const { at } = await counted();
  const [mine, theirs] = [await browser(at).open(), await browser(at).open()];
  await until(() => [mine, theirs].every(({ sync }) => sync.status === 'synced'));
  const id = theirs.sync.createPost({ title: 'One' });
  const text = await theirs.text(id);
  write(text, 'first');
  await settled(mine, theirs);
  const here = await mine.text(id);
  await until(() => theirs.told.some(({ type }) => type === 'beside'), 'them to know of one another');
  await until(() => mine.sync.sight(id).revisions[id], 'the first of it to be put by');
  const { revisions: before } = mine.sync.sight(id);
  write(text, 'last words');
  await until(() => words(here) === words(text), 'the letters', 500);
  // They are not of the revision that this page had. While they cannot be put by, nothing goes out without them.
  expect(mine.sync.status).toBe('synced');
  const { write: puts } = at.store;
  at.store.write = () => { throw new Error('disk I/O error'); };
  await mine.sync.handedOver(300);
  expect(() => mine.sync.sight(id)).toThrow('yet to put by');
  at.store.write = puts;
  // Asked for once more.
  await mine.sync.handedOver();
  const { revisions } = mine.sync.sight(id);
  expect(revisions[id]).toBeGreaterThan(before[id]!);
  expect(words(at.store.docFrom(at.store.bodyAt(id, revisions[id])))).toBe(words(text));
});

test('an agent that went away while it waited is not taken for one that listens, also after a new start', async () => {
  const { at } = await counted();
  const { store, auth, people } = at.up!.app;
  const starts = () => new Events(store, auth, people, at.origin, () => undefined);
  const events = starts();
  const { agent } = auth.addAgent('Waits', 'write');
  const gone = new AbortController();
  const waits = events.wait(agent, 60_000, () => false, gone.signal);
  const listens = () => packedIn(store.db).get<[string, number][]>('listens')?.it.map(([id]) => id);
  expect(listens()).toEqual([agent.id]);
  gone.abort();
  await waits;
  expect(listens()).toEqual([]);
  expect(starts().states().some(({ listens: does }) => does)).toBe(false);
  // Nor is one waited for that was gone before it began.
  const over = events.wait(agent, 60_000, () => false, gone.signal).then(() => 'over');
  expect(await Promise.race([over, Bun.sleep(500).then(() => 'waits')])).toBe('over');
  expect(listens()).toEqual([]);
});

test('when to look for reminders is written down the next time, where it could not be at first', async () => {
  const { at } = await counted();
  const { store, auth, people } = at.up!.app;
  const { db } = store;
  const reminders = new Reminders(db, store, auth, people, at.origin, () => ({}) as never, () => [], () => [], []);
  const kept = () => packedIn(db).get('reminders')?.upTo;
  reminders.next = 5;
  db.exec("CREATE TRIGGER full BEFORE INSERT ON packed BEGIN SELECT RAISE(ABORT, 'full'); END");
  reminders.next = 9;
  expect([reminders.next, kept()]).toEqual([9, 5]);
  db.exec('DROP TRIGGER full');
  reminders.next = 9;
  expect(kept()).toBe(9);
});

test('what came while that could not be written down is looked at after a new start', async () => {
  const { at } = await counted();
  const { store, auth, people } = at.up!.app;
  const { db } = store;
  let asks: { id: string }[] = [];
  const starts = () => { const made = new Reminders(db, store, auth, people, at.origin, () => ({}) as never, () => asks as never, () => [], []); made.resume(); return made; };
  db.exec("INSERT INTO ways (id, person, kind, name, url, secret) VALUES ('w', 'owner', 'hook', '', 'https://hook.example', '')");
  const rests = () => { starts().next = 5; starts().next = null; };
  const post = (id: string, set: object, op = 'update') => { expect(store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op, set, at: new Date().toISOString() } as never, 'owner')).not.toHaveProperty('refused'); };
  post('post-rain', { title: 'Rain', slug: 'rain', lang: 'en' }, 'create');
  rests();
  expect(starts().next).toBeNull();
  // Nothing that anybody is to hear of.
  post('post-rain', { title: 'More rain' });
  expect(starts().next).toBeNull();
  const full = (work: () => void) => { db.exec("CREATE TRIGGER full BEFORE INSERT ON packed BEGIN SELECT RAISE(ABORT, 'full'); END"); work(); db.exec('DROP TRIGGER full'); };
  full(() => post('post-rain', { deferred: '2030-01-01' }));
  expect(starts().next).toBeGreaterThan(Date.now());
  rests();
  expect(starts().next).toBeNull();
  asks = [{ id: 'one' }];
  expect(starts().next).toBeGreaterThan(Date.now());
});

test('whoever may see more is looked at again, and with nowhere to say anything nobody looks', async () => {
  const { at } = await counted();
  const { reminders, people, store: { db } } = at.up!.app;
  const { id } = people.invite('ann@example.com', { may: 'suggest' }) as { id: string };
  reminders.resume();
  expect(reminders.next).toBeNull();
  db.query("INSERT INTO ways (id, person, kind, name, url, secret) VALUES ('w', ?, 'hook', '', 'https://hook.example', '')").run(id);
  const answer = await fetch(`${at.origin}/api/people/${id}`, { method: 'PATCH', headers: { origin: at.origin, cookie: at.cookie }, body: JSON.stringify({ may: 'write' }) });
  expect([answer.status, people.member(id)!.may]).toEqual([200, 'write']);
  expect(reminders.next).toBeGreaterThan(Date.now());
  db.exec('DELETE FROM ways');
  let looked = 0;
  const { store } = at.up!.app;
  const real = store.fewSince.bind(store);
  store.fewSince = (...given: unknown[]) => { looked += 1; return real(...given); };
  reminders.resume();
  expect(looked).toBe(0);
});

test('of two who write at once, what goes out has the letters of both, also where only those of one could be put by', async () => {
  const { at } = await counted();
  const [mine, one, two] = [await browser(at).open(), await browser(at).open(), await browser(at).open()];
  await until(() => [mine, one, two].every(({ sync }) => sync.status === 'synced'));
  const id = one.sync.createPost({ title: 'One' });
  const text = await one.text(id);
  write(text, 'first');
  await settled(mine, one, two);
  const [here, other] = [await mine.text(id), await two.text(id)];
  await until(() => one.told.some(({ type }) => type === 'beside') && two.told.some(({ type }) => type === 'beside'), 'them to know of one another');
  for (const breaks of [false, true]) {
    const { write: puts } = at.store;
    let tried = 0;
    at.store.write = (...given: unknown[]) => { tried += 1; if (breaks && tried === 2) throw new Error('disk I/O error'); return puts(...given); };
    write(text, ` one ${breaks}`);
    write(other, ` two ${breaks}`);
    await until(() => [`one ${breaks}`, `two ${breaks}`].every((said) => words(here).includes(said)), 'the letters', 500);
    await mine.sync.handedOver();
    const { revisions } = mine.sync.sight(id);
    const out = words(at.store.docFrom(at.store.bodyAt(id, revisions[id])));
    expect([`one ${breaks}`, `two ${breaks}`].filter((said) => !out.includes(said))).toEqual([]);
    at.store.write = puts;
  }
});

for (const first of ['nothing', 'its address', 'a letter']) test(`what somebody is at can go out while another goes on typing in it, with ${first} changed just before`, async () => {
  const { at } = await counted();
  const [here, there] = [browser(at), browser(at, await at.invite({ may: 'write' }))];
  here.lag = there.lag = () => 40;
  const [mine, theirs] = [await here.open(), await there.open()];
  await until(() => [mine, theirs].every(({ sync }) => sync.status === 'synced'));
  const id = mine.sync.createPost({ title: 'One' });
  const text = await mine.text(id);
  write(text, 'first');
  await settled(mine, theirs);
  const other = await theirs.text(id);
  await until(() => mine.told.some(({ type }) => type === 'here') && words(other) === words(text), 'them to know of one another');
  let on = true;
  const typing = (async () => { while (on) { write(other, 'b'); await Bun.sleep(120); } })();
  await Bun.sleep(600);
  if (first === 'a letter') write(text, 'a');
  if (first === 'its address') mine.sync.update('post', id, { slug: 'one' }, true);
  const began = Date.now();
  await mine.sync.handedOver(4000);
  const took = Date.now() - began;
  on = false;
  await typing;
  expect(took).toBeLessThan(2000);
});

test('a translation does not come into a text that somebody began meanwhile', async () => {
  const { at } = await counted();
  at.stop();
  let asked = false;
  let go = () => {};
  const waits = new Promise<void>((then) => { go = then; });
  const model = Bun.serve({ port: 0, fetch: async () => { asked = true; await waits; return Response.json({ choices: [{ message: { content: JSON.stringify({ title: 'Eins', text: 'Aus dem Modell' }) } }] }); } });
  try {
    at.env = { ASK_URL: `http://localhost:${model.port}/`, ASK_MODEL: 'm' };
    await at.start({ counted: true });
    at.up!.app.keepTime = async () => {};
    at.store.set('settings', 'settings', { languages: ['en', 'de'] });
    const tab = await browser(at).open();
    await until(() => tab.sync.status === 'synced');
    const id = tab.sync.createPost({ title: 'One', lang: 'en', langs: ['de'] });
    write(await tab.text(id), 'Hello');
    const text = await tab.text(`${id}:de`);
    await settled(tab);
    const answer = fetch(`${at.origin}/api/posts/${id}/translate`, { method: 'POST', headers: { cookie: at.cookie, origin: at.origin }, body: JSON.stringify({ lang: 'de' }) });
    await until(() => asked);
    write(text, 'Meine');
    for (let n = 0; n < 8; n += 1) { write(text, 'x'); await Bun.sleep(100); }
    go();
    write(text, 'y');
    expect((await answer).status).toBe(409);
    await settled(tab);
    expect(at.text(`${id}:de`)).toBe(words(text));
    expect(at.text(`${id}:de`)).not.toContain('Modell');
  } finally { go(); await model.stop(true); }
});

test('who has heard that their last letters are there has those of others before them too, also when they left', async () => {
  const { at } = await counted();
  const mine = browser(at);
  const [here, there] = [await mine.open(), await browser(at, await at.invite({ may: 'write' })).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const text = await here.text(id, false);
  write(text, 'first');
  await settled(here, there);
  here.sync.tellHere({ body: id });
  const other = await there.text(id);
  await until(() => words(other) === words(text));
  await types(other, 6);
  write(text, 'last of mine');
  here.sync.tellHere({ body: null });
  write(other, 'and on they go');
  const inside = here.sync as unknown as { owes(): boolean };
  await until(() => !inside.owes(), 'the word that it is there', 8000);
  here.kill();
  await until(() => at.text(id).includes('and on they go'));
  const again = await mine.open();
  await until(() => again.sync.status === 'synced' && again.sync.lacks === 0);
  expect(await again.sync.glance(id, words)).toBe(at.text(id));
});

test('a change that nobody can put by takes nothing with it of what others wrote', async () => {
  const { at } = await counted();
  const [here, there] = [await browser(at).open(), await browser(at, await at.invite({ may: 'write' })).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const text = await here.text(id);
  write(text, 'first');
  await settled(here, there);
  const inside = there.sync as unknown as { send(frame: Uint8Array): void };
  // Of one item, that stands after one of its own writer's which is yet to come.
  const bad = encoding.createEncoder();
  for (const number of [1, 1, 77, 0]) encoding.writeVarUint(bad, number);
  encoding.writeUint8(bad, 0x84);
  encoding.writeVarUint(bad, 77);
  encoding.writeVarUint(bad, 5);
  encoding.writeVarString(bad, 'x');
  for (const number of [1, text.clientID, 1, 2, 1]) encoding.writeVarUint(bad, number);
  Y.decodeUpdate(encoding.toUint8Array(bad));
  inside.send(writeBody({ kind: BODY.update, body: id, number: 9000, data: encoding.toUint8Array(bad) } as never));
  await Bun.sleep(50);
  await types(text, 8);
  await until(() => here.sync.safety === 'saved', 'the word that it is saved', 8000);
  expect(here.told.filter(({ type }) => type === 'stuck')).toEqual([]);
  expect(at.text(id)).toBe(words(text));
});

for (const counts of [true, false]) test(`what could not be put by is not taken for saved when what was written after it is, ${counts ? 'where it counts' : 'elsewhere'}`, async () => {
  const at = new Place();
  places.push(at);
  await at.start({ counted: counts });
  const tab = await browser(at).open();
  await until(() => tab.sync.status === 'synced');
  const id = tab.sync.createPost({ title: 'One' });
  const text = await tab.text(id);
  write(text, 'first');
  await settled(tab);
  const puts = at.store.write.bind(at.store);
  let failed = false;
  at.store.write = (...given: unknown[]) => { if (!failed) { failed = true; throw new Error('disk I/O error'); } return puts(...given); };
  for (let n = 0; n < 40; n += 1) {
    write(text, `${n}.`);
    await Bun.sleep(80);
    if (tab.sync.safety === 'saved') expect(at.text(id)).toBe(words(text));
  }
  await until(() => tab.sync.safety === 'saved', 'the word that it is saved', 5000);
  expect([failed, at.text(id)]).toEqual([true, words(text)]);
  // It writes for three seconds and more, and then waits for up to five.
}, 12_000);

test('only where every try counts is the server left alone for minutes', async () => {
  const at = new Place();
  places.push(at);
  await at.start();
  const { sync } = await browser(at).open();
  const inside = sync as unknown as { counted: boolean; tries: number; later(): void };
  await until(() => sync.status === 'synced');
  const waits: number[] = [];
  const spy = spyOn(window, 'setTimeout').mockImplementation(((_: unknown, ms: number) => { waits.push(ms); return 0; }) as never);
  try { for (const is of [false, true]) { inside.counted = is; inside.tries = 20; inside.later(); } } finally { spy.mockRestore(); }
  expect(waits[0]).toBeLessThan(40_000);
  expect(waits[1]).toBeGreaterThan(200_000);
});

test('what somebody took out does not go out once more while the server does not know of it', async () => {
  const { at } = await counted();
  const [here, there] = [await browser(at).open(), await browser(at, await at.invite({ may: 'write' })).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const text = await here.text(id);
  write(text, 'stays');
  write(text, 'secret');
  await settled(here, there);
  const other = await there.text(id);
  await until(() => here.told.some(({ type }) => type === 'here') && there.told.some(({ type }) => type === 'here') && words(other) === words(text), 'them to know of one another');
  const inside = there.sync as unknown as { texts: Map<string, { level: boolean }> };
  await until(() => inside.texts.get(id)?.level);
  const puts = at.store.write.bind(at.store);
  let failed = 0;
  at.store.write = (...given: unknown[]) => { if (!failed) { failed += 1; throw new Error('disk I/O error'); } return puts(...given); };
  const before = at.store.revOf(id);
  other.getXmlFragment('default').delete(1, 1);
  await until(() => words(text) === 'stays', 'it to be gone here');
  await here.sync.handedOver(1200);
  expect([failed, at.text(id)]).toEqual([1, 'stays|secret']);
  expect(() => here.sync.sight(id)).toThrow();
  // Nor does it go in the name of one who only looked at it.
  expect(at.store.revOf(id)).toBe(before);
  // A line that breaks does not make the server know of it.
  const said: (() => unknown)[] = [];
  const page = here.sync as unknown as { greet(...given: unknown[]): void; sendPending(): void };
  const { greet } = page;
  page.greet = (...given) => { greet.apply(page, given); said.push(() => here.sync.sight(id)); expect(said.at(-1)!).toThrow(); };
  here.cut();
  await until(() => said.length && here.sync.status === 'synced');
  expect(said[0]!).toThrow();
  // Its writer goes on, and with that it is there.
  write(other, 'more');
  await until(() => at.text(id) === 'stays|more', 'it to be gone there', 8000);
  await here.sync.handedOver(2000);
  expect(words(at.store.docFrom(at.store.bodyAt(id, here.sync.sight(id).revisions[id])))).toBe('stays|more');
});

test('what was written into something that was thrown out keeps nobody from publishing', async () => {
  const { at } = await counted();
  const [here, there] = [browser(at), browser(at, await at.invite({ may: 'write' }))];
  here.lag = there.lag = () => 60;
  const [mine, theirs] = [await here.open(), await there.open()];
  await until(() => [mine, theirs].every(({ sync }) => sync.status === 'synced'));
  const id = mine.sync.createPost({ title: 'One' });
  const text = await mine.text(id);
  write(text, 'stays');
  write(text, 'goes');
  await settled(mine, theirs);
  const other = await theirs.text(id);
  await until(() => words(other) === words(text));
  const inside = line(other, 1);
  text.getXmlFragment('default').delete(1, 1);
  inside.insert(0, 'late ');
  await until(() => words(other) === 'stays' && mine.told.length > 0);
  await Bun.sleep(1500);
  await settled(mine, theirs);
  const rev = at.store.revOf(id);
  for (const { sync } of [mine, theirs]) {
    const began = Date.now();
    await sync.handedOver(3000);
    expect([Date.now() - began < 1500, Object.keys(sync.sight(id).revisions)]).toEqual([true, [id]]);
  }
  expect(at.store.revOf(id)).toBe(rev);
});

test('what another tab of the same browser has yet to send goes out too', async () => {
  const { at } = await counted();
  const mine = browser(at);
  const [here, there] = [await mine.open(), await mine.open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const text = await here.text(id);
  write(text, 'first');
  await settled(here, there);
  const other = await there.text(id);
  await until(() => words(other) === words(text));
  // That tab says nothing any more.
  (there.sync as unknown as { send(): void }).send = () => {};
  write(other, 'last');
  await until(() => words(text) === 'first|last');
  await here.sync.handedOver(3000);
  expect(words(at.store.docFrom(at.store.bodyAt(id, here.sync.sight(id).revisions[id])))).toBe('first|last');
});

test('a translation stays out of a text whose first words could not be put by', async () => {
  const { at } = await counted();
  at.stop();
  let asked = false;
  let go = () => {};
  const waits = new Promise<void>((then) => { go = then; });
  const model = Bun.serve({ port: 0, fetch: async () => { asked = true; await waits; return Response.json({ choices: [{ message: { content: JSON.stringify({ title: 'Eins', text: 'Aus dem Modell' }) } }] }); } });
  try {
    at.env = { ASK_URL: `http://localhost:${model.port}/`, ASK_MODEL: 'm' };
    await at.start({ counted: true });
    at.up!.app.keepTime = async () => {};
    at.store.set('settings', 'settings', { languages: ['en', 'de'] });
    const tab = await browser(at).open();
    await until(() => tab.sync.status === 'synced');
    const id = tab.sync.createPost({ title: 'One', lang: 'en', langs: ['de'] });
    write(await tab.text(id), 'Hello');
    const text = await tab.text(`${id}:de`);
    await settled(tab);
    const answer = fetch(`${at.origin}/api/posts/${id}/translate`, { method: 'POST', headers: { cookie: at.cookie, origin: at.origin }, body: JSON.stringify({ lang: 'de' }) });
    await until(() => asked);
    const puts = at.store.write.bind(at.store);
    let failed = false;
    at.store.write = (...given: unknown[]) => { if (!failed) { failed = true; throw new Error('disk I/O error'); } return puts(...given); };
    write(text, 'Meine');
    await until(() => tab.told.some(({ type }) => type === 'stuck') || failed, 'that to fail', 8000);
    // What comes after it does not make up for it.
    const { hearBody } = tab.sync as unknown as { hearBody: unknown };
    (tab.sync as unknown as { hearBody: unknown }).hearBody = () => undefined;
    let more = 0;
    at.store.write = (...given: unknown[]) => { more += 1; return puts(...given); };
    write(text, 'Worte');
    await until(() => more, 'that to be put by', 8000);
    go();
    expect((await answer).status).toBe(409);
    expect(at.text(`${id}:de`)).not.toContain('Modell');
    // Once it has come again, it is there with all that came after it.
    (tab.sync as unknown as { hearBody: unknown }).hearBody = hearBody;
    tab.cut();
    await until(() => at.text(`${id}:de`) === words(text), 'all of it', 8000);
  } finally { go(); await model.stop(true); }
});

test('what is written into words that could not be put by is not taken for saved before they are there', async () => {
  const { at } = await counted();
  const [here, there] = [await browser(at).open(), await browser(at, await at.invite({ may: 'write' })).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const text = await here.text(id);
  write(text, 'first');
  await settled(here, there);
  const other = await there.text(id);
  await until(() => here.told.some(({ type }) => type === 'here') && there.told.some(({ type }) => type === 'here') && words(other) === words(text), 'them to know of one another');
  const puts = at.store.write.bind(at.store);
  let failed = 0;
  at.store.write = (...given: unknown[]) => { if (!failed) { failed += 1; throw new Error('disk I/O error'); } return puts(...given); };
  write(text, 'second');
  await until(() => failed && words(other) === words(text), 'it to fail');
  // Its writer is gone before they hear of it.
  here.kill();
  line(other, 1).insert(6, ' and more');
  await until(() => there.sync.safety === 'saved' || there.sync.safety === 'stuck', 'the word of it', 8000);
  if (there.sync.safety === 'saved') expect(at.text(id)).toBe('first|second and more');
  await there.sync.handedOver();
  await until(() => there.sync.safety === 'saved', 'it to be saved', 8000);
  expect(at.text(id)).toBe('first|second and more');
});

test('what somebody took out who never came back goes from whoever has it, after a while', async () => {
  const { at } = await counted();
  const { sync } = await browser(at).open();
  await until(() => sync.status === 'synced');
  const id = sync.createPost({ title: 'One' });
  const text = await [...browsers[0]!.tabs][0]!.text(id);
  write(text, 'stays');
  write(text, 'secret');
  await settled([...browsers[0]!.tabs][0]!);
  const inside = sync as unknown as { hearBody(frame: object): void; sweep(): Promise<void>; texts: Map<string, { lacks: number }> };
  const theirs = new Y.Doc();
  Y.applyUpdate(theirs, Y.encodeStateAsUpdate(text));
  const vector = Y.encodeStateVector(theirs);
  theirs.getXmlFragment('default').delete(1, 1);
  inside.hearBody({ kind: BODY.update, body: id, number: 0, rev: 0, by: 'p_gone', vector: new Uint8Array(), data: Y.encodeStateAsUpdate(theirs, vector) });
  expect(words(text)).toBe('stays');
  await sync.handedOver(500);
  expect(() => sync.sight(id)).toThrow();
  expect(at.text(id)).toBe('stays|secret');
  inside.texts.get(id)!.lacks -= 61_000;
  await inside.sweep();
  await until(() => at.text(id) === 'stays', 'it to go from here');
  await sync.handedOver(2000);
  expect(Object.keys(sync.sight(id).revisions)).toEqual([id]);
  expect(at.text(id)).toBe('stays');
});
