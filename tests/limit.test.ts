import { expect, test } from 'bun:test';

import { limited } from '#core/shared/limit.ts';

const soon = () => new Promise((done) => setTimeout(done, 1));

test('no more than a few run at once, in the order they came, and one that fails gives up its place', async () => {
  const limit = limited(2);
  let now = 0;
  let most = 0;
  const begun: number[] = [];
  const all = [0, 1, 2, 3, 4].map((at) => limit(async () => {
    begun.push(at);
    most = Math.max(most, now += 1);
    await soon();
    now -= 1;
    if (at === 1) throw new Error('one');
    return at;
  }));
  expect((await Promise.allSettled(all)).map((one) => (one.status === 'fulfilled' ? one.value : 'failed'))).toEqual([0, 'failed', 2, 3, 4]);
  expect([most, begun]).toEqual([2, [0, 1, 2, 3, 4]]);
  expect(await limit.map(['a', 'b', 'c'], async (letter, at) => `${letter}${at}`)).toEqual(['a0', 'b1', 'c2']);
});

test('what still waits can be let go of', async () => {
  const limit = limited(1);
  const begun: number[] = [];
  const first = limit(async () => { begun.push(1); await soon(); });
  void limit(async () => { begun.push(2); });
  limit.clearQueue();
  await first;
  expect(await limit(async () => 'after')).toBe('after');
  expect(begun).toEqual([1]);
});
