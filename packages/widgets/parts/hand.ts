// Takes hold of what a widget draws: choose a thing, move it, size it, write in
// it, colour it, take it away, add a box. Loaded into the frame only while
// somebody changes it. The page around has the buttons, and they speak like this:
//
//   frame   { type, is: 'ready', width }      drawn and held still, and how wide it is
//           { type, is: 'state', changes, lost, picked, undo, redo }
//           { type, is: 'held', on }          something is being moved, or let go
//           { type, is: 'pan', dx, dy }       the ground was dragged
//           { type, is: 'wheel', dx, dy, zoom, x, y }
//           { type, is: 'save' }              the keys for saving were pressed in here
//   page    { type, do: 'undo' | 'redo' | 'delete' | 'out' | 'reset' }
//           { type, do: 'zoom', value }       how large the frame is shown
//           { type, do: 'color', what: 'fill' | 'ink', value }
//           { type, do: 'add', kind: 'text' | 'box' | 'arrow', text }

import { asChanges, LONGEST, type Change } from '../src/changes.ts';
import { lay } from './lay.ts';

const TALK = 'inkstone-hand';
/** Time for a widget to draw itself before it is held still. */
const SETTLE = 800;
type Drawn = HTMLElement | SVGElement;
type Box = Extract<Change, { op: 'box' }>;
type Added = Extract<Change, { op: 'add' }>;
/** Where and how large one of the two was before this movement. */
type Was = { x: number; y: number; dx: number; dy: number; w?: number; h?: number; sx?: number; sy?: number };

const laid = lay();
laid.hold();

// --- Its clock -------------------------------------------------------------------------------------

const real = window.requestAnimationFrame.bind(window);
let frozen = false;
const held: FrameRequestCallback[] = [];
window.requestAnimationFrame = (callback) => (frozen ? (held.push(callback), 0) : real((time) => { if (frozen) held.push(callback); else callback(time); }));
/** Held still for as long as it is changed. */
function freeze() {
  frozen = true;
  for (const animation of document.getAnimations()) {
    // What ends is shown at its end; what goes round stands still.
    if (animation.effect?.getComputedTiming().iterations === Infinity) animation.pause();
    else try { animation.finish(); } catch { /* has no end to go to */ }
  }
}

// --- What lies over the widget ----------------------------------------------------------------------

const layer = document.createElement('div');
layer.style.cssText = 'position:fixed;inset:0;z-index:2147483000;touch-action:none;user-select:none;-webkit-user-select:none';
/** How many of its pixels are one on the screen. What is held by is as large there at any zoom. */
let fine = 1;
const px = (n: number) => `calc(${n}px * var(--z, 1))`;
const BLUE = '#2f80ed';
const lain = (css: string) => Object.assign(document.createElement('div'), { style: `position:absolute;display:none;${css}` });
/** Around what is held, with a handle at each corner and side. */
const proxy = lain(`cursor:move;outline:${px(1.5)} solid ${BLUE}`);
const knob = `position:absolute;width:${px(9)};height:${px(9)};margin:${px(-5.5)};box-sizing:content-box;border:${px(1)} solid ${BLUE};background:#fff;`;
for (const edge of ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']) {
  const handle = document.createElement('div');
  handle.dataset.edge = edge;
  handle.style.cssText = `${knob}border-radius:${px(2)};cursor:${edge}-resize;`
    + `left:${edge.includes('w') ? 0 : edge.includes('e') ? 100 : 50}%;top:${edge.includes('n') ? 0 : edge.includes('s') ? 100 : 50}%`;
  proxy.append(handle);
}
/** Where what is held lines up with something. */
const guides = [lain(`top:0;bottom:0;width:0;border-left:${px(1)} dashed #e0457b`), lain(`left:0;right:0;height:0;border-top:${px(1)} dashed #e0457b`)] as const;
/** The two ends of an arrow that is held. */
const ends = [0, 1].map((end) => {
  const dot = lain(`${knob}border-radius:50%;cursor:crosshair`);
  dot.dataset.end = String(end);
  return dot;
});
layer.append(proxy, ...guides, ...ends);
document.documentElement.append(layer);

let selected: Drawn | null = null;
let history: string[] = [];
let ahead: string[] = [];
let serial = 0;

