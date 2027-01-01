// The one camera. It looks at a point of the plane, puts it at a point of the
// screen, and shows it so large. It never jumps: each move begins where it is.

import { clamp, glide, mix } from './lib.ts';
import { HEART, inBoard, inFirst, inSecond } from './world.ts';

export interface Camera { x: number; y: number; z: number; sx: number; sy: number }

const at = ([x, y]: [number, number], z: number, sy = 540, sx = 960): Camera => ({ x, y, z, sx, sy });

const BEGIN = at(inFirst(446, 117), 5.4);

const MOVES: { from: number; to: number; to_: Camera }[] = [
  // Along the title as it is typed.
  { from: 2.3, to: 4.4, to_: at(inFirst(566, 117), 4.9) },
  // Back, until the title stands in a window.
  { from: 4.8, to: 6.5, to_: at(inFirst(640, 400), 1.03, 664) },
  // Near to the words that are written.
  { from: 6.5, to: 8.0, to_: at(inFirst(700, 330), 1.6, 650) },
  { from: 8.6, to: 9.6, to_: at(inFirst(690, 420), 1.22, 650) },
  // To the button that puts it out.
  { from: 9.6, to: 10.9, to_: at(inFirst(1085, 125), 2.5, 500, 1000) },
  // Back again, as the window becomes a page of a site.
  { from: 12.7, to: 14.6, to_: at(inFirst(640, 400), 1.03, 668) },
  // Far out: it is one of many.
  { from: 16.8, to: 19.6, to_: at([1180, 560], 0.355, 620) },
  { from: 20.2, to: 23.6, to_: at([1260, 600], 0.385, 620) },
  // Into the board of another.
  { from: 23.9, to: 26.4, to_: at(inBoard(640, 400), 1920 / (1280 * 0.4936 * 0.46)) },
  // Out, until the board stands in its post.
  { from: 33.4, to: 35.4, to_: at(inSecond(730, 236), 4.05, 660) },
  { from: 36.0, to: 43.0, to_: at(inSecond(742, 240), 4.2, 664) },
  { from: 43.2, to: 44.6, to_: at(inSecond(792, 252), 3.8, 660) },
  { from: 47.2, to: 48.6, to_: at(inSecond(812, 262), 3.95, 656) },
  // And away from all of it.
  { from: 51.8, to: 54.0, to_: at(HEART, 0.34, 392) },
];

const DRIFT = 0.007;

export function cameraAt(t: number): Camera {
  let now = BEGIN;
  let since = 0;
  const drifted = (until: number): Camera => ({ ...now, z: now.z * (1 + DRIFT * (until - since)) });
  for (const { from, to, to_ } of MOVES) {
    if (t < from) break;
    const begin = drifted(from);
    if (t < to) {
      const u = glide(clamp((t - from) / (to - from)));
      const z = Math.exp(mix(Math.log(begin.z), Math.log(to_.z), u));
      // The way across keeps pace with what is seen: most of it is gone while far off.
      const w = Math.abs(begin.z - to_.z) < 1e-6 ? u : (1 / begin.z - 1 / z) / (1 / begin.z - 1 / to_.z);
      return { x: mix(begin.x, to_.x, w), y: mix(begin.y, to_.y, w), z, sx: mix(begin.sx, to_.sx, u), sy: mix(begin.sy, to_.sy, u) };
    }
    now = to_;
    since = to;
  }
  return drifted(Math.max(t, since));
}

/** Where a point of the plane is seen. */
export const onScreen = (camera: Camera, [x, y]: [number, number]): [number, number] => [camera.sx + (x - camera.x) * camera.z, camera.sy + (y - camera.y) * camera.z];
