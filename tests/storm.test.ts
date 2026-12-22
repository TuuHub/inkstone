import { expect, test } from 'bun:test';

import { storm } from './storm.ts';

// A few each time. Many more by hand: bun tests/storm.ts 1 500
const seed = Number(process.env.STORM ?? Math.floor(Math.random() * 1_000_000));
for (const each of [seed, seed + 1, seed + 2]) {
  test(`nothing is lost in storm ${each}`, async () => {
    const { words } = await storm(each);
    expect(words).toBeGreaterThan(50);
  }, 60_000);
}