const root = () => document.body.querySelector<HTMLElement>(':scope > *:not(script):not(style)') ?? document.body;
const addedKey = (element: Element | null) => (element as HTMLElement | null)?.dataset?.inkstoneAdd;
const addedOf = (element: Element) => laid.list.find((one): one is Added => one.op === 'add' && one.key === addedKey(element));
/** What is being given a colour, for as long as nothing else is done. */
let colouring: { of: Drawn; what: string } | null = null;
const remember = () => { history.push(JSON.stringify(laid.list)); ahead = []; colouring = null; };
const say = (what: Record<string, unknown>) => parent.postMessage({ type: TALK, ...what }, '*');
const isArrow = (element: Element) => addedOf(element)?.kind === 'arrow';
const round = (value: number) => Math.round(value * 10) / 10;

// --- Choosing -----------------------------------------------------------------------------------------

const opened = document.createElement('style');
opened.textContent = '*{pointer-events:auto!important}';
const clear = (color: string) => !color || color === 'none' || color === 'transparent' || /rgba\([^)]*,\s*0\)$/u.test(color);
function seen(element: Element): element is Drawn {
  if (element === document.body || element === document.documentElement || layer.contains(element) || element.localName === 'svg') return false;
  // What holds all of it is no thing of its own. One paragraph that is all there is, is.
  if (element === root() && (element.id === 'root' || ![...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()))) return false;
  // What lies under nearly all of it is the ground it is drawn on.
  const size = element.getBoundingClientRect();
  if (size.width * size.height > innerWidth * innerHeight * 0.75) return false;
  for (let at: Element | null = element; at && at !== document.body; at = at.parentElement) {
    const look = getComputedStyle(at);
    if (look.visibility === 'hidden' || Number(look.opacity) === 0) return false;
  }
  if (element instanceof SVGGeometryElement) { const look = getComputedStyle(element); if (clear(look.fill) && clear(look.stroke)) return false; }
  return true;
}
const wordsAt = (element: Element, x: number, y: number) => [...element.childNodes].some((node) => {
  if (node.nodeType !== Node.TEXT_NODE || !(node as Text).data.trim()) return false;
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
});
/** Words under the pointer first, then what the page itself would answer to, then anything. */
function pick(x: number, y: number): Drawn | null {
  // An arrow is its line, not the room around it.
  for (const change of laid.list) {
    if (change.op !== 'add' || change.kind !== 'arrow') continue;
    const length = change.w * change.w + change.h * change.h || 1;
    const along = Math.min(1, Math.max(0, ((x - change.x) * change.w + (y - change.y) * change.h) / length));
    if (Math.hypot(x - change.x - along * change.w, y - change.y - along * change.h) <= 8 * fine) return laid.find(change);
  }
  layer.style.display = 'none';
  const natural = document.elementsFromPoint(x, y);
  document.head.append(opened);
  const all = document.elementsFromPoint(x, y);
  opened.remove();
  layer.style.display = '';
  for (const element of all) {
    if (!seen(element)) continue;
    if (wordsAt(element, x, y)) return element;
    // Not words hidden behind a solid thing.
    if (element instanceof HTMLElement && element.localName !== 'canvas' && !clear(getComputedStyle(element).backgroundColor)) break;
  }
  return natural.find(seen) ?? all.find(seen) ?? null;
}
/** Whether this is one thing to whoever looks at it: something small of a few parts, or a box with what stands in it. */
function whole(element: Element, of: DOMRect): boolean {
  if (element.childElementCount > 8) return false;
  const box = element.getBoundingClientRect();
  const share = (box.width * box.height) / (of.width * of.height);
  if (share <= 0.035) return true;
  if (share > 0.25) return false;
  if (element instanceof SVGElement) return element.localName === 'g' && element.childElementCount <= 4 && !element.querySelector(':scope > g > g');
  const look = getComputedStyle(element);
  return !clear(look.backgroundColor) || parseFloat(look.borderTopWidth) > 0;
}
/** A press takes all of it, box and words together. A second click goes into it. */
function card(element: Drawn | null): Drawn | null {
  if (!element || addedKey(element)) return element;
  const all = root().getBoundingClientRect();
  let at = element;
  for (let up = at.parentElement; up && up !== root() && up !== document.body && up.localName !== 'svg' && whole(up, all); up = up.parentElement) at = up;
  return at;
}

