// A board, shown to a reader: all of it, as large as the text is wide at most,
// and what runs on it can be used. Nothing on it can be moved here. It can be
// brought nearer (Control or Command and the wheel, two fingers), dragged about,
// and opened over the whole window. A finger that goes down the page goes on.

import { Graph } from '@antv/x6';

import INTER from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2' with { type: 'dataurl' };
// By its file: the library gives no name for it.
import AVOID from '../../../node_modules/libavoid-js/dist/libavoid.wasm' with { type: 'dataurl' };
import ASTRYX from '@astryxdesign/core/astryx.css' with { type: 'text' };
import PARTS from '../../ui/src/parts.css' with { type: 'text' };
import TOKENS from '../../ui/src/tokens.css' with { type: 'text' };
import { iconMarkup, type IconName } from '../../ui/src/icons.tsx';
import { boardChanges, wordChanges } from '../src/board-changes.ts';
import { around, astryxCss, BOARD_CSS, draw, letters, shapes } from '../src/board-draw.ts';
import { boardFrom, type Board, type Item, type Node } from '../src/board.ts';
import { loadWays } from '../src/board-ways.ts';
import { CHINESE, SANDBOX } from '../src/room.ts';

/** How far one press of an arrow goes. */
const STEP = 80;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const;
/** How long what is held waits for its letters. */
const PATIENCE = 4000;
// Said before the page has loaded: this one says itself when it has drawn, and one that
// only measures is not asked how tall it is before that (frame.ts).
let drawn = () => {};
(window as unknown as { __draws?: Promise<void> }).__draws = new Promise((done) => { drawn = done; });

const { __board: board, __pages: pages = {}, __chinese: askForChinese } = window as unknown as { __board: Board; __pages?: Record<string, string>; /** Asks for the sheet of the site's Chinese letters where the computer has none (core/src/server/widgets.ts). */ __chinese?: () => void };
const root = document.documentElement;
const MARGIN = 16;
/** No nearer than so many times the size it was drawn at. */
const CLOSEST = 2.5;
/** Until then it is a press. */
const SLACK = 5;
const address = new URLSearchParams(location.hash.slice(1));
const measuring = address.has('measure');
/** It has the window to itself: opened from the text, or by its address. */
const large = address.has('large') || (parent === window && !measuring);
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

const style = document.createElement('style');
// The interface's own colours, letters and parts, which a frame of its own has none of.
const MARK_CSS = [
  // What is not as it was, while somebody looks at what was changed: outlines and words over the board, as large however small it is shown.
  // Over the board and no larger than it: brought nearer, what is said goes with it.
  '.ink-over{position:absolute;inset:0;overflow:hidden;pointer-events:none}',
  '.ink-differs{position:absolute;pointer-events:none;border:2px solid var(--mark);border-radius:var(--radius-s)}',
  '[data-change=added]{--mark:var(--added)}[data-change=changed]{--mark:var(--yellow)}[data-change=removed]{--mark:var(--danger)}',
  '.ink-differs:is([data-change=removed],.ink-before){border-style:dashed}.ink-before{border-width:1px}',
  '.ink-words-was{position:absolute;display:flex;flex-direction:column;align-items:flex-start;padding:0 var(--space-1);border:var(--hair) solid var(--mark);border-radius:var(--radius-xs);background:var(--raise);font:var(--font-note);line-height:16px}',
  '.ink-words-was>*{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
  '.ink-words-was del{color:var(--ink-3);text-decoration:line-through}',
  '.ink-words-was ins{color:var(--ink);background:var(--added-soft);text-decoration:none}',
  '.inkboard [data-gone]{opacity:.45;text-decoration:line-through}',
  '.inkboard .ink-line[data-change]{stroke:var(--mark);stroke-width:2.5}.inkboard .ink-line[data-change=removed]{stroke-dasharray:6 4}',
].join('\n');

style.textContent = `${TOKENS}\n${PARTS}\n.inkboard .x6-graph{touch-action:auto}\n@font-face{font-family:'Inter Variable';src:url(${INTER}) format('woff2');font-weight:100 900}\n${astryxCss(ASTRYX, '.inkboard')}\n${BOARD_CSS}\n${VIEW_CSS}\n${MARK_CSS}`;
if (large) root.dataset.large = '';
document.head.append(style);
const box = document.querySelector<HTMLElement>('.inkboard')!;

