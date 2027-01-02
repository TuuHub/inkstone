// Everything else that is kept: pages round the two windows, and what links them.

import { Img, staticFile } from 'remotion';

import { along, pop, T } from './lib.ts';
import { Icon, type IconName } from './parts.tsx';
import { HEART, inFirst, inSecond } from './world.ts';

const W = 440;
const H = 320;

interface Card { x: number; y: number; name: string; icon: IconName; from: string; picture?: string }
export const CARDS: Card[] = [
  { x: -1330, y: -500, name: 'Four books I read again', icon: 'posts', from: 'Posts', picture: 'books.jpg' },
  { x: -640, y: -610, name: 'New Year by the sea', icon: 'note', from: 'Notes' },
  { x: 150, y: -560, name: 'Homework 1', icon: 'note', from: 'Notes' },
  { x: 850, y: -600, name: 'Meeting notes', icon: 'note', from: 'Notes' },
  { x: 1550, y: -480, name: 'A cabin in the rain', icon: 'posts', from: 'Posts', picture: 'cabin.jpg' },
  { x: 2270, y: -600, name: 'Interview: the noodle shop', icon: 'note', from: 'Notes' },
  { x: 3000, y: -430, name: 'Walden', icon: 'book', from: 'Reading', picture: 'rings.jpg' },
  { x: -1300, y: 60, name: 'Snow', icon: 'calendar', from: 'Diary' },
  { x: -760, y: 500, name: 'Tomato noodles', icon: 'note', from: 'Kitchen' },
  { x: -1240, y: 1010, name: 'House guide', icon: 'folder', from: 'Pages' },
  { x: -420, y: 1110, name: 'A letter about the roof', icon: 'posts', from: 'Posts' },
  { x: 300, y: 1240, name: 'Power cut', icon: 'calendar', from: 'Diary' },
  { x: 1010, y: 1060, name: 'A cup of tea', icon: 'posts', from: 'Posts', picture: 'tea.jpg' },
  { x: 1660, y: 260, name: 'Nine minutes to ninety seconds', icon: 'posts', from: 'Posts' },
  { x: 2380, y: 130, name: 'Wednesday runners', icon: 'template', from: 'Runners' },
  { x: 3110, y: 300, name: 'My mother rang', icon: 'calendar', from: 'Diary' },
  { x: 3180, y: 880, name: 'This year', icon: 'clock', from: 'Drafts' },
  { x: 1720, y: 1290, name: 'How we write posts', icon: 'note', from: 'Notes' },
  { x: 2520, y: 1420, name: 'Snippets', icon: 'snippet', from: 'Pages' },
];

type Spot = [number, number];
const FIRST_MID: Spot = inFirst(640, 400);
const SECOND_MID: Spot = inSecond(640, 400);
const mid = (i: number): Spot => [CARDS[i]!.x + W / 2, CARDS[i]!.y + H / 2];

/** What leads to what. */
const LINKS: [Spot, Spot][] = [
  ...[1, 2, 3, 4, 7, 8, 13, 11].map((i): [Spot, Spot] => [FIRST_MID, mid(i)]),
  ...[13, 14, 16, 17, 12].map((i): [Spot, Spot] => [SECOND_MID, mid(i)]),
  [FIRST_MID, SECOND_MID],
  [mid(0), mid(1)], [mid(0), mid(7)], [mid(3), mid(4)], [mid(4), mid(5)], [mid(5), mid(6)], [mid(6), mid(15)],
  [mid(8), mid(9)], [mid(9), mid(10)], [mid(10), mid(11)], [mid(11), mid(12)], [mid(14), mid(15)], [mid(15), mid(16)], [mid(17), mid(18)],
];

/** Where a thing is on its way to the middle at the end, and how large it still is. */
export function drawnIn(t: number, [x, y]: Spot): { dx: number; dy: number; s: number; o: number } {
  const far = Math.hypot(x - HEART[0], y - HEART[1]);
  const p = along(t, T.collapse + (1 - Math.min(1, far / 2600)) * 0.25, T.collapse + 1.1 + (1 - Math.min(1, far / 2600)) * 0.25, (v) => v * v);
  // Round a little as they go, as ink does in water.
  const turn = p * 0.9;
  const [ox, oy] = [x - HEART[0], y - HEART[1]];
  const nx = (ox * Math.cos(turn) - oy * Math.sin(turn)) * (1 - p);
  const ny = (ox * Math.sin(turn) + oy * Math.cos(turn)) * (1 - p);
  return { dx: HEART[0] + nx - x, dy: HEART[1] + ny - y, s: 1 - p * 0.94, o: 1 - along(p, 0.75, 1) };
}