// --- The handles -----------------------------------------------------------------------------------------

/** What the held thing can line up with: edges and middles of what stands beside it. */
let lines: [number[], number[]] = [[], []];
function frame() {
  const arrow = selected?.isConnected ? addedOf(selected) : undefined;
  for (const [index, dot] of ends.entries()) {
    dot.style.display = arrow?.kind === 'arrow' ? 'block' : 'none';
    if (arrow) Object.assign(dot.style, { left: `${arrow.x + index * arrow.w}px`, top: `${arrow.y + index * arrow.h}px` });
  }
  if (!selected?.isConnected || arrow?.kind === 'arrow') return void (proxy.style.display = 'none');
  const box = selected.getBoundingClientRect();
  Object.assign(proxy.style, { display: 'block', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
}
function select(element: Drawn | null) {
  colouring = null;
  selected = element;
  lines = [[], []];
  if (element) {
    for (const other of [...(element.parentElement?.children ?? []), ...(element.parentElement?.parentElement?.children ?? [])].slice(0, 120)) {
      if (other === element || other.contains(element) || layer.contains(other)) continue;
      const box = other.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      lines[0].push(box.left, box.left + box.width / 2, box.right);
      lines[1].push(box.top, box.top + box.height / 2, box.bottom);
    }
  }
  frame();
  tell();
}
/** How far to the nearest line from the nearest of these, and shows that line. */
function snap(axis: 0 | 1, at: number[]): number {
  const near = 5 * fine;
  let [by, to] = [near + 1, 0];
  for (const line of lines[axis]) for (const one of at) if (Math.abs(line - one) < Math.abs(by)) [by, to] = [line - one, line];
  const found = Math.abs(by) <= near;
  guides[axis].style.display = found ? 'block' : 'none';
  if (found) guides[axis].style[axis ? 'top' : 'left'] = `${to}px`;
  return found ? by : 0;
}

/** The change of one kind for this thing, made when there is none. */
function changeFor<Kind extends Change>(element: Drawn, match: (one: Change) => one is Kind, make: () => Kind): Kind {
  let change = laid.list.find((one): one is Kind => match(one) && laid.find(one) === element);
  if (!change) {
    change = make();
    laid.list.push(change);
    laid.bind(change, element);
  }
  return change;
}
const signOf = (element: Drawn) => { laid.off(); return laid.sign(element); };
/** Screen pixels in the units of the thing's parent. */
function inParent(element: Drawn, dx: number, dy: number): [number, number] {
  const parent = element.parentNode as Element;
  if (parent instanceof SVGGraphicsElement) {
    const matrix = parent.getScreenCTM()!.inverse();
    return [matrix.a * dx + matrix.c * dy, matrix.b * dx + matrix.d * dy];
  }
  const wide = (parent as HTMLElement).offsetWidth;
  const scale = wide ? parent.getBoundingClientRect().width / wide : 1;
  return [dx / scale, dy / scale];
}

/** `size`: how large a thing of HTML was laid out when it was taken hold of. */
interface Going { rect: { left: number; top: number; width: number; height: number }; size: { w: number; h: number }; box?: Box; added?: Added; was?: string }
let going: Going | null = null;
function begin() {
  if (!selected) return;
  const { offsetWidth: w, offsetHeight: h } = selected as HTMLElement;
  going = { rect: selected.getBoundingClientRect(), size: { w, h } };
  say({ is: 'held', on: true });
}
/** The change is made by the first movement, so that a click alone leaves none. */
function take() {
  if (!going || going.was) return;
  remember();
  going.added = addedOf(selected!);
  if (!going.added) going.box = changeFor(selected!, (one): one is Box => one.op === 'box', () => ({ op: 'box', at: signOf(selected!), dx: 0, dy: 0 }));
  going.was = JSON.stringify(going.added ?? going.box);
}
function move(left: number, top: number) {
  if (!going || (!going.was && Math.hypot(left - going.rect.left, top - going.rect.top) < 1)) return;
  take();
  const was = JSON.parse(going.was!) as Was;
  const [across, down] = [left - going.rect.left, top - going.rect.top];
  if (going.added) Object.assign(going.added, { x: round(was.x + across), y: round(was.y + down) });
  else {
    const [dx, dy] = inParent(selected!, across, down);
    Object.assign(going.box!, { dx: round(was.dx + dx), dy: round(was.dy + dy) });
  }
  laid.apply();
}
function end() {
  if (!going) return;
  going = null;
  laid.apply();
  frame();
  tell();
  say({ is: 'held', on: false });
}
/** The thing follows the handles: by its whole, or by the sides that `edge` names. */
function resize(left: number, top: number, width: number, height: number) {
  take();
  const { added, box, rect, size } = going!;
  const was = JSON.parse(going!.was!) as Was;
  if (added) {
    Object.assign(added, { w: round(width), h: round(height), x: round(was.x + left - rect.left), y: round(was.y + top - rect.top) });
    return laid.apply();
  }
  const change = box!;
  const element = selected!;
  // A box of HTML is given another size and lays out what is in it anew. What is drawn is scaled.
  if (element instanceof HTMLElement && !getComputedStyle(element).display.startsWith('inline')) {
    Object.assign(change, { w: round((was.w ?? size.w) * (width / rect.width)), h: round((was.h ?? size.h) * (height / rect.height)) });
  } else {
    // A line that lies flat, or stands upright, has no size that way to be scaled.
    const scaled = (before = 1, to: number, from: number) => (from ? Math.round(before * (to / from) * 100) / 100 : before);
    Object.assign(change, { sx: scaled(was.sx, width, rect.width), sy: scaled(was.sy, height, rect.height) });
  }
  Object.assign(change, { dx: was.dx, dy: was.dy });
  laid.apply();
  // Put it where the handles are, whatever it grew from.
  const now = element.getBoundingClientRect();
  const [dx, dy] = inParent(element, left - now.left, top - now.top);
  Object.assign(change, { dx: round(was.dx + dx), dy: round(was.dy + dy) });
  laid.apply();
}

function follow(edge: string, across: number, down: number) {
  const { rect } = going!;
  let [left, top, width, height] = [rect.left, rect.top, rect.width, rect.height];
  if (!edge) {
    left += across;
    top += down;
    left += snap(0, [left, left + width / 2, left + width]);
    top += snap(1, [top, top + height / 2, top + height]);
  } else {
    if (edge.includes('e')) width += across + snap(0, [left + width + across]);
    if (edge.includes('s')) height += down + snap(1, [top + height + down]);
    if (edge.includes('w')) { const to = across + snap(0, [left + across]); left += to; width -= to; }
    if (edge.includes('n')) { const to = down + snap(1, [top + down]); top += to; height -= to; }
    [width, height] = [Math.max(8, width), Math.max(8, height)];
  }
  Object.assign(proxy.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  if (edge) resize(left, top, width, height);
  else move(left, top);
}

/** Follows the pointer until it lets go. */
function follows(move: (event: PointerEvent) => void, drop: (event: PointerEvent) => void) {
  const stop = (event: PointerEvent) => {
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', stop, true);
    removeEventListener('pointercancel', stop, true);
    drop(event);
  };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', stop, true);
  addEventListener('pointercancel', stop, true);
}

/** The ground is dragged: the page around moves the whole. Told by the screen, as this frame moves under the pointer. */
function pan(from: PointerEvent) {
  let [x, y] = [from.screenX, from.screenY];
  follows((event) => { say({ is: 'pan', dx: event.screenX - x, dy: event.screenY - y }); [x, y] = [event.screenX, event.screenY]; }, () => undefined);
}

/** Where an end of an arrow comes to rest: at the middle of a side of what it is near. */
function rest(x: number, y: number): [number, number] {
  const near = 14 * fine;
  for (const [dx, dy] of [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]] as const) {
    const found = card(pick(x + dx, y + dy));
    if (!found || isArrow(found)) continue;
    const box = found.getBoundingClientRect();
    const sides: [number, number][] = [[box.left, box.top + box.height / 2], [box.right, box.top + box.height / 2], [box.left + box.width / 2, box.top], [box.left + box.width / 2, box.bottom]];
    const side = sides.find(([across, down]) => Math.hypot(across - x, down - y) <= near);
    if (side) return side;
  }
  return [x, y];
}

/** One end of the held arrow goes with the pointer, the other stays. */
function pull(end: number) {
  const arrow = addedOf(selected!)!;
  const was = { ...arrow };
  let moved = false;
  say({ is: 'held', on: true });
  follows((event) => {
    if (!moved) { remember(); moved = true; }
    const [x, y] = rest(event.clientX, event.clientY);
    if (end) Object.assign(arrow, { w: round(x - was.x), h: round(y - was.y) });
    else Object.assign(arrow, { x: round(x), y: round(y), w: round(was.x + was.w - x), h: round(was.y + was.h - y) });
    laid.apply();
    frame();
  }, () => { tell(); say({ is: 'held', on: false }); });
}

// A press chooses, and what is pressed can be dragged at once.
layer.addEventListener('pointerdown', (event: PointerEvent) => {
  if (!event.isPrimary || event.target === typing) return;
  if (event.button === 1) { event.preventDefault(); return pan(event); }
  if (event.button !== 0) return;
  event.preventDefault();
  typing?.blur();
  window.focus();
  const { edge = '', end: dot } = (event.target as HTMLElement).dataset;
  if (dot !== undefined) return pull(Number(dot));
  const inside = event.target === proxy;
  if (!inside && !edge) select(card(pick(event.clientX, event.clientY)));
  if (!selected) return pan(event);
  const from = [event.clientX, event.clientY] as const;
  let moved = false;
  begin();
  follows((next) => {
    const [across, down] = [next.clientX - from[0], next.clientY - from[1]];
    moved ||= Math.hypot(across, down) >= 3 * fine;
    if (moved) { follow(edge, across, down); if (isArrow(selected!)) frame(); }
  }, (last) => {
    for (const guide of guides) guide.style.display = 'none';
    end();
    // A click that does not move, inside what is held, takes what is under the pointer instead.
    if (moved || !inside || last.type === 'pointercancel') return;
    const hit = pick(last.clientX, last.clientY);
    if (hit && hit !== selected) select(hit);
  });
});
addEventListener('wheel', (event: WheelEvent) => {
  event.preventDefault();
  say({ is: 'wheel', dx: event.deltaX, dy: event.deltaY, zoom: event.ctrlKey || event.metaKey, x: event.clientX, y: event.clientY });
}, { passive: false });

// --- Words -----------------------------------------------------------------------------------------------

let typing: HTMLInputElement | null = null;
/** What was typed has nothing left to be written in. */
let stuck = false;
function textAt(element: Element, x: number, y: number): Text | null {
  const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let first: Text | null = null;
  for (let node: Node | null; (node = walk.nextNode());) {
    const text = node as Text;
    if (!text.data.trim() || text.parentElement!.closest('style,script')) continue;
    first ??= text;
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const box of range.getClientRects()) if (x >= box.left - 2 && x <= box.right + 2 && y >= box.top - 2 && y <= box.bottom + 2) return text;
  }
  return first;
}
function write(node: Text, to: string) {
  const element = node.parentElement as Drawn;
  const added = addedOf(element);
  if (added) { remember(); added.text = to; return laid.apply(); }
  const index = [...element.childNodes].filter((one) => one.nodeType === Node.TEXT_NODE).indexOf(node);
  const from = laid.written(node);
  remember();
  type Words = Extract<Change, { op: 'text' }>;
  const change = changeFor(element, (one): one is Words => one.op === 'text' && one.index === index, () => ({ op: 'text', at: signOf(element), index, from, to }));
  change.to = to;
  laid.take(node);
  // As the widget has it by now, which may be other than what it had when this was first changed.
  if (change.to === from) laid.set(laid.list.filter((one) => one !== change));
  else laid.apply();
}
function type(node: Text) {
  // What was typed and has no place yet is not thrown away for something else.
  if (typing) return typing.focus();
  const range = document.createRange();
  range.selectNodeContents(node);
  const box = range.getBoundingClientRect();
  const look = getComputedStyle(node.parentElement!);
  // Lines that are seen stay lines. Where they only end so in the code, they are one line here too.
  const words = look.whiteSpaceCollapse === 'collapse' ? node.data.trim().replace(/[ \t\n\r\f]+/gu, ' ') : node.data.trim();
  // Of a field for several lines nothing is asked that one for a single line does not have.
  const input = document.createElement(words.includes('\n') ? 'textarea' : 'input') as HTMLInputElement;
  input.value = words;
  input.style.cssText = `position:absolute;box-sizing:border-box;z-index:4000;left:${box.left - 6}px;top:${box.top - 4}px;width:${Math.max(96, box.width + 48)}px;height:${box.height + 8}px;padding:0 5px;border:1.5px solid #2f80ed;border-radius:6px;background:#fff;color:#1f1e1d;outline:none;user-select:text;-webkit-user-select:text`;
  input.style.font = `${look.fontWeight} ${node.parentElement instanceof SVGElement ? box.height * 0.78 : parseFloat(look.fontSize)}px ${look.fontFamily}`;
  const element = node.parentElement!;
  const texts = () => [...element.childNodes].filter((one): one is Text => one.nodeType === Node.TEXT_NODE);
  const [index, many] = [texts().indexOf(node), texts().length];
  const done = (keep: boolean) => {
    if (typing !== input) return;
    // The widget may have put other words there since. With nothing there to write in, what was typed stays where it is.
    // With fewer or more of them than there were, another may stand in its place.
    const there = node.isConnected ? node : element.isConnected && texts().length === many ? texts()[index] : undefined;
    stuck = keep && input.value !== words && !there;
    if (stuck) return tell();
    typing = null;
    input.remove();
    if (keep && input.value !== words) {
      const [, lead = '', , tail = ''] = /^(\s*)([\s\S]*?)(\s*)$/u.exec(there!.data)!;
      write(there!, lead + input.value + tail);
    }
    frame();
    tell();
  };
  // What stands around the words counts too: more than this would not be read again.
  input.maxLength = LONGEST - (node.data.length - node.data.trim().length);
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      commands.save!({ do: 'save' });
    }
    if (event.key === 'Enter' && !event.shiftKey) done(true);
    if (event.key === 'Escape') done(false);
  });
  input.addEventListener('blur', () => done(true));
  input.addEventListener('pointerdown', (event) => event.stopPropagation());
  layer.append(input);
  typing = input;
  input.focus();
  input.select();
}
layer.addEventListener('dblclick', (event) => {
  const hit = pick(event.clientX, event.clientY) ?? selected;
  const node = hit && textAt(hit, event.clientX, event.clientY);
  // Words longer than a change can say would be put back as they were as soon as they were written in.
  if (node && node.data.length <= LONGEST) type(node);
});

