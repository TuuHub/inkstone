// Words can be read against what they stand on, in the light and in the dark.

import { expect, test } from 'bun:test';

const light = (hex: string) => {
  const [r, g, b] = (hex.length === 4 ? hex.slice(1).replace(/./gu, '$&$&') : hex.slice(1)).match(/../gu)!.map((part) => parseInt(part, 16) / 255).map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const between = (one: string, other: string) => { const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b) as [number, number]; return (bright + 0.05) / (dark + 0.05); };
const pair = (css: string, name: string) => css.match(new RegExp(`--${name}:\\s*light-dark\\((#\\w+),\\s*(#\\w+)\\)`, 'u'))!.slice(1);

test('the palest words are dark enough on every ground', async () => {
  for (const [file, grounds] of [['packages/ui/src/tokens.css', ['ground', 'page', 'raise']], ['packages/core/src/server/reader.ts', ['page']]] as const) {
    const css = await Bun.file(file).text();
    for (const ink of ['ink', 'ink-2', 'ink-3']) for (const ground of grounds) for (const at of [0, 1]) {
      const ratio = between(pair(css, ink)[at]!, pair(css, ground)[at]!);
      expect([file, ink, ground, at, ratio >= 4.5]).toEqual([file, ink, ground, at, true]);
    }
  }
});

test('the thin line around where one is can be seen', async () => {
  const css = await Bun.file('packages/ui/src/tokens.css').text();
  const much = Number(css.match(/--focus: color-mix\(in oklab, var\(--accent\) (\d+)%, transparent\)/u)![1]) / 100;
  const parts = (hex: string) => (hex.length === 4 ? hex.slice(1).replace(/./gu, '$&$&') : hex.slice(1)).match(/../gu)!.map((part) => parseInt(part, 16));
  const over = (hex: string, ground: string) => `#${parts(hex).map((part, at) => Math.round(part * much + parts(ground)[at]! * (1 - much)).toString(16).padStart(2, '0')).join('')}`;
  // The accent is ink until a colour is picked, and that one is the line as it is.
  for (const ground of ['ground', 'page', 'raise']) for (const at of [0, 1]) {
    const paper = pair(css, ground)[at]!;
    expect([ground, at, between(over(pair(css, 'ink')[at]!, paper), paper) >= 3]).toEqual([ground, at, true]);
  }
});

test('a sign that says how something stands is seen on every ground', async () => {
  const css = await Bun.file('packages/ui/src/tokens.css').text();
  for (const sign of ['yellow', 'orange', 'green', 'blue', 'red']) for (const ground of ['ground', 'page', 'raise']) for (const at of [0, 1]) {
    const ratio = between(pair(css, sign)[at]!, pair(css, ground)[at]!);
    expect([sign, ground, at, ratio >= 3]).toEqual([sign, ground, at, true]);
  }
});
