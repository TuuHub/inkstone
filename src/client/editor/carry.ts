// A block on its way to another place. It is lifted as large as it is and goes
// with the pointer, a line glides to where it would go, and once it is let go it
// flies there while the others make room. All of it hangs on pointer events, for
// a mouse as for a finger: what the browser has for dragging draws a picture of
// its own, grows it on a phone and says only now and then where the pointer is.
// Nothing here touches the text itself, which belongs to ProseMirror, before the
// block is let go.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import { still } from '#ui/hooks.ts';
import { isMac } from '#ui/keys.ts';
import { sprung } from '#ui/spring.ts';
import { frameOf, scrollerOf } from '../scroll.ts';
import { Field, seenOf, spanOf, standingAt, type Aim, type Span, type Standing } from './aim.ts';
import { endStep } from './paste.ts';

interface Point { x: number; y: number }

/** Of a block that is higher only so much goes along, around where it was taken. Nothing is made smaller. */
const MOST_HIGH = 200;
/** Its paper goes past it by so much. */
const EDGES = 8;
/** A mouse that moved so far means to drag, and a finger that moved so far before its time to scroll. */
const MEANT = 4;
const STRAYED = 8;
const HOLD_MS = 320;
/** How far the two draw back that it would go between. */
const ROOM = 5;
const ROOM_MS = 160;
/** So near to an end of what is seen the text begins to scroll. */
const EDGE = 72;
const FASTEST = 1100;
const RAMP_MS = 500;
const FLIGHT = { response: 0.32, damping: 0.88 };

const same = (a: Aim | null, b: Aim | null) => a?.pos === b?.pos && a?.above?.pos === b?.above?.pos;

/** As it looks now. What is no part of how it looks is left out, and what a copy does not bring along is put in. */
function copyOf(from: Element): Element {
  const copy = from.cloneNode(true) as Element;
  const all = (root: Element) => [root, ...root.querySelectorAll('*')];
  const [were, are] = [all(from), all(copy)];
  for (const [at, one] of were.entries()) {
    const other = are[at]!;
    if (one.shadowRoot) {
      const root = other.attachShadow({ mode: 'open' });
      root.adoptedStyleSheets = [...one.shadowRoot.adoptedStyleSheets];
      root.append(...[...one.shadowRoot.children].map(copyOf));
    }
    if (one instanceof HTMLCanvasElement && one.width && one.height) (other as HTMLCanvasElement).getContext('2d')?.drawImage(one, 0, 0);
    for (const name of ['id', 'contenteditable', 'data-selected', 'autoplay']) other.removeAttribute(name);
    other.classList.remove('ProseMirror-selectednode');
    // A page in a frame would begin anew, so only its name goes along.
    if (one instanceof HTMLIFrameElement) {
      const plate = document.createElement('div');
      plate.className = 'ed-carried-frame';
      plate.style.height = `${one.offsetHeight}px`;
      plate.textContent = one.title;
      if (at) other.replaceWith(plate); else return plate;
    }
  }
  for (const tools of copy.querySelectorAll('.ed-tools')) tools.remove();
  return copy;
}

/** What goes with the pointer. It hangs on it by the point where it was taken. */
class Card {
  readonly element = document.createElement('div');
  readonly #sheet = document.createElement('div');
  readonly #text: HTMLElement;
  readonly #hold: Point;
  readonly #high: number;
  /** What of it is seen: from where, and how much. */
  readonly #cut: { top: number; high: number };
  #at: Point;

