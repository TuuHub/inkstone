import { expect, test } from 'bun:test';

import { LINES, pencil } from './strokes.ts';

const ease = (v: number) => v * v * (3 - 2 * v);

test('the pencil is at the end of the line it draws', () => {
  for (const [i, { from, to }] of LINES.entries()) {
    for (let t = from + 1 / 60; t <= to; t += 1 / 60) {
      const { shown, tip } = pencil(t, ease);
      expect(tip).toEqual(shown[i]!.at(-1)!);
    }
  }
});

test('the pencil goes from line to line and never jumps', () => {
  let last = pencil(LINES[0]!.from, ease).tip;
  for (let t = LINES[0]!.from; t <= LINES.at(-1)!.to; t += 1 / 60) {
    const { tip } = pencil(t, ease);
    expect(Math.hypot(tip[0] - last[0], tip[1] - last[1])).toBeLessThan(80);
    last = tip;
  }
});
