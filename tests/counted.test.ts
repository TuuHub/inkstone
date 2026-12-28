// What a page does where every message to the server counts, as at Cloudflare: it says less, and nobody has to wait for it.

import { afterEach, expect, test } from 'bun:test';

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
  // They are not of the revision that this page had, and that is not said of them.
  expect([mine.sync.sight(id).revisions[id], mine.sync.status]).toEqual([undefined, 'synced']);
  await mine.sync.handedOver();
  const { revisions } = mine.sync.sight(id);
  expect(revisions[id]).toBeGreaterThan(before[id]!);
  expect(words(at.store.docFrom(at.store.bodyAt(id, revisions[id])))).toBe(words(text));
});
