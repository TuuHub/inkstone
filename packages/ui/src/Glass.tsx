// A bar of glass that floats over the foot of a page: a few places, and beside
// them the one thing that is made most. It knows nothing of the app.
//
// Safari bends no light behind an element (`backdrop-filter: url()` is dropped
// there without a word), so it is blur, colour and a lit rim. What is blurred is
// costly to draw again, so nothing here changes its size: whatever moves is moved
// and scaled as it is, and what follows a finger does not go through React.

import * as React from 'react';

import { still, useLatest } from './hooks.ts';
import { Icon, type IconName } from './icons.tsx';
import { Pace, sprung, strained, thrown } from './spring.ts';

export interface GlassTab {
  id: string;
  label: string;
  icon: IconName;
  run: () => void;
  /** It calls for the keyboard, which only comes while the finger is still told of. */
  writes?: boolean;
}

/** Until then, or until it has lain there for so long, it is a tap. */
const SLACK_PX = 6;
const HOLD_MS = 160;
const CLICK_MS = 400;
/** How soon the lens is under the finger that took it from afar. */
const CATCH_MS = 60;
/** So far down it steps back, and so far up again it returns. */
const DOWN_PX = 28;
const UP_PX = 14;

/** Whether whoever reads goes on down, in the page or in one of the `boxes` in it that scroll. */
function useReading(key: unknown, boxes?: string): [boolean, (small: boolean) => void] {
  const [small, setSmall] = React.useState(false);
  React.useEffect(() => {
    setSmall(false);
    let last: { of: EventTarget; at: number } | null = null;
    let way = 0;
    // The page also moves by itself: back to where it was, and out of the way of the keyboard.
    let moved = false;
    const touch = (event: Event) => { moved = event.type === 'touchmove'; };
    const look = (event: Event) => {
      const box = event.target instanceof Element ? event.target : document.documentElement;
      if (box !== document.documentElement && !(boxes && box.matches(boxes))) return;
      // Safari lets a page be pulled past its ends.
      const at = Math.min(Math.max(0, box.scrollTop), box.scrollHeight - box.clientHeight);
      const by = moved && last?.of === box ? at - last.at : 0;
      last = { of: box, at };
      way = Math.sign(by) === Math.sign(way) ? way + by : by;
      if (at < DOWN_PX || way < -UP_PX) setSmall(false);
      else if (way > DOWN_PX) setSmall(true);
    };
    document.addEventListener('scroll', look, { capture: true, passive: true });
    document.addEventListener('touchstart', touch, { passive: true });
    document.addEventListener('touchmove', touch, { passive: true });
    return () => {
      document.removeEventListener('scroll', look, { capture: true });
      document.removeEventListener('touchstart', touch);
      document.removeEventListener('touchmove', touch);
    };
  }, [key, boxes]);
  return [small, setSmall];
}

/** What marks where one is. It runs there like a drop, and can be taken along with a finger. */
class Lens {
  /** The place it lies at, or is on its way to. */
  at: number;
  /** When a finger last let go of it. Some browsers tell of a click after that. */
  left = -Infinity;
  #row: HTMLElement;
  #lens: HTMLElement;
  #hand: { id: number; from: number; x: number; off: number; since: number; timer: number; pace: Pace } | null = null;
  #frame = 0;
  #wide = 1;

  constructor(row: HTMLElement, at: number) {
    this.#row = row;
    this.#lens = row.querySelector<HTMLElement>('.glass-lens')!;
    this.at = at;
    this.#say(at);
  }

