// Everybody who is on the page at the same time: a pointer each, with a name on it.
// They fly in from both sides, follow what they write, look for another place now
// and then, and get out of the way of whoever comes near them. Each is drawn to where
// it wants to be by a spring, so it can want something else at any moment.

import type { Spot } from './pool.ts';

export interface Aim extends Spot {
  /** Stays on it closely, as a hand does that writes. */
  firm?: boolean;
  /** Which of its lines it says. */
  says?: string;
  /** Without its name. */
  quiet?: boolean;
}
export interface Hand extends Spot { who: string; element: HTMLElement; seen: boolean; vx: number; vy: number; lean: number; nears: boolean; seed: number; says?: string; tag: HTMLElement; long: number; over: number }
export type Moved = (hand: Hand, from: Spot) => void;

const BOUNCE = 0.82;
const [SHY, AWAY] = [96, 58];
const step = 1 / 120;

export function gather(stage: HTMLElement): Map<string, Hand> {
  return new Map([...stage.querySelectorAll<HTMLElement>('[data-hand]')].map((element, at) => [element.dataset.hand!, { who: element.dataset.hand!, element, x: 0, y: 0, vx: 0, vy: 0, lean: 0, seen: false, nears: false, seed: at * 2.4, tag: element.querySelector<HTMLElement>('.tag')!, long: 0, over: 0 }]));
}

/** One step for one of them. `home` is where it comes from and goes to when it has nothing to do here. Says if it still moves. */
export function fly(hand: Hand, aim: Aim | undefined, { home, wide, took, clock, near, moved }: { home: Spot; wide: number; took: number; clock: number; near?: Spot; moved?: Moved }): boolean {
  const { element } = hand;
  if (!aim && !hand.seen) return false;
  if (aim && !hand.seen) { hand.seen = true; [hand.x, hand.y, hand.vx, hand.vy] = [home.x, home.y, 0, 0]; element.dataset.seen = ''; }
  let { x, y } = aim ?? home;
  if (aim && !aim.firm) {
    // Nobody holds a hand quite still.
    x += Math.sin(clock * 0.7 + hand.seed) * 2; y += Math.cos(clock * 0.5 + hand.seed * 1.7) * 2.5;
    if (near) {
      const [dx, dy] = [hand.x + 22 - near.x, hand.y + 18 - near.y];
      const far = Math.hypot(dx, dy) || 1;
      if (far < SHY) { x += dx / far * AWAY * (1.4 - far / SHY); y += dy / far * AWAY * (1.4 - far / SHY); }
    }
  }
  const far = Math.hypot(x - hand.x, y - hand.y);
  if (far < 40) hand.nears = true;
  if (!aim?.firm) hand.nears = false;
  const answers = hand.nears ? 0.1 : 0.42 + Math.min(1, far / 700) * 0.4;
  const pull = (2 * Math.PI / answers) ** 2;
  const from = { x: hand.x, y: hand.y };
  for (let left = took; left > 0; left -= step) {
    const dt = Math.min(step, left);
    // Up and down it is a little quicker than across: so it comes in a curve.
    hand.vx += ((x - hand.x) * pull - 2 * BOUNCE * Math.sqrt(pull) * hand.vx) * dt;
    hand.vy += ((y - hand.y) * pull * 1.7 - 2 * BOUNCE * Math.sqrt(pull * 1.7) * hand.vy) * dt;
    hand.x += hand.vx * dt; hand.y += hand.vy * dt;
  }
  moved?.(hand, from);
  const leans = Math.max(-16, Math.min(16, hand.vx * 0.012));
  hand.lean += (leans - hand.lean) * (1 - Math.exp(-took * 9));
  element.style.transform = `translate3d(${hand.x.toFixed(1)}px, ${hand.y.toFixed(1)}px, 0) rotate(${hand.lean.toFixed(1)}deg)`;
  element.toggleAttribute('data-quiet', aim?.quiet ?? false);
  if (hand.says !== aim?.says) {
    hand.says = aim?.says;
    hand.long = 0;
    for (const line of element.querySelectorAll<HTMLElement>('[data-says-when]')) if (line.toggleAttribute('data-on', line.dataset.saysWhen === hand.says)) hand.long = line.firstElementChild!.scrollWidth;
  }
  // Its name stays in the window, and what it says, as wide as that is once it has opened.
  hand.long = Math.max(hand.long, hand.tag.firstElementChild!.clientWidth);
  const over = aim ? Math.max(0, Math.min(hand.long + 26, hand.x + 42 + hand.long - wide)) : 0;
  hand.over += (over - hand.over) * (1 - Math.exp(-took * 14));
  hand.tag.style.translate = hand.over > 0.5 ? `-${hand.over.toFixed(1)}px 0` : '';
  if (!aim && Math.hypot(home.x - hand.x, home.y - hand.y) < 30) { hand.seen = false; delete element.dataset.seen; return false; }
  return true;
}
