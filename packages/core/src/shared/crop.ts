// Cutting a picture down: which part of it stays. A part is given in shares of
// the whole, from 0 to 1, so that it means the same at any size.

export interface Part { x: number; y: number; w: number; h: number }
export const WHOLE: Part = { x: 0, y: 0, w: 1, h: 1 };
/** Shapes to choose from, width by height. */
export const SHAPES = ['1:1', '4:3', '3:2', '16:9'] as const;

const within = (n: number, low: number, high: number) => Math.min(Math.max(n, low), Math.max(low, high));

/** `16:9`, `16/9` or `1.78`, as width over height. */
export function shapeOf(said: string): number | null {
  const [, a, b = '1'] = said.trim().match(/^(\d+(?:\.\d+)?)(?:\s*[:/x×]\s*(\d+(?:\.\d+)?))?$/u) ?? [];
  const shape = Number(a) / Number(b);
  return Number.isFinite(shape) && shape >= 0.05 && shape <= 20 ? shape : null;
}

/** The largest part of this shape, as near to a point as it can be. `whole` is the shape of the picture. */
export function largest(shape: number, whole: number, near: { x: number; y: number } = { x: 0.5, y: 0.5 }): Part {
  const wide = shape / whole;
  const [w, h] = wide >= 1 ? [1, 1 / wide] : [wide, 1];
  return { x: within(near.x - w / 2, 0, 1 - w), y: within(near.y - h / 2, 0, 1 - h), w, h };
}

export const moved = (part: Part, dx: number, dy: number): Part => ({ ...part, x: within(part.x + dx, 0, 1 - part.w), y: within(part.y + dy, 0, 1 - part.h) });

/** Which sides are held: `n`, `se` and so on. */
export type Hold = 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * A side or a corner of it dragged. The one across from it stays where it is.
 * With a `shape` the part keeps that shape. `least` is how small it may get.
 */
export function pulled(part: Part, hold: Hold, dx: number, dy: number, { shape, whole, least }: { shape: number | null; whole: number; least: { w: number; h: number } }): Part {
  const [left, right, up, down] = ['w', 'e', 'n', 's'].map((side) => hold.includes(side));
  const [far, low] = [part.x + part.w, part.y + part.h];
  // How much room there is from the side that stays.
  const roomX = left ? far : right ? 1 - part.x : 2 * Math.min(part.x + part.w / 2, 1 - part.x - part.w / 2);
  const roomY = up ? low : down ? 1 - part.y : 2 * Math.min(part.y + part.h / 2, 1 - part.y - part.h / 2);
  let w = part.w + (left ? -dx : right ? dx : 0);
  let h = part.h + (up ? -dy : down ? dy : 0);
  if (shape) {
    const wide = shape / whole;
    // At a corner it follows whichever way the pointer went further.
    const byWidth = left || right ? (up || down ? w / part.w >= h / part.h : true) : false;
    w = byWidth ? w : h * wide;
    w = within(w, Math.max(least.w, least.h * wide), Math.min(roomX, roomY * wide));
    // The least does not go before the room there is.
    w = Math.min(w, roomX, roomY * wide);
    h = w / wide;
  } else {
    w = within(w, Math.min(least.w, roomX), roomX);
    h = within(h, Math.min(least.h, roomY), roomY);
  }
  return {
    x: left ? far - w : right ? part.x : part.x + (part.w - w) / 2,
    y: up ? low - h : down ? part.y : part.y + (part.h - h) / 2,
    w,
    h,
  };
}

/** The same in whole pixels, at least one of them and none outside. */
export function pixelsOf(part: Part, width: number, height: number): Part {
  const x = within(Math.round(part.x * width), 0, width - 1);
  const y = within(Math.round(part.y * height), 0, height - 1);
  return { x, y, w: within(Math.round(part.w * width), 1, width - x), h: within(Math.round(part.h * height), 1, height - y) };
}

export const isWhole = ({ x, y, w, h }: Part) => x < 0.001 && y < 0.001 && w > 0.999 && h > 0.999;