  constructor(view: EditorView, { parts }: Standing, span: Span, at: Point, host: HTMLElement) {
    this.#at = at;
    this.#hold = { x: span.left - at.x, y: span.top - at.y };
    this.#high = span.bottom - span.top;
    const high = Math.min(MOST_HIGH, this.#high);
    this.#cut = { high, top: Math.max(0, Math.min(this.#high - high, -this.#hold.y - high / 2)) };
    const text = view.dom.cloneNode(false) as HTMLElement;
    for (const name of ['id', 'contenteditable', 'role', 'aria-label', 'aria-multiline', 'tabindex']) text.removeAttribute(name);
    text.append(...parts.map(copyOf));
    const { left, width } = view.dom.getBoundingClientRect();
    text.style.cssText = `left: ${left - span.left + EDGES}px; width: ${width}px; top: ${EDGES - this.#cut.top}px`;
    this.#text = text;
    const window = document.createElement('div');
    window.append(text);
    if (this.#cut.top + high < this.#high) window.dataset.more = '';
    this.#sheet.append(window);
    this.#sheet.style.cssText = `left: ${this.#hold.x - EDGES}px; top: ${this.#hold.y + this.#cut.top - EDGES}px; width: ${span.right - span.left + 2 * EDGES}px; height: ${high + 2 * EDGES}px`;
    this.element.className = 'ed-carried';
    this.element.inert = true;
    this.element.ariaHidden = 'true';
    this.element.append(this.#sheet);
    this.go(at);
    host.append(this.element);
    if (!still()) this.#sheet.animate({ opacity: [0, 1] }, { duration: 100 });
  }

  go(at: Point): void {
    this.#at = at;
    this.element.style.translate = `${at.x}px ${at.y}px`;
  }

  /** Flies to where the block stands, and becomes it. `from`: how much of that was to be seen already. */
  land(parts: HTMLElement[], span: Span | null, from: number): void {
    if (still() || !span) { this.element.remove(); return; }
    const end = { x: span.left - this.#hold.x, y: span.top - this.#hold.y };
    const [x, y] = [this.#at.x - end.x, this.#at.y - end.y];
    const [frames, how] = sprung((left) => ({ translate: `${end.x + x * left}px ${end.y + y * left}px` }), FLIGHT);
    this.element.animate(frames, { ...how, fill: 'forwards' });
    const { top, high } = this.#cut;
    const rest = this.#high - high;
    if (rest > 0) {
      // What was cut off comes back on the way.
      const [sheet] = sprung((left) => ({ top: `${this.#hold.y + top * left - EDGES}px`, height: `${this.#high - rest * left + 2 * EDGES}px` }), FLIGHT);
      this.#sheet.animate(sheet, { ...how, fill: 'forwards' });
      const [text] = sprung((left) => ({ top: `${EDGES - top * left}px` }), FLIGHT);
      this.#text.animate(text, { ...how, fill: 'forwards' });
    }
    const late = how.duration * 0.35;
    const fade = { duration: how.duration * 0.4, delay: late, fill: 'both' } as const;
    for (const part of parts) part.animate({ opacity: [from, 1] }, { ...fade, fill: 'backwards' });
    void this.element.animate({ opacity: [1, 0] }, fade).finished.finally(() => this.element.remove());
  }
}

/** Where the blocks near what is seen stand, and with what holds them: that one takes them along when it moves. */
function standsNow(field: Field, carried: Standing): Map<HTMLElement, { top: number; holder: HTMLElement | null }> {
  const { doc } = field.view.state;
  const all = new Map<HTMLElement, { top: number; holder: HTMLElement | null }>();
  const add = (parent: ProseMirrorNode, start: number, holder: HTMLElement | null) => {
    for (const { node, pos, parts } of field.within(parent, start)) {
      if (pos === carried.pos) continue;
      const near = parts.filter((part) => {
        const { top, bottom } = part.getBoundingClientRect();
        if (bottom < -window.innerHeight || top > window.innerHeight * 2) return false;
        all.set(part, { top, holder });
        return true;
      });
      if (near.length && !node.inlineContent && !node.isAtom && !node.type.spec.tableRole) add(node, pos + 1, parts[0]!);
    }
  };
  add(doc, 0, null);
  return all;
}

/** From where they stood to where they stand. */
function settle(before: ReturnType<typeof standsNow>): void {
  if (still()) return;
  const moved = new Map<HTMLElement, number>();
  for (const [part, { top }] of before) if (part.isConnected) moved.set(part, top - part.getBoundingClientRect().top);
  for (const [part, by] of moved) {
    const { holder } = before.get(part)!;
    const own = by - (holder ? moved.get(holder) ?? 0 : 0);
    if (Math.abs(own) >= 1) part.animate(...sprung((left) => ({ translate: `0 ${own * left}px` }), FLIGHT));
  }
}

/** One block from when it is taken until it is let go. */
class Carrying {
  readonly #field: Field;
  readonly #card: Card;
  readonly #line = document.createElement('div');
  readonly #apart = new Map<HTMLElement, { to: number; by: Animation }>();
  #pale: Animation[] = [];
  #aim: Aim | null = null;
  #at: Point;
  #over = true;
  #copies = false;
  #frame = 0;
  #then = 0;
  #since = 0;
  #doc: ProseMirrorNode;

  constructor(private view: EditorView, private host: HTMLElement, private source: Standing, span: Span, at: Point) {
    this.#field = new Field(view);
    this.#at = at;
    this.#doc = view.state.doc;
    this.#card = new Card(view, source, span, at, host);
    this.#line.className = 'ed-aim';
    host.append(this.#line);
    this.#fade();
    document.documentElement.dataset.carried = '';
    this.#frame = requestAnimationFrame(this.#step);
  }

  #fade(): void {
    for (const one of this.#pale) one.cancel();
    this.#pale = this.source.parts.map((part) => part.animate({ opacity: 0.3 }, { duration: still() ? 0 : 120, fill: 'forwards' }));
  }

  /** `over`: whether the text is under it. */
  move(at: Point, over: boolean, copies: boolean): void {
    this.#at = at;
    this.#over = over;
    this.#copies = copies;
    this.#card.go(at);
    this.#look();
  }

  /** Somebody else has written meanwhile: whether it is still there. */
  changed(): boolean {
    const { doc } = this.view.state;
    if (doc === this.#doc) return true;
    this.#doc = doc;
    let found: number | null = null;
    // What did not change is the very same as before, wherever it is by now. The same may be there twice.
    doc.descendants((node, pos) => {
      if (node === this.source.node && (found === null || Math.abs(pos - this.source.pos) < Math.abs(found - this.source.pos))) found = pos;
      return !node.inlineContent;
    });
    const source = found === null ? null : standingAt(this.view, this.source.node, found);
    if (!source) return false;
    this.source = source;
    this.#fade();
    this.#look();
    return true;
  }

  get at(): Point { return this.#at; }

  #stays = (aim: Aim) => aim.pos === this.source.pos || aim.pos === this.source.pos + this.source.node.nodeSize;

  #look(): void {
    const found = this.#over ? this.#field.aim(this.#at.y, this.source) : null;
    // Where it stands already there is nothing to show.
    const aim = found && (this.#copies || !this.#stays(found)) ? found : null;
    if (same(aim, this.#aim)) return;
    const was = this.#aim;
    this.#aim = aim;
    this.#part(aim);
    this.#draw(aim, Boolean(was));
  }

  /** The two it would go between draw back a little. */
  #part(aim: Aim | null): void {
    if (still()) return;
    const next = new Map<HTMLElement, number>();
    for (const [one, to] of [[aim?.above, -ROOM], [aim?.below, ROOM]] as const) for (const part of one?.parts ?? []) next.set(part, to);
    for (const part of this.#apart.keys()) if (!next.has(part)) next.set(part, 0);
    for (const [part, to] of next) {
      const before = this.#apart.get(part);
      if (before?.to === to) continue;
      const { translate } = getComputedStyle(part);
      const by = part.animate({ translate: [translate === 'none' ? '0 0' : translate, `0 ${to}px`] }, { duration: ROOM_MS, easing: 'ease-out', fill: 'forwards' });
      before?.by.cancel();
      this.#apart.set(part, { to, by });
      if (!to) by.addEventListener('finish', () => { by.cancel(); if (this.#apart.get(part)?.by === by) this.#apart.delete(part); });
    }
  }

  #draw(aim: Aim | null, glides: boolean): void {
    const { style, dataset } = this.#line;
    const [above, below] = [aim?.above && spanOf(aim.above, true), aim?.below && spanOf(aim.below, true)];
    const beside = above ?? below;
    if (!beside) { delete dataset.on; return; }
    const box = this.host.getBoundingClientRect();
    const y = above && below ? (above.bottom + below.top) / 2 : above ? above.bottom + ROOM : below!.top - ROOM;
    // It comes where it is, and only glides from there.
    if (!glides) style.transition = 'opacity var(--quick)';
    style.translate = `${beside.left - box.left}px ${y - box.top}px`;
    style.width = `${beside.right - beside.left}px`;
    if (!glides) { void this.#line.offsetWidth; style.transition = ''; }
    dataset.on = '';
  }

  /** At the upper and lower end of what is seen the text goes on, faster the nearer. */
  #step = (now: number): void => {
    this.#frame = requestAnimationFrame(this.#step);
    const past = Math.min(64, now - (this.#then || now));
    this.#then = now;
    const { top, bottom } = frameOf(this.view.dom);
    const { y } = this.#at;
    const deep = !this.#over ? 0 : y < top + EDGE ? (y - top - EDGE) / EDGE : y > bottom - EDGE ? (y - bottom + EDGE) / EDGE : 0;
    if (!deep) { this.#since = 0; return; }
    // Taken there, it may only be on its way out.
    this.#since ||= now;
    const pace = Math.sign(deep) * Math.min(1, Math.abs(deep)) ** 2 * FASTEST * Math.min(1, (now - this.#since) / RAMP_MS);
    const scroller = scrollerOf(this.view.dom);
    const was = scroller.scrollTop;
    scroller.scrollTop += Math.round((pace * past) / 1000);
    if (scroller.scrollTop !== was) this.#look();
  };

  /** Let go: there, or back where it was. */
  drop(): void {
    const { view, source } = this;
    const aim = this.#aim;
    const before = aim && standsNow(this.#field, source);
    if (!aim || !before) { this.#end(); this.#card.land(source.parts, seenOf(source), 0.3); return; }
    // A move is undone by itself, and not with what was typed before it.
    endStep(view);
    const { tr } = view.state;
    if (!this.#copies) NodeSelection.create(tr.doc, source.pos).replace(tr);
    const at = tr.mapping.map(aim.pos);
    tr.insert(at, source.node);
    tr.setSelection(source.node.isAtom && NodeSelection.isSelectable(source.node) ? NodeSelection.create(tr.doc, at) : Selection.near(tr.doc.resolve(at + source.node.nodeSize), -1));
    view.dispatch(tr.setMeta('uiEvent', 'drop'));
    view.focus();
    this.#end();
    // What React draws of it is there by then, and nothing has been painted yet.
    requestAnimationFrame(() => {
      const there = view.isDestroyed ? null : view.state.doc.nodeAt(at);
      const placed = there && standingAt(view, there, at);
      this.#card.land(placed?.parts ?? [], placed && seenOf(placed), 0);
      settle(before);
    });
  }

  #end(): void {
    cancelAnimationFrame(this.#frame);
    this.#line.remove();
    for (const one of this.#pale) one.cancel();
    for (const { by } of this.#apart.values()) by.cancel();
    delete document.documentElement.dataset.carried;
  }

  /** The text is gone, or the block. */
  leave(): void { this.#end(); this.#card.element.remove(); }
}

const copies = ({ altKey, ctrlKey }: { altKey: boolean; ctrlKey: boolean }) => (isMac ? altKey : ctrlKey);

/** Hears of something until what it gives back is called. */
function hear<Name extends keyof HTMLElementEventMap>(of: HTMLElement | Window, name: Name, then: (event: HTMLElementEventMap[Name]) => void, how: AddEventListenerOptions = {}): () => void {
  of.addEventListener(name, then as EventListener, how);
  return () => of.removeEventListener(name, then as EventListener, how);
}

/** What a press means something else on. The pictures of a gallery change places among themselves. */
const OWN = 'button, input, textarea, select, a[href], label, summary, audio, video, iframe, [role="button"], [role="slider"], [role="tab"]';
const OWN_BY_MOUSE = '.ed-gallery .ed-media';

/** Which block is taken by what was pressed: one that is no text, and by a part of it in which nobody writes. */
function blockOf(view: EditorView, path: EventTarget[], byMouse: boolean): number | null {
  for (const one of path.slice(0, path.indexOf(view.dom))) if (one instanceof Element && (one.matches(OWN) || (byMouse && one.matches(OWN_BY_MOUSE)))) return null;
  const target = path.find((one) => one instanceof HTMLElement && one.getRootNode() === document) as HTMLElement | undefined;
  if (!target || target === view.dom || target.isContentEditable) return null;
  const field = new Field(view);
  let found: number | null = null;
  let [parent, start] = [view.state.doc, 0];
  for (;;) {
    const one = field.within(parent, start).find(({ parts }) => parts.some((part) => part.contains(target)));
    if (!one) return found;
    if (one.node.isAtom || one.node.type.spec.draggable) found = one.pos;
    if (one.node.isAtom || one.node.inlineContent) return found;
    [parent, start] = [one.node, one.pos + 1];
  }
}

/** Lets the blocks of a text be carried about. `field`: how far around the text it is still meant. */
export function carryBlocks(view: EditorView, host: HTMLElement, field: HTMLElement, onCarry: (on: boolean) => void): { grip: (grip: HTMLElement, pos: () => number | null) => () => void; changed: () => void; stop: () => void } {
  let now: Carrying | null = null;
  /** Ends what is heard of the pointer that is down. */
  let quit: (() => void) | null = null;

  const over = ({ x, y }: Point) => {
    const { left, right, top, bottom } = field.getBoundingClientRect();
    return x >= left && x <= right && y >= top && y <= bottom;
  };

  const lift = (pos: number | null, from: Point): boolean => {
    const node = pos === null || !view.editable ? null : view.state.doc.nodeAt(pos);
    const source = node && standingAt(view, node, pos!);
    const span = source && seenOf(source);
    if (!span) return false;
    now = new Carrying(view, host, source, span, from);
    onCarry(true);
    return true;
  };

  /** `held`: it is lifted by staying on it, as moving scrolls. */
  const press = (event: PointerEvent, pos: () => number | null, held: boolean): void => {
    if (!event.isPrimary || event.button !== 0 || now) return;
    quit?.();
    const { pointerId, target } = event;
    const from = { x: event.clientX, y: event.clientY };
    let at = from;
    const far = () => Math.hypot(at.x - from.x, at.y - from.y);
    let moved = false;
    const heard: (() => void)[] = [];
    const end = (how: 'drop' | 'leave' | 'back') => {
      quit = null;
      clearTimeout(timer);
      for (const stop of heard) stop();
      const one = now;
      now = null;
      if (!one) return;
      if (how === 'back') one.move(at, false, false);
      one[how === 'leave' ? 'leave' : 'drop']();
      onCarry(false);
      // Letting go of it is no press on what lies there.
      setTimeout(hear(window, 'click', (click) => { click.preventDefault(); click.stopPropagation(); }, { capture: true, once: true }), 60);
    };
    const begin = () => {
      if (!lift(pos(), from)) { end('leave'); return; }
      // The page itself holds on to the pointer: what was pressed may be gone before it is let go.
      try { document.documentElement.setPointerCapture(pointerId); } catch { /* It is up already. */ }
      if (held && 'vibrate' in navigator) navigator.vibrate(10);
    };
    const timer = held ? setTimeout(begin, HOLD_MS) : undefined;
    const all = <Name extends keyof HTMLElementEventMap>(name: Name, then: (event: HTMLElementEventMap[Name]) => void) => { heard.push(hear(window, name, then, { capture: true })); };
    all('pointermove', (next) => {
      if (next.pointerId !== pointerId) return;
      at = { x: next.clientX, y: next.clientY };
      if (!now && held) { if (far() > STRAYED) end('leave'); return; }
      if (!now && far() < MEANT) return;
      if (!now) begin();
      moved ||= far() >= MEANT;
      now?.move(at, over(at), copies(next));
    });
    all('pointerup', (next) => {
      if (next.pointerId !== pointerId) return;
      at = { x: next.clientX, y: next.clientY };
      const stayed = Boolean(now) && held && !moved;
      if (!stayed) now?.move(at, over(at), copies(next));
      end(stayed ? 'back' : 'drop');
      // Held and let go again, it is asked what can be done with it.
      if (stayed) target?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }));
    });
    all('pointercancel', (next) => { if (next.pointerId === pointerId) end('back'); });
    all('blur', (next) => { if (next.target === window) end('back'); });
    all('keydown', (next) => {
      if (!now) return;
      if (next.key === 'Escape') { next.preventDefault(); next.stopPropagation(); end('back'); } else now.move(at, over(at), copies(next));
    });
    all('keyup', (next) => now?.move(at, over(at), copies(next)));
    all('contextmenu', (next) => { if (now) { next.preventDefault(); next.stopPropagation(); } });
    all('selectstart', (next) => { if (now || !held) next.preventDefault(); });
    quit = () => end('leave');
  };

  const stops = [
    hear(view.dom, 'pointerdown', (event) => {
      const path = event.composedPath();
      const pos = () => blockOf(view, path, event.pointerType === 'mouse');
      if (view.editable && pos() !== null) press(event, pos, event.pointerType === 'touch');
    }),
    // Said from the start, or Safari scrolls all the same.
    hear(view.dom, 'touchmove', (event) => { if (now && event.cancelable) event.preventDefault(); }, { passive: false }),
    // The browser drags no block. ProseMirror has said by now whether it is one, or words of the text.
    hear(view.dom, 'dragstart', (event) => {
      const dragging = view.dragging as { node?: NodeSelection } | null;
      if (!now && !quit && !(dragging?.node && !dragging.node.node.isInline)) return;
      event.preventDefault();
      view.dragging = null;
    }),
  ];

  return {
    grip: (grip, pos) => hear(grip, 'pointerdown', (event) => press(event, pos, false)),
    changed: () => { if (now && !now.changed()) quit?.(); },
    stop: () => { quit?.(); for (const stop of stops) stop(); },
  };
}
