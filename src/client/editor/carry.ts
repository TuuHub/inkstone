// A block on its way to another place. It is lifted as large as it is and goes
// with the pointer. Where it would go there is room for it, which the others make
// by moving aside, and once it is let go it falls into that. All of it hangs on
// pointer events, for a mouse as for a finger: what the browser has for dragging
// draws a picture of its own and says only now and then where the pointer is.
// Before the block is let go nothing changes in the text. That it is away, and the
// room for it, are only drawn, by ProseMirror, to which the text belongs.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { still } from '#ui/hooks.ts';
import { isMac } from '#ui/keys.ts';
import { Pace, spring, sprung } from '#ui/spring.ts';
import { frameOf, scrollerOf } from '../scroll.ts';
import { carriedOver, Field, marginOf, onItsWay, seenOf, standingAt, type Span, type Standing } from './aim.ts';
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
/** A thin one gets as much room as can be seen. */
const LEAST_ROOM = 20;
/** So near to an end of what is seen the text begins to scroll. */
const EDGE = 72;
const FASTEST = 1100;
const RAMP_MS = 500;
/** How it falls, how the others make way, and how it comes off the page. */
const FALL = { response: 0.36, damping: 0.78 };
const ASIDE = { response: 0.34, damping: 0.92 };
const LIFT = { response: 0.26, damping: 0.7 };
/** So high it hangs over the page. */
const HANGS = 6;
/** No throw is harder than this, in whole ways per second. */
const HARDEST = 14;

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
  readonly cut: { top: number; high: number };
  #at: Point;

  constructor(view: EditorView, { parts }: Standing, span: Span, at: Point, host: HTMLElement) {
    this.#at = at;
    this.#hold = { x: span.left - at.x, y: span.top - at.y };
    this.#high = span.bottom - span.top;
    const high = Math.min(MOST_HIGH, this.#high);
    this.cut = { high, top: Math.max(0, Math.min(this.#high - high, -this.#hold.y - high / 2)) };
    const text = view.dom.cloneNode(false) as HTMLElement;
    for (const name of ['id', 'contenteditable', 'role', 'aria-label', 'aria-multiline', 'tabindex']) text.removeAttribute(name);
    text.append(...parts.map(copyOf));
    const { left, width } = view.dom.getBoundingClientRect();
    text.style.cssText = `left: ${left - span.left + EDGES}px; width: ${width}px; top: ${EDGES - this.cut.top}px`;
    this.#text = text;
    const pane = document.createElement('div');
    pane.append(text);
    if (this.cut.top + high < this.#high) pane.dataset.more = '';
    this.#sheet.append(pane);
    this.#sheet.style.cssText = `left: ${this.#hold.x - EDGES}px; top: ${this.#hold.y + this.cut.top - EDGES}px; width: ${span.right - span.left + 2 * EDGES}px; height: ${high + 2 * EDGES}px; translate: 0 ${-HANGS}px`;
    this.element.className = 'ed-carried';
    this.element.inert = true;
    this.element.ariaHidden = 'true';
    this.element.append(this.#sheet);
    this.go(at);
    host.append(this.element);
    if (still()) return;
    this.#sheet.animate(...sprung((left) => ({ translate: `0 ${-HANGS * (1 - left)}px` }), LIFT));
    this.#sheet.animate([{ boxShadow: '0 0 0 0 transparent', opacity: 1 }, {}], { duration: 140, easing: 'ease-out' });
  }

  /** Its upper and its lower edge. */
  get top(): number { return this.#at.y + this.#hold.y + this.cut.top; }
  get bottom(): number { return this.top + this.cut.high; }

  go(at: Point): void {
    this.#at = at;
    this.element.style.translate = `${at.x}px ${at.y}px`;
  }

  /** Falls to where the block stands, on from as fast as the hand was, and becomes it. */
  land(parts: HTMLElement[], span: Span | null, thrown: Point): void {
    if (still() || !span) { this.element.remove(); return; }
    const end = { x: span.left - this.#hold.x, y: span.top - this.#hold.y };
    const way = { x: this.#at.x - end.x, y: this.#at.y - end.y };
    const [x, y] = (['x', 'y'] as const).map((side) => {
      const velocity = Math.abs(way[side]) < 1 ? 0 : -thrown[side] / way[side];
      return spring({ ...FALL, velocity: Math.max(-HARDEST, Math.min(HARDEST, velocity)) });
    }) as [number[], number[]];
    const steps = Math.max(x.length, y.length);
    const how = { duration: ((steps - 1) * 1000) / 60, fill: 'forwards' } as const;
    this.element.animate(Array.from({ length: steps }, (_, step) => ({ translate: `${end.x + way.x * (x[step] ?? 0)}px ${end.y + way.y * (y[step] ?? 0)}px` })), how);
    const down = sprung((left) => ({ translate: `0 ${-HANGS * left}px` }), ASIDE);
    this.#sheet.animate(down[0], { ...down[1], fill: 'forwards' });
    const { top, high } = this.cut;
    const rest = this.#high - high;
    if (rest > 0) {
      // What was cut off comes back on the way.
      const [sheet, { duration }] = sprung((left) => ({ top: `${this.#hold.y + top * left - EDGES}px`, height: `${this.#high - rest * left + 2 * EDGES}px` }), ASIDE);
      this.#sheet.animate(sheet, { duration, fill: 'forwards' });
      this.#text.animate(sprung((left) => ({ top: `${EDGES - top * left}px` }), ASIDE)[0], { duration, fill: 'forwards' });
    }
    // It is as good as there, and what is left of the spring would not be seen.
    const swap = how.duration * 0.72;
    // The paper goes first, and then the block is there in place of its copy.
    this.#sheet.animate({ backgroundColor: 'transparent', boxShadow: '0 0 0 0 transparent', opacity: 1 }, { duration: how.duration * 0.5, delay: how.duration * 0.15, easing: 'ease-in', fill: 'forwards' });
    for (const part of parts) part.animate({ opacity: [0, 1] }, { duration: 60, delay: swap - 20, fill: 'backwards' });
    void this.element.animate({ opacity: [1, 0] }, { duration: 90, delay: swap, fill: 'forwards' }).finished.finally(() => this.element.remove());
  }
}

type Before = Map<HTMLElement, { top: number; holder: HTMLElement | null }>;

/** The others go from where they are to where they belong, also when they are called back on the way. */
class Others {
  #moving = new Map<HTMLElement, Animation>();

  constructor(private field: Field) {}

  /** Where those near what is seen are, and with what holds them: that one takes them along when it moves. `but`: the one that is away. */
  now(but: number | null): Before {
    const before: Before = new Map();
    const add = (parent: ProseMirrorNode, start: number, holder: HTMLElement | null) => {
      for (const { node, pos, parts } of this.field.within(parent, start)) {
        if (pos === but) continue;
        const near = parts.filter((part) => {
          const { top, bottom } = part.getBoundingClientRect();
          if (bottom < -window.innerHeight || top > window.innerHeight * 2) return false;
          before.set(part, { top, holder });
          return true;
        });
        if (near.length && !node.inlineContent && !node.isAtom && !node.type.spec.tableRole) add(node, pos + 1, parts[0]!);
      }
    };
    add(this.field.view.state.doc, 0, null);
    return before;
  }

  /** They stand where they belong, before anything is put elsewhere. */
  stop(): void {
    for (const one of this.#moving.values()) one.cancel();
    this.#moving.clear();
  }

  /** They have been put elsewhere at once. What is seen of it is that they go there. */
  go(before: Before): void {
    this.field.forget();
    const moved = new Map<HTMLElement, number>();
    for (const [part, { top }] of before) if (part.isConnected) moved.set(part, top - part.getBoundingClientRect().top);
    if (still()) return;
    for (const [part, by] of moved) {
      const { holder } = before.get(part)!;
      const own = by - (holder ? moved.get(holder) ?? 0 : 0);
      if (Math.abs(own) < 1) continue;
      const going = part.animate(...sprung((left) => ({ translate: `0 ${own * left}px` }), ASIDE));
      this.#moving.set(part, going);
      going.addEventListener('finish', () => { if (this.#moving.get(part) === going) this.#moving.delete(part); });
    }
  }
}

/** One block from when it is taken until it is let go. */
class Carrying {
  readonly #field: Field;
  readonly #others: Others;
  readonly #card: Card;
  readonly #margins: string;
  readonly #room: number;
  readonly #pace = { x: new Pace(), y: new Pace() };
  /** Where there is room for it. */
  #aim: number | null;
  #at: Point;
  /** Whether it goes down or up. */
  #way = 0;
  #over = true;
  #copies = false;
  #frame = 0;
  #then = 0;
  #since = 0;
  #doc: ProseMirrorNode;
  #seen: ProseMirrorNode;
  #drawn = DecorationSet.empty;
  /** Where that is, from the top of the text, until it is somewhere else. */
  #stands: { top: number; bottom: number } | null = null;

  constructor(private view: EditorView, host: HTMLElement, private source: Standing, span: Span, at: Point) {
    this.#field = new Field(view);
    this.#others = new Others(this.#field);
    this.#at = at;
    this.#doc = view.state.doc;
    this.#seen = this.#doc;
    this.#aim = source.pos;
    const last = source.parts.at(-1)!;
    const { left, right } = last.getBoundingClientRect();
    // As wide as what is seen of it, which may stand out of the text.
    this.#margins = `${marginOf(source.parts[0]!, 'top')}px ${right - span.right}px ${marginOf(last, 'bottom')}px ${span.left - left}px`;
    this.#card = new Card(view, source, span, at, host);
    this.#room = Math.max(LEAST_ROOM, this.#card.cut.high);
    document.documentElement.dataset.carried = '';
    this.#arrange();
    this.#frame = requestAnimationFrame(this.#step);
  }

  /** Draws that it is away, and the room for it. */
  #draw(doc: ProseMirrorNode): void {
    const { pos, node } = this.source;
    const drawn: Decoration[] = [];
    if (!this.#copies) drawn.push(Decoration.node(pos, pos + node.nodeSize, { class: 'ed-away' }));
    if (this.#aim !== null) {
      const style = `height: ${this.#room}px; margin: ${this.#margins}`;
      // After whatever else is drawn there, such as the drawing of the block before.
      drawn.push(Decoration.widget(this.#aim, () => Object.assign(document.createElement('div'), { className: 'ed-room', style }), { side: 1000, key: 'ed-room', ignoreSelection: true }));
    }
    this.#drawn = DecorationSet.create(doc, drawn);
  }

  /** Somebody else has written meanwhile. It is asked for while the text is drawn anew, so nothing jumps. */
  #drawnIn(doc: ProseMirrorNode): DecorationSet | null {
    if (doc === this.#doc) return this.#drawn;
    const over = carriedOver(this.#doc, doc);
    const { node } = this.source;
    let pos = over(this.source.pos);
    if (pos === null || doc.nodeAt(pos) !== node) {
      pos = null;
      // What did not change is the very same as before, wherever it is by now. The same may be there twice.
      doc.descendants((one, at) => {
        if (one === node && (pos === null || Math.abs(at - this.source.pos) < Math.abs(pos - this.source.pos))) pos = at;
        return !one.inlineContent;
      });
    }
    if (pos === null) return null;
    const aim = this.#aim === null || this.#aim === this.source.pos ? null : over(this.#aim);
    const fits = aim !== null && !doc.resolve(aim).parent.inlineContent;
    this.#aim = fits ? aim : this.#copies ? null : pos;
    this.#doc = doc;
    this.source = { node, pos, parts: this.source.parts };
    this.#stands = null;
    this.#draw(doc);
    return this.#drawn;
  }

  #arrange(first = true): void {
    const { view } = this;
    const room = () => view.dom.querySelector('.ed-room');
    const was = room()?.getBoundingClientRect().top;
    const before = this.#others.now(this.#copies ? null : this.source.pos);
    this.#others.stop();
    this.#draw(this.#doc);
    view.setProps({ decorations: (state) => this.#drawnIn(state.doc) });
    const there = room();
    // Taken by its middle, a high one has the room under the hand, and not where it began.
    if (first && there && this.#card.cut.top) scrollerOf(view.dom).scrollTop += there.getBoundingClientRect().top - this.#card.top;
    this.#others.go(before);
    this.#stands = null;
    if (!there) return;
    const { top } = there.getBoundingClientRect();
    if (still()) return;
    if (was === undefined) there.animate({ opacity: [0, 1] }, 160);
    else there.animate(...sprung((left) => ({ translate: `0 ${(was - top) * left}px` }), ASIDE));
  }

  /** `over`: whether the text is under it. */
  move(at: Point, over: boolean, copies: boolean): void {
    const now = performance.now();
    this.#pace.x.add(at.x, now);
    this.#pace.y.add(at.y, now);
    this.#way = Math.sign(at.y - this.#at.y) || this.#way;
    this.#at = at;
    this.#card.go(at);
    const other = copies !== this.#copies;
    this.#over = over;
    this.#copies = copies;
    this.#look(other);
  }

  /** The text is another one: whether it is still in it. */
  changed(): boolean {
    const { doc } = this.view.state;
    if (doc !== this.#doc) return false;
    if (this.#seen === doc) return true;
    this.#seen = doc;
    const source = standingAt(this.view, this.source.node, this.source.pos);
    if (!source) return false;
    this.source = source;
    this.#look();
    return true;
  }

  get at(): Point { return this.#at; }

  /** Before it and behind it is the same place, as long as it is away. */
  #meant(pos: number | null): number | null {
    const { pos: home, node } = this.source;
    if (this.#copies) return pos;
    return pos === null || pos === home + node.nodeSize ? home : pos;
  }

  #look(other = false): void {
    const aim = this.#meant(this.#over ? this.#found() : null);
    if (aim === this.#aim && !other) return;
    this.#aim = aim;
    this.#arrange(false);
  }

  /** The edge that goes ahead says where it would go, as soon as it is past the middle of another. */
  #found(): number | null {
    const { dom } = this.view;
    const zero = dom.getBoundingClientRect().top;
    // A little less than the edge, so that a hand that trembles does not send the others to and fro.
    const less = Math.min(16, this.#card.cut.high / 3);
    const y = (this.#way > 0 ? this.#card.bottom - less : this.#way < 0 ? this.#card.top + less : this.#at.y) - zero;
    const there = this.#stands ? null : dom.querySelector('.ed-room');
    if (there) {
      const { top, bottom } = there.getBoundingClientRect();
      const off = zero + onItsWay(there, dom);
      this.#stands = { top: top - off, bottom: bottom - off };
    }
    const room = this.#stands;
    if (room && this.#aim !== null && y >= room.top && y <= room.bottom) return this.#aim;
    return this.#field.aim(y, this.source, this.#copies) ?? this.#aim;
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
    if (scroller.scrollTop === was) return;
    this.#way = Math.sign(deep);
    this.#look();
  };

  /** Let go: there, or back where it was. */
  drop(): void {
    const { view, source } = this;
    const aim = this.#aim;
    const now = performance.now();
    const thrown = { x: this.#pace.x.of(now), y: this.#pace.y.of(now) };
    const before = this.#others.now(this.#copies ? null : source.pos);
    this.#end();
    if (aim === null || (!this.#copies && aim === source.pos)) {
      this.#others.stop();
      this.#undraw();
      // What holds it may be about to go aside.
      const span = seenOf(source);
      this.#others.go(before);
      this.#card.land(this.#copies ? [] : source.parts, span, thrown);
      return;
    }
    this.#others.stop();
    // A move is undone by itself, and not with what was typed before it.
    endStep(view);
    const { tr } = view.state;
    if (!this.#copies) NodeSelection.create(tr.doc, source.pos).replace(tr);
    const at = tr.mapping.map(aim);
    tr.insert(at, source.node);
    tr.setSelection(source.node.isAtom && NodeSelection.isSelectable(source.node) ? NodeSelection.create(tr.doc, at) : Selection.near(tr.doc.resolve(at + source.node.nodeSize), -1));
    view.dispatch(tr.setMeta('uiEvent', 'drop'));
    this.#undraw();
    view.focus();
    const there = view.state.doc.nodeAt(at);
    // What React draws of it is only there in a moment, and nothing has been painted yet.
    requestAnimationFrame(() => {
      const placed = there && !view.isDestroyed && view.state.doc.nodeAt(at) === there ? standingAt(view, there, at) : null;
      const span = placed && seenOf(placed);
      this.#others.go(before);
      this.#card.land(placed?.parts ?? [], span, thrown);
    });
  }

  #undraw(): void { if (!this.view.isDestroyed) this.view.setProps({ decorations: undefined }); }

  #end(): void {
    cancelAnimationFrame(this.#frame);
    delete document.documentElement.dataset.carried;
  }

  /** The text is gone, or the block. */
  leave(): void { this.#end(); this.#undraw(); this.#card.element.remove(); }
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
