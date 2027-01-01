// What every part of the film goes by: the time, and the ways between two values.

import { Easing } from 'remotion';

import timeline from './timeline.json';

export const T = timeline;

export const clamp = (v: number, low = 0, high = 1): number => Math.max(low, Math.min(high, v));
export const mix = (a: number, b: number, p: number): number => a + (b - a) * p;

/** Slow out of rest and slow into it: for the camera. */
export const glide = Easing.bezier(0.7, 0, 0.22, 1);
/** Off at once and long to settle: for what appears. */
export const settle = Easing.bezier(0.16, 1, 0.3, 1);
export const soft = Easing.bezier(0.45, 0, 0.2, 1);

/** How far along `t` is between two moments, from 0 to 1. */
export const along = (t: number, from: number, to: number, ease: (v: number) => number = soft): number => ease(clamp((t - from) / (to - from)));

/** There between `from` and `to`, coming and going in `take` seconds. */
export const during = (t: number, from: number, to: number, take = 0.5): number => Math.min(along(t, from, from + take, settle), 1 - along(t, to - take, to));

/** A spring that goes past a little, for what is put down. */
export const pop = (t: number, from: number, response = 0.5, damping = 0.72): number => {
  if (t <= from) return 0;
  const s = t - from;
  const pace = (2 * Math.PI) / response;
  const swing = pace * Math.sqrt(1 - damping ** 2);
  return 1 - Math.exp(-damping * pace * s) * (Math.cos(swing * s) + ((damping * pace) / swing) * Math.sin(swing * s));
};

/** As much of a text as has been typed. */
export const typed = (text: string, t: number, from: number, to: number): string => text.slice(0, Math.round(clamp((t - from) / (to - from)) * text.length));
