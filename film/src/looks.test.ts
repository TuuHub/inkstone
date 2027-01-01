// What was said of how the film looks, kept where it can be seen by reading the code.

import { expect, test } from 'bun:test';
import { Glob } from 'bun';

const sources = async () => Promise.all(
  [...new Glob('*.{ts,tsx,css}').scanSync(import.meta.dir)]
    .filter((name) => !name.endsWith('.test.ts'))
    .map(async (name) => [name, await Bun.file(`${import.meta.dir}/${name}`).text()] as const),
);

/** Where on the wheel a colour stands, and how strong it is. */
function hue(r: number, g: number, b: number): [number, number] {
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const span = high - low;
  if (!span) return [0, 0];
  const turn = high === r ? ((g - b) / span + 6) % 6 : high === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [turn * 60, span / high];
}

const purple = ([r, g, b]: number[]) => {
  const [at, strength] = hue(r!, g!, b!);
  return at > 232 && at < 335 && strength > 0.2;
};

test('the edge of a window lies inside what the window cuts off', async () => {
  const edge = /\.edge \{([^}]*)\}/u.exec(await Bun.file(`${import.meta.dir}/film.css`).text())![1];
  expect(edge).toContain('inset: 0;');
});

test('there is no purple in the film', async () => {
  const found: string[] = [];
  for (const [name, text] of await sources()) {
    for (const [all, hex] of text.matchAll(/#([0-9a-f]{6})\b/giu)) {
      if (purple([0, 2, 4].map((i) => Number.parseInt(hex!.slice(i, i + 2), 16)))) found.push(`${name}: ${all}`);
    }
    for (const [all, r, g, b] of text.matchAll(/rgb\((\d{1,3}) (\d{1,3}) (\d{1,3})\b/gu)) {
      if (purple([Number(r), Number(g), Number(b)])) found.push(`${name}: ${all}`);
    }
  }
  expect(found).toEqual([]);
});

test('no letters are of one width', async () => {
  const found = (await sources()).filter(([, text]) => /monospace|var\(--(mono|code)\)|\bmono'|jetbrains/iu.test(text)).map(([name]) => name);
  expect(found).toEqual([]);
});

test('the letters are all without serifs', async () => {
  const found = (await sources()).filter(([, text]) => /source serif|var\(--serif\)|(?<!sans-)\bserif['";]/iu.test(text)).map(([name]) => name);
  expect(found).toEqual([]);
});

test('what is heard to fall into the stone is seen to', async () => {
  const read = (path: string) => Bun.file(`${import.meta.dir}/${path}`).text();
  expect(await read('../audio/compose.py')).toMatch(/T\['ripples'\].*\n\s*put\(noises, drop\(\), at,/u);
  expect(await read('End.tsx')).toMatch(/T\.ripples\[0\]! - T\.ring.*T\.ripples\[1\]! - T\.ring/u);
});

test('the stone is given to the card again when it is another stone', async () => {
  expect(await Bun.file(`${import.meta.dir}/shaders.tsx`).text()).toContain('if (held.current !== stone)');
});

test('a pointer is drawn over the switch it goes to', async () => {
  const film = await Bun.file(`${import.meta.dir}/Film.tsx`).text();
  expect(film.indexOf('<Hands ')).toBeGreaterThan(film.indexOf('<Ways '));
});
