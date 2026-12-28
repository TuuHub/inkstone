// What a page does where every message to the server counts, as at Cloudflare: it says less, and nobody has to wait for it.

import { afterEach, expect, test } from 'bun:test';

import { Events } from '#core/server/events.ts';
import { packedIn } from '#core/server/packed.ts';
import { Reminders } from '#core/server/reminders.ts';

import { Browser, Place, settled, until, words, write } from './fakes.ts';

const places: Place[] = [];
const browsers: Browser[] = [];
const browser = (...given: ConstructorParameters<typeof Browser>) => { const made = new Browser(...given); browsers.push(made); return made; };
afterEach(() => { for (const { tabs } of browsers.splice(0)) for (const tab of [...tabs]) tab.kill(); for (const at of places.splice(0)) at.stop(); });

async function counted() {
  const at = new Place();
  places.push(at);
  await at.start({ counted: true });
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
