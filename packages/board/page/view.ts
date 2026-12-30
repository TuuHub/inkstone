// How a board is looked at by a reader: brought nearer (Control or Command and
// the wheel, two fingers), dragged about, and opened over the whole window. A
// finger that goes down the page goes on. It is the same whether the board is
// drawn here (board.ts) or was drawn before (drawn.ts), so it knows of neither.

import INTER from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2' with { type: 'dataurl' };
import PARTS from '../../ui/src/parts.css' with { type: 'text' };
import TOKENS from '../../ui/src/tokens.css' with { type: 'text' };
import { iconMarkup, type IconName } from '../../ui/src/icons.tsx';
import type { Reach } from '../src/drawn.ts';
import { CHINESE, SANDBOX } from '../src/room.ts';

/** How far one press of an arrow goes. */
const STEP = 80;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;
export const root = document.documentElement;
const MARGIN = 16;
/** No nearer than so many times the size it was drawn at. */
const CLOSEST = 2.5;
/** Until then it is a press. */
const SLACK = 5;
const address = new URLSearchParams(location.hash.slice(1));
export const measuring = address.has('measure');
/** It has the window to itself: opened from the text, or by its address. */
export const large = address.has('large') || (parent === window && !measuring);
/** In an editor it is only looked at here, and what it is changed on is opened from there. */
const still = address.has('still');

/** The words on its buttons, out of the interface's own (build.ts). */
declare const __SAID__: Record<string, Record<string, string>> | undefined;
const tongue = (address.get('lang') ?? navigator.language).split('-')[0]!;
const said = (words: string): string => (typeof __SAID__ === 'undefined' ? undefined : __SAID__[tongue]?.[words]) ?? words;

/** What is over the drawing: a few buttons, and how they lie on it. */
const VIEW_CSS = [
  '.inkboard{position:relative;touch-action:pan-x pan-y}.inkboard[data-near]{touch-action:pan-y;cursor:grab;user-select:none;-webkit-user-select:none}',
  'html[data-large]{background:var(--page)}html[data-large] .inkboard{overflow:hidden;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}',
  '.inkboard[data-opens]:not([data-near]){cursor:zoom-in}',
  '.ink-view{position:fixed;display:flex;gap:var(--space-half);padding:var(--space-1);border-radius:var(--radius-s);background:var(--raise);box-shadow:var(--shadow);font-variant-numeric:tabular-nums}',
  '.ink-view .button{min-width:var(--h);cursor:pointer}.ink-view [hidden]{display:none}',
  '.ink-view .icon{width:var(--icon);height:var(--icon);fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}',
  // In a text it keeps to the margin, off what is drawn: a press anywhere opens the board too.
  'html:not([data-large]) .ink-at{--h:var(--size-s);top:0;right:0;padding:var(--space-half)}',
  'html[data-large] .ink-at{top:var(--space-2);right:var(--space-2)}.ink-zoom{right:var(--space-3);bottom:var(--space-3)}',
  // Under a mouse it is out of the way until wanted. A finger has no way to ask for it.
  '@media (hover:hover){html:not([data-large]) .ink-at{opacity:0}html:not([data-large]):hover .ink-at,.ink-at:focus-within,.inkboard[data-near] .ink-at{opacity:1}}',
  '@media print{.ink-view{display:none}}',
].join('\n');

/** The interface's own colours, letters and parts, which a frame of its own has none of, and what else is said. */
export function dress(...more: string[]): void {
  const style = document.createElement('style');
  style.textContent = [TOKENS, PARTS, '.inkboard .x6-graph{touch-action:auto}', `@font-face{font-family:'Inter Variable';src:url(${INTER}) format('woff2');font-weight:100 900}`, ...more, VIEW_CSS].join('\n');
  if (large) root.dataset.large = '';
  document.head.append(style);
}

export const frames = new Set<HTMLIFrameElement>();
const theme = (frame: HTMLIFrameElement) => frame.contentWindow?.postMessage({ type: 'inkstone-widget', theme: root.dataset.theme }, '*');
/** Puts what runs into its place on the board. */
export const run = (place: HTMLElement, page: string, title: string) => {
  const frame = document.createElement('iframe');
  // As a widget in a text is let: its links open in a window of their own.
  frame.setAttribute('sandbox', SANDBOX);
  frame.title = title;
  frame.srcdoc = page;
  frames.add(frame);
  place.append(frame);
};
// What runs on it says when it can be told whether to be light or dark.
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; is?: string } | null>) => {
  const from = [...frames].find((frame) => frame.contentWindow === source);
  if (from && data?.type === 'inkstone-widget' && data.is === 'here') theme(from);
});

