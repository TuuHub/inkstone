// A curve from 0 to 1 as CSS has it (cubic-bezier), with nothing of Remotion in it, so that
// a test can go by the very same one.

export type Ease = (v: number) => number;

export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (v) => {
    if (v <= 0) return 0;
    if (v >= 1) return 1;
    let [low, high] = [0, 1];
    for (let i = 0; i < 40; i += 1) {
      const mid = (low + high) / 2;
      if (at(x1, x2, mid) < v) low = mid;
      else high = mid;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

/** Slow out of rest and slow into it: for the camera. */
export const glide = bezier(0.7, 0, 0.22, 1);
/** Off at once and long to settle: for what appears. */
export const settle = bezier(0.16, 1, 0.3, 1);
export const soft = bezier(0.45, 0, 0.2, 1);
