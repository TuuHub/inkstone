// How a thing moves that a hand has let go of: on from as fast as the hand was,
// and to rest as a spring does. Written out for the browser before it begins,
// which then moves it by itself, whatever else the page is busy with.

export interface Spring {
  /** About how long it takes to be there, in seconds. */
  response?: number;
  /** 1 comes to rest without going past it, less swings. */
  damping?: number;
  /** How fast it is already, in the whole way per second. */
  velocity?: number;
}

const STEP_S = 1 / 60;
const LONGEST_S = 1.2;
const NEAR = 0.002;

/** How much of the way is left, at every step of it: from 1 to 0. */
export function spring({ response = 0.38, damping = 1, velocity = 0 }: Spring = {}): number[] {
  const pace = (2 * Math.PI) / response;
  const swing = damping < 1 ? pace * Math.sqrt(1 - damping ** 2) : 0;
  const left = (t: number) => (swing
    ? Math.exp(-damping * pace * t) * (Math.cos(swing * t) + ((damping * pace - velocity) / swing) * Math.sin(swing * t))
    : Math.exp(-pace * t) * (1 + (pace - velocity) * t));
  const at = [1];
  for (let t = STEP_S; t < LONGEST_S; t += STEP_S) {
    at.push(left(t));
    if (Math.abs(left(t)) < NEAR && Math.abs(left(t + STEP_S * 3)) < NEAR) break;
  }
  return [...at, 0];
}

/**
 * For `animate`: `draw` says how the thing stands with that part of the way left.
 * As many pictures, and not one curve in `linear()`: Safari moves the first by
 * itself, and stops with the second whenever the page is busy.
 */
export function sprung(draw: (left: number) => Keyframe, how?: Spring): [Keyframe[], { duration: number }] {
  const all = spring(how);
  return [all.map(draw), { duration: Math.round((all.length - 1) * STEP_S * 1000) }];
}

/** Where something thrown so fast would come to lie, in pixels from here. */
export const thrown = (pxPerSecond: number): number => pxPerSecond * 0.099;

/** Past an end it gives way less and less. */
export const strained = (past: number, room: number): number => (past * room * 0.55) / (room + 0.55 * Math.abs(past));

/** How fast a finger is, from where it was in the last moments. */
export class Pace {
  #seen: { at: number; time: number }[] = [];
  add(at: number, time: number): void {
    this.#seen.push({ at, time });
    while (this.#seen.length > 2 && time - this.#seen[0]!.time > 80) this.#seen.shift();
  }
  /** In pixels per second. One that has stopped before it was lifted throws nothing. */
  of(now: number): number {
    const [first, last] = [this.#seen[0], this.#seen.at(-1)];
    if (!first || !last || last.time === first.time || now - last.time > 60) return 0;
    return ((last.at - first.at) / (last.time - first.time)) * 1000;
  }
}