const frames = new Set<HTMLIFrameElement>();
const theme = (frame: HTMLIFrameElement) => frame.contentWindow?.postMessage({ type: 'inkstone-widget', theme: root.dataset.theme }, '*');
const fill = (place: HTMLElement, item: Node) => {
  // One that is not there any more has no page here: what it was called is all that can be said of it.
  if (!Object.hasOwn(pages, item.id)) {
    const name = document.createElement('p');
    name.className = 'ink-text';
    name.textContent = item.text ?? '';
    place.append(name);
    return;
  }
  const frame = document.createElement('iframe');
  // As a widget in a text is let: its links open in a window of their own.
  frame.setAttribute('sandbox', SANDBOX);
  frame.title = item.text ?? '';
  frame.srcdoc = pages[item.id]!;
  frames.add(frame);
  place.append(frame);
};
shapes({ parts: board.parts, fill });
// What runs on it says when it can be told whether to be light or dark.
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; is?: string } | null>) => {
  const from = [...frames].find((frame) => frame.contentWindow === source);
  if (from && data?.type === 'inkstone-widget' && data.is === 'here') theme(from);
});

// What the page around says before the board is drawn, which waits for the letters, is kept until then.
/** The last that was asked, and whether it can put the board over its whole window (host.ts). */
let asked: unknown;
let hosted = false;
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; held?: unknown; opens?: boolean } | null>) => {
  if (source !== parent || data?.type !== 'inkstone-widget') return;
  if (data.held !== undefined) asked = data.held;
  if (data.opens) hosted = true;
});

const canvas = document.createElement('div');
box.append(canvas);
const graph = new Graph({ container: canvas, async: false, interacting: false, preventDefaultBlankAction: false, preventDefaultMouseDown: false, preventDefaultContextMenu: false });
let sheet: Promise<unknown> | undefined;
/** The letters of these words, with the sheet of the Chinese ones first, where they need it and it is asked for. */
const lettersOf = async (written: string) => {
  if (CHINESE.test(written)) {
    await (sheet ??= new Promise((done) => {
      askForChinese?.();
      const link = document.head.querySelector('link[href$="/face-han.css"]');
      if (link) for (const name of ['load', 'error']) link.addEventListener(name, done); else done(undefined);
    }));
  }
  await letters(written);
};
/** Every word that is drawn of a board: those of its things, and those that stand in the parts they are of. */
const wordsOf = ({ items, parts }: Board) => items.map(({ kind, text = '' }) => `${text}${parts?.[kind]?.html ?? ''}`).join('');
/**
 * Waits for the letters, but not for ever: what is measured only to be kept waits
 * until they are there, and is given up on by the page around. Gives what is still
 * to be waited for, to draw again once it is there, or nothing. Held in an object:
 * a promise given by itself would be waited for.
 */