/** Whether the page around can put the board over its whole window (host.ts). It may say so before the board is there. */
let hosted = false;
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; opens?: boolean } | null>) => {
  if (source === parent && data?.type === 'inkstone-widget' && data.opens) hosted = true;
});

let sheet: Promise<unknown> | undefined;
/** The sheet of the Chinese letters, where these words need it and the page asks for it: where the computer has none (core/src/server/widgets.ts). */
export const chinese = async (written: string): Promise<void> => {
  if (!CHINESE.test(written)) return;
  await (sheet ??= new Promise((done) => {
    (window as unknown as { __chinese?: () => void }).__chinese?.();
    const link = document.head.querySelector('link[href$="/face-han.css"]');
    if (link) for (const name of ['load', 'error']) link.addEventListener(name, done); else done(undefined);
  }));
};

export const tell = (is: string, more: object = {}) => parent.postMessage({ type: 'inkstone-widget', is, ...more }, '*');

/** What is looked at. */
export interface Drawing {
  /** How far it reaches. */
  all: () => Reach;
  size: (width: number, height: number) => void;
  put: (s: number, x: number, y: number) => void;
}
export interface View { width: number; height: number; all: number; s: number; x: number; y: number }

/** `placed`: told each time it lies elsewhere. */
export function look(box: HTMLElement, drawing: Drawing, placed: (view: View) => void = () => undefined): { fit: () => void; ready: () => void } {
  /** The room it is shown in, the size at which all of it is in it, and where it now is. */
  const view: View = { width: 0, height: 0, all: 1, s: 1, x: 0, y: 0 };
  /** Along one side: in the middle where it all fits, else never further than to its own edge. */
  const held = (at: number, from: number, size: number, room: number) => (size * view.s <= room - MARGIN * 2 + 1
    ? (room - size * view.s) / 2 - from * view.s
    : Math.min(MARGIN - from * view.s, Math.max(room - MARGIN - (from + size) * view.s, at)));
  let nearness: HTMLButtonElement | null = null;
  /** The buttons at the foot of a window it has to itself. */
  let zooms: HTMLDivElement | null = null;
  function place() {
    const all = drawing.all();
    view.x = held(view.x, all.x, all.width, view.width);
    view.y = held(view.y, all.y, all.height, view.height);
    drawing.put(view.s, view.x, view.y);
    const near = view.s > view.all * 1.001;
    box.toggleAttribute('data-near', near && !large);
    if (nearness) {
      nearness.textContent = `${Math.round(view.s * 100)}%`;
      nearness.hidden = !near && !large;
    }
    placed(view);
  }
  /** All of it in sight: made smaller where it is wider than the room, and in a text never larger. */
  function fit() {
    const all = drawing.all();
    view.width = innerWidth;
    const across = (view.width - MARGIN * 2) / Math.max(1, all.width);
    // What lay under the buttons would not be seen, so the room ends above them.
    const room = zooms?.getBoundingClientRect().top ?? innerHeight;
    view.all = large ? Math.min(CLOSEST, across, (room - MARGIN * 2) / Math.max(1, all.height)) : Math.min(1, across);
    view.height = large ? room : Math.ceil(all.height * view.all + MARGIN * 2);
    view.s = view.all;
    // Brought nearer, it goes on down behind them.
    drawing.size(view.width, large ? innerHeight : view.height);
    place();
  }
  /** Nearer or further, with what is at this point staying there. */
  function zoom(by: number, px = view.width / 2, py = view.height / 2) {
    const s = Math.min(Math.max(CLOSEST, view.all), Math.max(view.all, view.s * by));
    view.x = px - (px - view.x) * (s / view.s);
    view.y = py - (py - view.y) * (s / view.s);
    view.s = s;
    place();
  }
  function move(dx: number, dy: number) {
    view.x += dx;
    view.y += dy;
    place();
  }

  const open = () => {
    if (hosted) tell('large');
    else window.open(`${location.href.split('#')[0]}#large`, '_blank', 'noopener');
  };
  const bar = (place: string) => {
    const made = document.createElement('div');
    made.className = `ink-view ${place}`;
    box.append(made);
    return made;
  };
  const button = (into: HTMLElement, label: string, face: IconName | string, run: () => void) => {
    const made = document.createElement('button');
    made.type = 'button';
    made.className = `button${face.length > 1 ? ' button-icon' : ''}`;
    made.setAttribute('aria-label', said(label));
    made.title = said(label);
    if (face.length > 1) made.innerHTML = iconMarkup(face as IconName);
    else made.textContent = face;
    made.addEventListener('click', run);
    into.append(made);
    return made;
  };
  if (!measuring && !still && large) {
    zooms = bar('ink-zoom');
    button(zooms, 'Smaller', '−', () => zoom(0.8));
    nearness = button(zooms, 'Fit the window', '%', fit);
    button(zooms, 'Larger', '+', () => zoom(1.25));
    if (parent !== window) button(bar('ink-at'), 'Close', 'close', () => tell('close'));
  } else if (!measuring && !still) {
    const at = bar('ink-at');
    nearness = button(at, 'Fit the window', '%', fit);
    button(at, 'Open large', 'expand', open);
    box.dataset.opens = '';
  }

  /** Once it is drawn: from now on it goes with its window, and with whoever takes hold of it. */
  const ready = () => {
    let [wide, high] = [innerWidth, innerHeight];
    const again = () => {
      if (innerWidth === wide && (!large || innerHeight === high)) return;
      [wide, high] = [innerWidth, innerHeight];
      fit();
    };
    addEventListener('resize', again);
    // One that is only looked at, to know how tall it is at each width, is told of no new size by a browser.
    if (measuring) setInterval(again, 4);

    if (!measuring && !still) {
      /** The fingers, or the mouse, that are down on it, and where each is. */
      const down = new Map<number, { x: number; y: number }>();
      /** Where the first came down, and whether it has gone anywhere since. */
      let from = { x: 0, y: 0 };
      let gone = false;
      const spread = () => {
        const [a, b] = [...down.values()] as [{ x: number; y: number }, { x: number; y: number }];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) };
      };
      box.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || (event.target as Element).closest('.ink-view')) return;
        // One that was let go of elsewhere without a word.
        if (event.isPrimary) down.clear();
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (down.size === 1) { from = { x: event.clientX, y: event.clientY }; gone = false; } else gone = true;
      });
      box.addEventListener('pointermove', (event) => {
        const was = down.get(event.pointerId);
        if (!was) return;
        const before = down.size === 2 ? spread() : null;
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (before) {
          const now = spread();
          move(now.x - before.x, now.y - before.y);
          if (before.apart > 0) zoom(now.apart / before.apart, now.x, now.y);
          return;
        }
        if (!gone && Math.hypot(event.clientX - from.x, event.clientY - from.y) < SLACK) return;
        if (!gone) box.setPointerCapture(event.pointerId);
        gone = true;
        // In a text, what a finger does downwards is the page's.
        move(event.clientX - was.x, large || event.pointerType !== 'touch' ? event.clientY - was.y : 0);
      });
      const up = (event: PointerEvent) => { down.delete(event.pointerId); };
      box.addEventListener('pointerup', up);
      box.addEventListener('pointercancel', up);
      // Two fingers are its own, wherever they go.
      box.addEventListener('touchmove', (event) => { if (event.touches.length > 1) event.preventDefault(); }, { passive: false });
      box.addEventListener('wheel', (event) => {
        const near = event.ctrlKey || event.metaKey;
        // In a text the wheel alone goes on down the page.
        if (!near && !large) return;
        event.preventDefault();
        if (near) zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.004), event.clientX, event.clientY);
        else move(-event.deltaX, -event.deltaY);
      }, { passive: false });
      // Two fingers on the trackpad of a Mac, as Safari tells it.
      let pinched = 1;
      addEventListener('gesturestart', (event) => { event.preventDefault(); pinched = 1; });
      addEventListener('gesturechange', (event) => {
        event.preventDefault();
        const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
        // Fingers on a screen are followed above.
        if (!down.size) zoom(scale / pinched, clientX, clientY);
        pinched = scale;
      });
      box.addEventListener('click', (event) => {
        if (!large && !gone && !(event.target as Element).closest('a, .ink-view')) open();
      });
      box.addEventListener('dblclick', (event) => {
        if (!large || (event.target as Element).closest('.ink-view')) return;
        if (view.s > view.all * 1.001) fit();
        else zoom(Math.max(2, 1 / view.s), event.clientX, event.clientY);
      });
      addEventListener('keydown', (event: KeyboardEvent) => {
        if (!large) return;
        if (event.key === 'Escape') tell('close');
        // With the window to itself an arrow goes to what lies that way. With a key held it is the browser's.
        const way = Object.hasOwn(ARROWS, event.key) && !event.altKey && !event.ctrlKey && !event.metaKey ? ARROWS[event.key as keyof typeof ARROWS] : null;
        if (!way) return;
        event.preventDefault();
        move(-way[0] * STEP, -way[1] * STEP);
      });
    }
    const light = () => { for (const frame of frames) theme(frame); };
    light();
    new MutationObserver(light).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  };
  return { fit, ready };
}
