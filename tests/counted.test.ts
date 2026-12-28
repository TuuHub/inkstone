// What a page does where every message to the server counts, as at Cloudflare: it says less, and nobody has to wait for it.

import { afterEach, expect, test } from 'bun:test';

import { Browser, Place, settled, until, words, write } from './fakes.ts';

const places: Place[] = [];
afterEach(() => { for (const at of places.splice(0)) at.stop(); });

async function counted() {
  const at = new Place();
  places.push(at);
  await at.start();
  Object.assign(at.store.db, { counted: true });
  /** How often something came to be put by. */
  const real = at.store.write.bind(at.store);
  let pieces = 0;
  at.store.write = (...given: unknown[]) => { pieces += 1; return real(...given); };
  return { at, pieces: () => pieces };
}
const types = async (doc: Parameters<typeof write>[0], times: number) => { for (let n = 0; n < times; n += 1) { write(doc, `${n}.`); await Bun.sleep(100); } };

test('alone somebody writes in a few pieces, and it is all there soon after they rest', async () => {
  const { at, pieces } = await counted();
  const tab = await new Browser(at).open();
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
  const { at, pieces } = await counted();
  const other = who === 'somebody' ? await at.invite({ may: 'write' }) : undefined;
  const [here, there] = [await new Browser(at).open(), await new Browser(at, other).open()];
  await until(() => [here, there].every(({ sync }) => sync.status === 'synced'));
  const id = here.sync.createPost({ title: 'One' });
  const mine = await here.text(id);
  write(mine, 'first');
  await settled(here, there);
  const theirs = await there.text(id);
  await until(() => here.told.some(({ type }) => type === (other ? 'here' : 'beside')), 'them to know of one another');
  const before = pieces();
  await types(mine, 10);
  expect(pieces() - before).toBeGreaterThan(3);
  await until(() => words(theirs) === words(mine), 'the letters', 300);
});

test('whoever asks the server for something does not wait for a rest', async () => {
  const { at } = await counted();
  const tab = await new Browser(at).open();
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
