// Smooth chance, the same in every frame.

import { random } from 'remotion';

const smooth = (v: number) => v * v * (3 - 2 * v);

export function noise2D(seed: number, x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - i), smooth(y - j)];
  const at = (a: number, b: number) => random(`${seed}:${a}:${b}`) * 2 - 1;
  const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
  const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
  return top + (low - top) * v;
}