const soon = async (written: string): Promise<{ come: Promise<void> } | null> => {
  const come = lettersOf(written);
  if (measuring) { await come; return null; }
  return await Promise.race([come.then(() => null), new Promise<{ come: Promise<void> }>((done) => { setTimeout(() => done({ come }), PATIENCE); })]);
};
void (async () => {
  // The words are measured to be broken into lines, so the letters have to be here first.
  const late = await soon(wordsOf(board));
  // What finds the ways of the lines, out of the page itself. Without it they go as X6 finds them.
  // To Bun's types a .wasm is a module; here it is its bytes in words.
  const engine = AVOID as unknown as string;
  await loadWays(Uint8Array.from(atob(engine.slice(engine.indexOf(',') + 1)), (letter) => letter.charCodeAt(0))).catch((error: unknown) => console.warn(error));
  /** What is drawn: what is on the board, and under it what is not any more. */
  let { items, parts } = board;
  /** The board as it was, while what was changed since is looked at. */
  let earlier: Board | null = null;
  const over = document.createElement('div');
  over.className = 'ink-over';
  box.append(over);

  /** Says on the picture what of it is not as it was. */
  function mark() {
    over.replaceChildren();
    /** Brought nearer than where all of it is in sight. */
    const near = view.s > view.all * 1.001;
    if (!near) box.style.paddingBottom = '';
    if (!earlier) return;
    const changes = boardChanges(earlier, board);
    const now = new Map(board.items.map((item) => [item.id, item]));
    const lies = (cell: string) => graph.localToGraph(graph.getCellById(cell).getBBox());
    let low = 0;
    /** Where words stand already, so that none lies over another. */
    const said: DOMRect[] = [];
    const outline = (change: string, at: { x: number; y: number; width: number; height: number }, id: string, before = false) => {
      const one = document.createElement('div');
      one.className = before ? 'ink-differs ink-before' : 'ink-differs';
      Object.assign(one.dataset, { change, id });
      Object.assign(one.style, { left: `${at.x - 2}px`, top: `${at.y - 2}px`, width: `${at.width}px`, height: `${at.height}px` });
      over.append(one);
    };
    const words = (change: string, x: number, y: number, wide: number, id: string, { gone, come }: { gone: string[]; come: string[] }) => {
      if (!gone.length && !come.length) return;
      const list = document.createElement('div');
      list.className = 'ink-words-was';
      Object.assign(list.dataset, { change, id });
      for (const [tag, lines] of [['del', gone], ['ins', come]] as const) {
        for (const line of lines) {
          const one = document.createElement(tag);
          one.textContent = line;
          list.append(one);
        }
      }
      const width = Math.min(innerWidth, Math.max(wide, 180));
      Object.assign(list.style, { maxWidth: `${width}px`, top: `${y}px` });
      over.append(list);
      // Nearer, it stays by its thing, also where that is out of sight.
      list.style.left = `${near ? x : Math.max(0, Math.min(x, innerWidth - list.offsetWidth))}px`;
      let at = list.getBoundingClientRect();
      // One after another down the page, past those it would lie on.
      for (let under = said.find((other) => other.left < at.right && other.right > at.left && other.top < at.bottom && other.bottom > at.top); under; under = said.find((other) => other.left < at.right && other.right > at.left && other.top < at.bottom && other.bottom > at.top)) {
        list.style.top = `${parseFloat(list.style.top) + under.bottom - at.top + 1}px`;
        at = list.getBoundingClientRect();
      }
      said.push(at);
      low = Math.max(low, parseFloat(list.style.top) + list.offsetHeight);
    };
    const one = (change: 'added' | 'changed' | 'removed', item: Item, was?: Item) => {
      const cell = graph.getCellById(item.id);
      const view = cell && graph.findViewByCell(cell);
      if (!view) return;
      // Of a thing that is gone, its words stand on it, unless something else now lies over them.
      const changed = was ? wordChanges(was.text, item.text) : null;
      if (cell.isEdge()) {
        cell.attr('line/data-change', change);
        const middle = graph.localToGraph((view as unknown as { getPointAtRatio: (ratio: number) => { x: number; y: number } }).getPointAtRatio(0.5));
        const said = changed ?? (change === 'removed' && item.text ? { gone: [item.text], come: [] } : null);
        if (said) words(change, middle.x, middle.y + 8, 180, item.id, said);
        return;
      }
      const at = lies(item.id);
      outline(change, at, item.id);
      if (change === 'removed') {
        view.container.setAttribute('data-gone', '');
        const covered = board.items.some((other) => other.kind !== 'line' && other.kind !== 'frame' && graph.getCellById(other.id).getBBox().isIntersectWithRect(cell.getBBox()));
        if (covered) words(change, at.x, at.y + at.height, at.width, item.id, wordChanges(item.text));
        return;
      }
      if (!was || was.kind === 'line') return;
      const [before, after] = [was as Node, item as Node];
      if (Math.abs(before.x - after.x) >= 1 || Math.abs(before.y - after.y) >= 1) {
        const from = graph.localToGraph({ x: before.x, y: before.y });
        outline(change, { x: from.x, y: from.y, width: before.w * graph.zoom(), height: before.h * graph.zoom() }, item.id, true);
      }
      words(change, at.x, at.y + at.height, at.width, item.id, changed!);
    };
    for (const item of changes.removed) one('removed', item);
    for (const id of changes.added) one('added', now.get(id)!);
    for (const was of changes.changed) one('changed', now.get(was.id)!, was);
    // Nearer, or with the window to itself, the frame keeps the height it has.
    if (near || large) return;
    const spare = Math.ceil(low - graph.container.clientHeight);
    if (spare > 0) box.style.paddingBottom = `${spare}px`;
    // Said outright: the page around may have given its frame another height since this one last grew, and nothing here tells it then.
    parent.postMessage({ type: 'inkstone-widget', is: 'size', height: Math.ceil(document.body.getBoundingClientRect().height), active: true }, '*');
  }

  /** How far what is drawn reaches. */
  let all = { x: 0, y: 0, width: 0, height: 0 };
  function measure() {
    // Where the things are, and also where the lines go around them and their words stand.
    const [things, drawn] = [around(items, parts), graph.getContentArea({ useCellGeometry: false })];
    const [left, top] = [Math.min(things.x, drawn.x), Math.min(things.y, drawn.y)];
    // With the window to itself nothing grows for what is said under the lowest, so room is left for it.
    const under = earlier && large ? 48 : 0;
    all = { x: left, y: top, width: Math.max(things.x + things.width, drawn.x + drawn.width) - left, height: Math.max(things.y + things.height, drawn.y + drawn.height) - top + under };
  }
  /** The room it is shown in, the size at which all of it is in it, and where it now is. */
  const view = { width: 0, height: 0, all: 1, s: 1, x: 0, y: 0 };
  /** Along one side: in the middle where it all fits, else never further than to its own edge. */
  const held = (at: number, from: number, size: number, room: number) => (size * view.s <= room - MARGIN * 2 + 1
    ? (room - size * view.s) / 2 - from * view.s
    : Math.min(MARGIN - from * view.s, Math.max(room - MARGIN - (from + size) * view.s, at)));
  let nearness: HTMLButtonElement | null = null;
  /** The buttons at the foot of a window it has to itself. */
  let zooms: HTMLDivElement | null = null;
  function place() {
    view.x = held(view.x, all.x, all.width, view.width);
    view.y = held(view.y, all.y, all.height, view.height);
    graph.zoomTo(view.s);
    graph.translate(view.x, view.y);
    const near = view.s > view.all * 1.001;
    box.toggleAttribute('data-near', near && !large);
    if (nearness) {
      nearness.textContent = `${Math.round(view.s * 100)}%`;
      nearness.hidden = !near && !large;
    }
    // What is said of a change goes where its thing goes.
    mark();
  }
  /** All of it in sight: made smaller where it is wider than the room, and in a text never larger. */
  function fit() {
    view.width = innerWidth;
    const across = (view.width - MARGIN * 2) / Math.max(1, all.width);
    // What lay under the buttons would not be seen, so the room ends above them.
    const room = zooms?.getBoundingClientRect().top ?? innerHeight;
    view.all = large ? Math.min(CLOSEST, across, (room - MARGIN * 2) / Math.max(1, all.height)) : Math.min(1, across);
    view.height = large ? room : Math.ceil(all.height * view.all + MARGIN * 2);
    view.s = view.all;
    // Brought nearer, it goes on down behind them.
    graph.resize(view.width, large ? innerHeight : view.height);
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

  const tell = (is: string) => parent.postMessage({ type: 'inkstone-widget', is }, '*');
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

  function show() {
    const removed = earlier ? boardChanges(earlier, board).removed : [];
    const known = { ...earlier?.parts, ...board.parts };
    // What went is drawn by what it was a part of then, also where that has been written anew for those that are there.
    const gone = removed.map((item): Item => {
      const then = earlier?.parts?.[item.kind];
      if (!then || then.html === known[item.kind]!.html) return item;
      // No part of anybody's own has a blank in its name.
      const kind = `${item.kind} then`;
      known[kind] = then;
      return { ...item, kind } as Item;
    });
    items = [...gone, ...board.items];
    parts = known;
    frames.clear();
    shapes({ parts, fill });
    draw(graph, items);
    measure();
    fit();
  }
  show();
  // Drawing again measures anew.
  void late?.come.then(show);
  // The page around asks what is not as it was in an earlier one, or takes that back.
  let asks = 0;
  const ask = async (code: unknown) => {
    const turn = (asks += 1);
    let next: Board | null;
    try { next = typeof code === 'string' ? boardFrom(code) : null; } catch { next = null; }
    // What went is drawn too, and measured: its letters have to be here first, as for the first drawing, but not for ever.
    const written = next ? wordsOf(next) : '';
    const slow = CHINESE.test(written) ? await soon(written) : null;
    // What was asked meanwhile holds.
    if (turn !== asks) return;
    earlier = next;
    show();
    void slow?.come.then(() => { if (turn === asks) show(); });
  };
  addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; held?: unknown } | null>) => {
    if (source === parent && data?.type === 'inkstone-widget' && data.held !== undefined) void ask(data.held);
  });
  // It may have been said before the letters had come.
  if (asked !== undefined) await ask(asked);
  // Now it is there to be seen, with what is marked on it.
  if (!measuring) parent.postMessage({ type: 'inkstone-widget', is: 'drawn', board: true }, '*');
  let [wide, high] = [innerWidth, innerHeight];
  const again = () => {
    if (innerWidth === wide && (!large || innerHeight === high)) return;
    [wide, high] = [innerWidth, innerHeight];
    fit();
  };
  addEventListener('resize', again);
  // One that is only looked at, to know how tall it is at each width, is told of no new size by a browser.
  if (measuring) setInterval(again, 4);
  drawn();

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
})();
