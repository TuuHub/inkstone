import { expect, test } from 'bun:test';

import { T } from './lib.ts';
import { clockAt, hold, TAPS } from './stone.ts';

const read = (path: string) => Bun.file(`${import.meta.dir}/${path}`).text();

test('the rings are seen when the drops are heard', async () => {
  // The moment of the film at which the water's clock reads a tap's time.
  expect(TAPS.map(([, , at]) => Number((at - clockAt(0)).toFixed(3)))).toEqual(T.ripples);
  expect(await read('../audio/compose.py')).toMatch(/T\['ripples'\].*\n\s*put\(noises, drop\(\), at,/u);
  const end = await read('End.tsx');
  expect(end).toContain('const clock = clockAt(t);');
  expect(end).toContain('taps={TAPS}');
});

test('the card is given the stone once, and again when it is another stone', async () => {
  const given: unknown[] = [];
  const card = new Proxy({}, { get: (_, name) => (name === 'texImage2D' ? (...all: unknown[]) => given.push(all.at(-1)) : () => null) }) as Parameters<typeof hold>[0];
  const held = { current: null };
  const [night, day] = [{} as TexImageSource, {} as TexImageSource];
  for (const stone of [night, night, day, day, night]) hold(card, held, stone);
  expect(given).toEqual([night, day, night]);
  expect(await read('shaders.tsx')).toContain('hold(gl, held, stone);');
});