export function Links({ t }: { t: number }) {
  return (
    <svg width="1" height="1" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }} fill="none" strokeLinecap="round">
      {LINKS.map(([a, b], i) => {
        const p = along(t, T.gather + 0.9 + i * 0.07, T.gather + 2.1 + i * 0.07);
        if (p <= 0) return null;
        const [m, n] = [drawnIn(t, a), drawnIn(t, b)];
        const [ax, ay, bx, by] = [a[0] + m.dx, a[1] + m.dy, b[0] + n.dx, b[1] + n.dy];
        const bend = (i % 2 ? 1 : -1) * 0.14;
        const d = `M${ax} ${ay} Q${(ax + bx) / 2 - (by - ay) * bend} ${(ay + by) / 2 + (bx - ax) * bend} ${bx} ${by}`;
        /** A spark that runs along it, once it is drawn. */
        const u = (t * 0.42 + i * 0.173) % 1;
        const along_ = (from: number, over: number, to: number) => (1 - u) ** 2 * from + 2 * (1 - u) * u * over + u ** 2 * to;
        return (
          <g key={`${a.join()}-${b.join()}`} opacity={Math.min(m.o, n.o)}>
            <path d={d} style={{ stroke: 'var(--say)' }} strokeWidth={3.6} opacity={0.34} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} />
            {p >= 1 && <circle cx={along_(ax, (ax + bx) / 2 - (by - ay) * bend, bx)} cy={along_(ay, (ay + by) / 2 + (bx - ax) * bend, by)} r={9} style={{ fill: 'var(--say)' }} opacity={Math.sin(u * Math.PI)} />}
          </g>
        );
      })}
    </svg>
  );
}

export function Cards({ t }: { t: number }) {
  return (
    <>
      {CARDS.map(({ x, y, name, icon, from, picture }, i) => {
        const p = pop(t, T.gather + 0.35 + i * 0.075, 0.6, 0.72);
        if (p <= 0) return null;
        const gone = drawnIn(t, [x + W / 2, y + H / 2]);
        return (
          <div key={name} style={{ position: 'absolute', left: x, top: y, width: W, height: H, borderRadius: 26, background: 'linear-gradient(var(--raise), var(--page))', boxShadow: '0 30px 80px light-dark(rgb(0 0 0 / 0.13), rgb(0 0 0 / 0.65)), 0 0 0 2.6px light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.22))', overflow: 'hidden', opacity: Math.min(1, p * 1.5) * gone.o, transform: `translate(${gone.dx}px, ${gone.dy}px) scale(${(0.5 + p * 0.5) * gone.s})` }}>
            {picture ? <Img src={staticFile(picture)} style={{ display: 'block', width: W, height: 150, objectFit: 'cover' }} /> : null}
            <div style={{ padding: '26px 30px' }}>
              <div style={{ font: '650 34px/42px var(--sans)', letterSpacing: '-0.015em' }}>{name}</div>
              {(picture ? [0.86] : [0.94, 0.82, 0.9, 0.56]).map((w, k) => <div key={w} style={{ width: `${w * 100}%`, height: 10, borderRadius: 5, marginTop: k ? 18 : 30, background: 'light-dark(rgb(38 37 35 / 0.13), rgb(255 253 249 / 0.15))' }} />)}
            </div>
            <div style={{ position: 'absolute', left: 30, bottom: 24, display: 'flex', gap: 10, alignItems: 'center', color: 'var(--ink-3)', font: '500 21px/26px var(--sans)', opacity: picture ? 0 : 1 }}><span style={{ zoom: 1.5, display: 'flex' }}><Icon name={icon} /></span>{from}</div>
          </div>
        );
      })}
    </>
  );
}