// --- What the page around asks for --------------------------------------------------------------------------

const colorOf = (element: Drawn, what: 'fill' | 'ink') => {
  if (element instanceof SVGElement) return what === 'ink' || element.localName === 'text' || element.localName === 'tspan' || !clear(getComputedStyle(element).fill) ? 'fill' as const : 'stroke' as const;
  return what === 'ink' ? 'color' as const : 'background' as const;
};
type Color = Extract<Change, { op: 'color' }>;
/** What of a thing takes a colour: for the words, all that writes some; for the fill of a group, the shape behind them. */
function painted(element: Drawn, what: 'fill' | 'ink'): Drawn[] {
  if (what === 'ink') return [element, ...element.querySelectorAll<Drawn>('*')].filter((one) => [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim()));
  if (element.localName !== 'g') return [element];
  const area = (one: Element) => { const box = one.getBoundingClientRect(); return box.width * box.height; };
  // A line that joins two things may reach further than the box it starts at.
  const shapes = ['rect,circle,ellipse,polygon', 'path'].map((kinds) => [...element.querySelectorAll<SVGElement>(kinds)]).find((found) => found.length);
  return shapes ? [shapes.reduce((most, one) => (area(one) > area(most) ? one : most))] : [element];
}
interface Asked { do: string; what?: 'fill' | 'ink'; value?: string | number; kind?: Added['kind']; text?: string }
const commands: Record<string, (asked: Asked) => void> = {
  color({ what = 'fill', value: said = '' }) {
    const value = String(said);
    if (!selected) return;
    // A colour that is being looked for is one step back, however many it goes through.
    if (colouring?.of !== selected || colouring.what !== what) { remember(); colouring = { of: selected, what }; }
    const added = addedOf(selected);
    if (added) { added[added.kind === 'arrow' ? 'ink' : what] = value; return laid.apply(); }
    for (const element of painted(selected, what)) {
      const prop = colorOf(element, what);
      changeFor(element, (one): one is Color => one.op === 'color' && one.prop === prop, () => ({ op: 'color', at: signOf(element), prop, value })).value = value;
    }
    laid.apply();
  },
  delete() {
    if (!selected) return;
    remember();
    const added = addedOf(selected);
    if (added) laid.set(laid.list.filter((one) => one !== added));
    else {
      type Gone = Extract<Change, { op: 'delete' }>;
      const element = selected;
      changeFor(element, (one): one is Gone => one.op === 'delete', () => ({ op: 'delete', at: signOf(element) }));
      laid.apply();
    }
    select(null);
  },
  out() {
    let up = selected?.parentElement ?? null;
    if (up?.localName === 'svg') up = up.parentElement;
    if (up && up !== root() && up !== document.body) select(up);
  },
  undo() {
    const last = history.pop();
    if (!last) return;
    ahead.push(JSON.stringify(laid.list));
    laid.set(JSON.parse(last) as Change[]);
    select(null);
  },
  redo() {
    const next = ahead.pop();
    if (!next) return;
    history.push(JSON.stringify(laid.list));
    laid.set(JSON.parse(next) as Change[]);
    select(null);
  },
  zoom({ value }) {
    fine = 1 / Number(value) || 1;
    layer.style.setProperty('--z', String(fine));
    frame();
  },
  reset() {
    if (!laid.list.length) return;
    remember();
    laid.set([]);
    select(null);
  },
  /** What is being typed is told of first, so that it is saved too, or seen to have no place. */
  save() {
    typing?.dispatchEvent(new FocusEvent('blur'));
    tell();
    say({ is: 'save' });
  },
  add({ kind = 'box', text = '' }) {
    remember();
    const n = laid.list.filter((one) => one.op === 'add').length % 6;
    const [w, h] = [Math.min(150, innerWidth - 24), kind === 'box' ? 56 : kind === 'arrow' ? 0 : 28];
    const change: Added = { op: 'add', key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${serial += 1}`, kind, text: kind === 'arrow' ? '' : text, x: Math.round((innerWidth - w) / 2) + n * 20, y: Math.round(Math.min(innerHeight, 480) / 2 - h / 2) + n * 20, w, h };
    laid.list.push(change);
    laid.apply();
    select(laid.find(change));
  },
};

/** The page around takes only what can be read again. What would be left out is undone here, where it is seen. */
function fit() {
  const read = asChanges({ width: laid.width, list: laid.list });
  const last = read && read.list.length === laid.list.length ? undefined : history.pop();
  if (last) { laid.set(JSON.parse(last) as Change[]); selected = null; colouring = null; frame(); }
}
let last = '';
function tell() {
  fit();
  const at = selected?.getBoundingClientRect();
  const state = { type: TALK, is: 'state', changes: { width: laid.width, list: laid.list }, lost: laid.lost().length + Number(stuck), stuck, picked: at ? { x: at.left, y: at.top, w: at.width, h: at.height } : null, undo: history.length, redo: ahead.length };
  const said = JSON.stringify(state);
  if (said !== last) { last = said; parent.postMessage(JSON.parse(said), '*'); }
}
addEventListener('message', (event: MessageEvent<(Asked & { type?: string }) | null>) => {
  if (event.source !== parent || event.data?.type !== TALK) return;
  commands[event.data.do]?.(event.data);
  tell();
});
addEventListener('keydown', (event: KeyboardEvent) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); return commands.save!({ do: 'save' }); }
  if (typing) return;
  if ((event.key === 'Delete' || event.key === 'Backspace') && selected) commands.delete!({ do: 'delete' });
  else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') commands[event.shiftKey ? 'redo' : 'undo']!({ do: '' });
  else if (event.key === 'Escape') select(null);
  else return;
  event.preventDefault();
  tell();
});

const begun = () => setTimeout(() => {
  // What is wider than the frame is changed as wide as it is, and shown to scale afterwards.
  const width = Math.max(innerWidth, document.documentElement.scrollWidth);
  if (!laid.list.length) laid.width = width;
  freeze();
  laid.apply();
  parent.postMessage({ type: TALK, is: 'ready', width: laid.list.length ? laid.width : width }, '*');
  tell();
}, SETTLE);
if (document.readyState === 'complete') begun();
else addEventListener('load', begun, { once: true });
