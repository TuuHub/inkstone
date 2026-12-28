// A block on its way to another place. A small copy of it goes with the
// pointer, a line glides to where it would go, and once it is let go it flies
// there while the others make room. The browser tells where the pointer is,
// through pragmatic-drag-and-drop, and draws nothing. Nothing here touches the
// text itself, which belongs to ProseMirror, before the block is let go.

import { disableNativeDragPreview } from '@atlaskit/pragmatic-drag-and-drop/element/disable-native-drag-preview';
import { draggable, dropTargetForElements, monitorForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { preventUnhandled } from '@atlaskit/pragmatic-drag-and-drop/prevent-unhandled';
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

/** The copy is no larger than this, and no smaller than can be told from others. */
const MOST = { wide: 420, high: 180 };
const LEAST_SCALE = 0.3;
const MOST_SCALE = 0.8;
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
  readonly #hold: Point;
  readonly #scale: number;
  #at: Point;

  constructor(view: EditorView, { parts }: Standing, span: Span, at: Point, host: HTMLElement) {
    this.#at = at;
    this.#hold = { x: span.left - at.x, y: span.top - at.y };
    const [wide, high] = [span.right - span.left, span.bottom - span.top];
    this.#scale = Math.max(LEAST_SCALE, Math.min(MOST_SCALE, MOST.wide / wide, MOST.high / high));
    const text = view.dom.cloneNode(false) as HTMLElement;
    for (const name of ['id', 'contenteditable', 'role', 'aria-label', 'aria-multiline', 'tabindex']) text.removeAttribute(name);
    text.append(...parts.map(copyOf));
    const { left, width } = view.dom.getBoundingClientRect();
    text.style.cssText = `width: ${width}px; margin-left: ${left - span.left}px`;
    this.#sheet.append(text);
    this.#sheet.style.cssText = `left: ${this.#hold.x}px; top: ${this.#hold.y}px; width: ${wide}px; height: ${high}px; transform-origin: ${-this.#hold.x}px ${-this.#hold.y}px; scale: ${this.#scale}`;
    this.element.className = 'ed-carried';
    this.element.inert = true;
    this.element.ariaHidden = 'true';
    this.element.append(this.#sheet);
    this.go(at);
    host.append(this.element);
    if (still()) return;
    this.#sheet.animate(...sprung((left) => ({ scale: String(this.#scale + (1 - this.#scale) * left) }), { response: 0.28, damping: 0.8 }));
    this.#sheet.animate({ opacity: [0, 1] }, { duration: 120, pseudoElement: '::before' });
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
    const [sizes] = sprung((left) => ({ scale: String(1 + (this.#scale - 1) * left) }), FLIGHT);
    this.#sheet.animate(sizes, { ...how, fill: 'forwards' });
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

/** Lets the blocks of a text be carried about. `field`: how far around the text it is still meant. */
export function carryBlocks(view: EditorView, host: HTMLElement, field: HTMLElement, onCarry: (on: boolean) => void): { grip: (grip: HTMLElement, pos: () => number | null) => () => void; changed: () => void; stop: () => void } {
  let now: Carrying | null = null;
  let picture: (() => void) | null = null;
  const end = (how: 'drop' | 'leave') => { const one = now; now = null; picture?.(); picture = null; one?.[how](); onCarry(false); };
  const take = (element: HTMLElement, pos: () => number | null) => draggable({
    element,
    canDrag: () => view.editable && pos() !== null,
    getInitialData: () => ({ text: view, pos: pos() }),
    getInitialDataForExternal: () => {
      const { dom, text } = view.serializeForClipboard(NodeSelection.create(view.state.doc, pos()!).content());
      return { 'text/html': dom.innerHTML, 'text/plain': text };
    },
    onGenerateDragPreview: disableNativeDragPreview,
  });

  // A picture is dragged by itself, without the handle. ProseMirror has said by now which it is.
  const begin = ({ target }: DragEvent) => {
    const dragging = view.dragging as { node?: NodeSelection } | null;
    const selection = dragging?.node ?? (dragging && view.state.selection);
    if (!(selection instanceof NodeSelection) || selection.node.isInline || !(target instanceof HTMLElement)) return;
    view.dragging = null;
    picture?.();
    picture = take(target, () => selection.from);
  };
  view.dom.addEventListener('dragstart', begin);

  const stops = [
    dropTargetForElements({
      element: field,
      canDrop: ({ source }) => source.data.text === view,
      getDropEffect: ({ input }) => (copies(input) ? 'copy' : 'move'),
    }),
    monitorForElements({
      canMonitor: ({ source }) => source.data.text === view,
      // At once: what a drag began on has to stay on the page, or nobody is told when it is given up.
      onGenerateDragPreview: () => onCarry(true),
      onDragStart: ({ source: { data }, location: { initial, current } }) => {
        const node = view.state.doc.nodeAt(data.pos as number);
        const source = node && standingAt(view, node, data.pos as number);
        const span = source && seenOf(source);
        if (!span) return;
        // Otherwise the browser takes its time to show that nothing came of it.
        preventUnhandled.start();
        now = new Carrying(view, host, source, span, { x: initial.input.clientX, y: initial.input.clientY });
        now.move({ x: current.input.clientX, y: current.input.clientY }, true, copies(current.input));
      },
      onDrag: ({ location: { current: { input, dropTargets } } }) => now?.move({ x: input.clientX, y: input.clientY }, dropTargets.length > 0, copies(input)),
      // Out of the window nothing more is heard of the pointer.
      onDropTargetChange: ({ location: { current: { input, dropTargets } } }) => now?.move(now.at, dropTargets.length > 0, copies(input)),
      onDrop: ({ location: { current: { input, dropTargets } } }) => {
        preventUnhandled.stop();
        // Where it was let go counts, and not where it was last drawn. Given up, no place is said.
        if (dropTargets.length) now?.move({ x: input.clientX, y: input.clientY }, true, copies(input));
        else now?.move(now.at, false, false);
        end('drop');
      },
    }),
  ];
  return {
    grip: take,
    changed: () => { if (now && !now.changed()) end('leave'); },
    stop: () => { if (now) end('leave'); view.dom.removeEventListener('dragstart', begin); for (const stop of stops) stop(); },
  };
}
