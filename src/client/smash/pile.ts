// The large ones that are thrown: letters, coins, ducks. Unlike what is in
// flight.ts they are in each other's way, so they knock about and lie in a heap.
// Nothing here is drawn.

import type { Colour } from './flight.ts';

export interface Thing {
  /** Which picture. */
  cell: number; x: number; y: number; vx: number; vy: number; colour: Colour;
  /** Half of its size, in px. */
  r: number; angle: number; spin: number;
  /** Below nothing, it has still to come. In seconds. */
  age: number; life: number;
  /** How flat it is from a fall, and how fast that changes. */
  flat: number; gives: number;
  /** How much of the earth it feels: on the moon it is a sixth. */
  pull: number;
  /** Goes up and through all others, as in water. */
  rises: boolean;
  /** Turns over like a coin. */
  flips: boolean;
  /** To the left. */
  mirrored: boolean;
}
/** How long it is on its way down, in seconds. */
export const fallsFor = (far: number, fast: number): number => (Math.sqrt(fast * fast + 2 * PULL * far) - fast) / PULL;

const PULL = 2300;
/** How much of its speed it has back from the floor, and from another. */
const [FLOOR_GIVES, OTHER_GIVES] = [0.52, 0.3];
/** They are a little less round than their picture is wide. */
const BODY = 0.84;
const TIMES = 4;
/** How long it takes to be gone. */
export const GOES_S = 0.28;

export class Pile {
  readonly all: Thing[] = [];
  /** `most`: with more than that the oldest make room. */
  constructor(public most: number) {}

  add(thing: Partial<Thing> & Pick<Thing, 'cell' | 'x' | 'y' | 'r' | 'life'>): void {
    this.all.push({ vx: 0, vy: 0, colour: [1, 1, 1], angle: 0, spin: 0, age: 0, flat: 0, gives: 0, pull: 1, rises: false, flips: false, mirrored: false, ...thing });
    const those = this.all.filter(({ rises, age, life }) => !rises && age < life - GOES_S);
    for (const old of those.slice(0, Math.max(0, those.length - this.most))) old.life = Math.max(old.age, 0) + GOES_S;
  }

  /** A blow is felt in all of the heap, and most where it came down. */
  jolt(much: number, x: number, floor: number): void {
    for (const it of this.all) {
      if (it.rises || it.age < 0 || Math.hypot(it.vx, it.vy) > 260 || it.y < floor - 420) continue;
      // What is as large as a house is not easily moved.
      const near = Math.min(1, 50 / it.r) / (1 + Math.abs(it.x - x) / 420);
      it.vy -= much * near * (0.3 + 0.7 * Math.random());
      it.vx += (Math.random() - 0.5) * much * near * 0.5;
      it.spin += (Math.random() - 0.5) * 9;
    }
  }

  step(seconds: number, floor: number, wide: number): void {
    for (let n = 0; n < 2; n++) this.#half(seconds / 2, floor, wide);
    for (let n = this.all.length - 1; n >= 0; n--) { const it = this.all[n]!; if (it.age >= it.life || (it.rises && it.y < -it.r)) this.all.splice(n, 1); }
  }

  #half(dt: number, floor: number, wide: number): void {
    const solid: Thing[] = [];
    for (const it of this.all) {
      it.age += dt;
      if (it.age < 0) continue;
      // It springs back into its shape, and a little beyond it.
      it.gives += (-900 * it.flat - 17 * it.gives) * dt;
      it.flat += it.gives * dt;
      if (it.rises) {
        it.vy += (-150 - it.r * 2 - it.vy) * 2.2 * dt;
        it.vx += (Math.sin(it.age * 3 + it.r * 5) * 60 - it.vx) * 2.4 * dt;
        it.angle = Math.sin(it.age * 2.4 + it.r) * 0.24;
      } else {
        it.vy += PULL * it.pull * dt;
        it.vx *= Math.exp(-0.25 * dt);
        it.angle += it.spin * dt;
        solid.push(it);
      }
      it.x += it.vx * dt;
      it.y += it.vy * dt;
    }
    solid.sort((a, b) => a.x - b.x);
    const widest = Math.max(0, ...solid.map(({ r }) => r));
    // Whoever is pushed out of one is pushed into the next, so more than once.
    for (let n = 0; n < TIMES; n++) {
      for (let a = 0; a < solid.length; a++) {
        const one = solid[a]!;
        // From left to right, so that all beyond the next few are too far away.
        for (let b = a + 1; b < solid.length && solid[b]!.x - one.x < (one.r + widest) * BODY + 4; b++) apart(one, solid[b]!);
      }
      for (const it of solid) within(it, floor, wide, dt / TIMES);
    }
  }
}

function apart(a: Thing, b: Thing): void {
  const [dx, dy, least] = [b.x - a.x, b.y - a.y, (a.r + b.r) * BODY];
  if (Math.abs(dx) >= least || Math.abs(dy) >= least) return;
  const far = Math.hypot(dx, dy) || 0.01;
  if (far >= least) return;
  const [nx, ny] = [dx / far, dy / far];
  // The heavier one gives way less.
  const share = (b.r * b.r) / (a.r * a.r + b.r * b.r);
  // Not all at once, or a heap would never come to rest.
  const over = Math.max(0, least - far - 0.4) * 0.6;
  a.x -= nx * over * share; a.y -= ny * over * share;
  b.x += nx * over * (1 - share); b.y += ny * over * (1 - share);
  const meets = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (meets >= 0) return;
  const push = meets * (1 + (meets < -90 ? OTHER_GIVES : 0));
  a.vx += push * nx * share; a.vy += push * ny * share;
  b.vx -= push * nx * (1 - share); b.vy -= push * ny * (1 - share);
  // They rub, and slow each other down.
  a.spin *= 0.97; b.spin *= 0.97;
}

function within(it: Thing, floor: number, wide: number, dt: number): void {
  const [low, side] = [floor - it.r * BODY, it.r * BODY];
  if (it.y > low) {
    it.y = low;
    if (it.vy > 0) {
      const fell = it.vy;
      it.vy = fell > 110 ? -fell * FLOOR_GIVES : 0;
      if (fell > 160) it.gives = Math.min(9, fell / 130);
    }
    it.vx *= Math.exp(-1.6 * dt);
    // It rolls as fast as it goes.
    it.spin += (it.vx / it.r - it.spin) * Math.min(1, 9 * dt);
  }
  if (it.x < side && it.vx < 0) it.vx *= -0.6;
  if (it.x > wide - side && it.vx > 0) it.vx *= -0.6;
  it.x = Math.min(Math.max(it.x, side), wide - side);
}