  get #many() { return this.#row.children.length - 1; }
  /** The middle of it, from the left of the row. */
  #middle(): number {
    const box = this.#lens.getBoundingClientRect();
    return box.left + box.width / 2 - this.#row.getBoundingClientRect().left;
  }
  #say(at: number): void {
    this.#lens.style.setProperty('--at', String(at));
    this.#light(at);
  }
  #light(at: number): void {
    [...this.#row.children].slice(1).forEach((tab, place) => tab.toggleAttribute('data-lit', place === at));
  }

  put(at: number): void {
    this.at = at;
    this.#say(at);
  }

  go(at: number, pxPerSecond = 0): void {
    const cell = this.#row.offsetWidth / this.#many;
    const from = this.#middle() - cell / 2;
    const way = at * cell - from;
    this.put(at);
    if (Math.abs(way) < 1 || still()) return;
    // As it is now, wherever that is: it may have been on its way.
    const { scale } = getComputedStyle(this.#lens);
    this.#lens.getAnimations().forEach((one) => { if (!(one instanceof CSSTransition)) one.cancel(); });
    const [frames, run] = sprung((left) => ({ translate: `${(at * cell - way * left).toFixed(2)}px 0` }), { response: 0.34, damping: 0.78, velocity: Math.max(-20, Math.min(20, pxPerSecond / way)) });
    this.#lens.animate(frames, run);
    const far = Math.min(2, Math.abs(way) / cell);
    this.#lens.animate({ scale: [scale === 'none' ? '1 1' : scale, `${1.06 + 0.08 * far} 0.9`, '0.985 1.02', '1 1'], offset: [0, 0.22, 0.62, 1], easing: 'ease-in-out' }, run.duration);
  }

  down(event: React.PointerEvent): void {
    const pace = new Pace();
    pace.add(event.clientX, event.timeStamp);
    this.#hand = { id: event.pointerId, from: event.clientX, x: event.clientX, off: 0, since: 0, timer: window.setTimeout(() => this.#take(), HOLD_MS), pace };
  }
  move(event: React.PointerEvent): void {
    const hand = this.#hand;
    if (hand?.id !== event.pointerId) return;
    hand.x = event.clientX;
    hand.pace.add(event.clientX, event.timeStamp);
    if (!hand.since && Math.abs(hand.x - hand.from) > SLACK_PX) this.#take();
  }
  /** The place it is let go over, where it was taken at all. */
  up(event: React.PointerEvent, gone: boolean): number | null {
    const hand = this.#hand;
    if (hand?.id !== event.pointerId) return null;
    window.clearTimeout(hand.timer);
    this.#hand = null;
    if (!hand.since) return null;
    this.left = event.timeStamp;
    cancelAnimationFrame(this.#frame);
    const fast = gone ? 0 : hand.pace.of(event.timeStamp);
    const cell = this.#row.offsetWidth / this.#many;
    const to = gone ? this.at : Math.min(this.#many - 1, Math.max(0, Math.round((this.#middle() + Math.max(-cell, Math.min(cell, thrown(fast)))) / cell - 0.5)));
    this.go(to, fast);
    this.#lens.style.translate = '';
    this.#lens.style.scale = '';
    delete this.#row.parentElement!.dataset.held;
    return gone ? null : to;
  }
  end(): void {
    window.clearTimeout(this.#hand?.timer);
    cancelAnimationFrame(this.#frame);
  }

  #take(): void {
    const hand = this.#hand;
    if (!hand || hand.since) return;
    window.clearTimeout(hand.timer);
    this.#row.setPointerCapture(hand.id);
    const row = this.#row.getBoundingClientRect();
    hand.off = this.#middle() - (hand.x - row.left);
    hand.since = performance.now();
    this.#wide = 1;
    this.#lens.getAnimations().forEach((one) => { if (!(one instanceof CSSTransition)) one.cancel(); });
    this.#row.parentElement!.dataset.held = '';
    const left = row.left;
    const whole = row.width;
    const cell = whole / this.#many;
    let lit = -1;
    const follow = (now: number) => {
      if (this.#hand !== hand) return;
      this.#frame = requestAnimationFrame(follow);
      const free = hand.x - left + hand.off * Math.exp((hand.since - now) / CATCH_MS);
      const middle = Math.min(whole - cell / 2, Math.max(cell / 2, free));
      const past = strained(free - middle, cell / 2);
      // Fast it is longer, and pulled against an end too.
      const wide = 1 + Math.min(0.16, Math.abs(hand.pace.of(now)) / 7000) + Math.min(0.1, Math.abs(past) / cell);
      this.#wide += (wide - this.#wide) * 0.25;
      this.#lens.style.translate = `${(middle + past - cell / 2).toFixed(2)}px 0`;
      this.#lens.style.scale = `${(1.08 * this.#wide).toFixed(3)} ${(1.14 / Math.sqrt(this.#wide)).toFixed(3)}`;
      const over = Math.min(this.#many - 1, Math.max(0, Math.floor(middle / cell)));
      if (over !== lit) this.#light(lit = over);
    };
    this.#frame = requestAnimationFrame(follow);
  }
}

/** The lens is already on its way when the page that was asked for is drawn, which may take a moment. */
const afterPaint = (then: () => void) => requestAnimationFrame(() => window.setTimeout(then));

/** `label`: what the bar is called. It is drawn wherever it stands, so that is for the page to say: only on a phone. */
export function GlassBar({ label, tabs, current, page, boxes, away, action }: {
  label: string;
  tabs: GlassTab[];
  current: string;
  /** It is whole again on another one. */
  page: unknown;
  /** What else scrolls than the page itself, as a selector. */
  boxes?: string;
  away?: boolean;
  action?: { label: string; icon: IconName; run: () => void };
}) {
  const [small, setSmall] = useReading(page, boxes);
  const row = React.useRef<HTMLDivElement>(null);
  const lens = React.useRef<Lens>(null);
  const at = Math.max(0, tabs.findIndex(({ id }) => id === current));
  const now = tabs[at]!;

  React.useLayoutEffect(() => {
    const one = lens.current = new Lens(row.current!, at);
    return () => one.end();
  }, []);
  // Nobody sees it go where the bar has left. To measure the way costs the page that comes now a layout of its own.
  React.useLayoutEffect(() => { if (lens.current!.at !== at) lens.current![away ? 'put' : 'go'](at); }, [at, away]);
  // What was chosen may lead nowhere else.
  const back = useLatest(() => { if (lens.current!.at !== at) lens.current!.go(at); });
  const choose = (place: number) => {
    const { run, writes } = tabs[place]!;
    const go = () => { run(); window.setTimeout(back, 500); };
    if (writes) go(); else afterPaint(go);
  };

  return (
    <div className="glass-bar" data-away={away || undefined} data-small={small || undefined} inert={away} style={{ '--n': tabs.length } as React.CSSProperties}>
      <nav className="glass glass-tabs" aria-label={label} inert={small}>
        <div
          ref={row}
          className="glass-row"
          onPointerDown={(event) => { if (event.isPrimary && event.button === 0) lens.current!.down(event); }}
          onPointerMove={(event) => lens.current!.move(event)}
          onPointerUp={(event) => { const place = lens.current!.up(event, false); if (place !== null) choose(place); }}
          onPointerCancel={(event) => void lens.current!.up(event, true)}
        >
          <i className="glass-lens" aria-hidden="true" />
          {tabs.map(({ id, label: name, icon }, place) => (
            <button key={id} type="button" className="glass-tab" aria-current={id === current ? 'page' : undefined} onClick={(event) => { if (event.timeStamp - lens.current!.left < CLICK_MS) return; lens.current!.go(place); choose(place); }}>
              <Icon name={icon} />
              <span>{name}</span>
            </button>
          ))}
        </div>
      </nav>
      {/* All that is left of it while somebody reads on. */}
      <button type="button" className="glass glass-round glass-mini" aria-label={now.label} inert={!small} onClick={() => setSmall(false)}><Icon name={now.icon} /></button>
      {action && <button type="button" className="glass glass-round glass-make" aria-label={action.label} onClick={action.run}><Icon name={action.icon} /></button>}
    </div>
  );
}
