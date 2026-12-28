// A block on its way to another place. It is lifted as large as it is and goes
// with the pointer. A line shows where it would go, and is all that moves of the
// text until then. Once it is let go it falls into its place, and the others make
// room. All of it hangs on pointer events, for a mouse as for a finger: what the
// browser has for dragging draws a picture of its own and says only now and then
// where the pointer is. The text itself belongs to ProseMirror, so nothing is
// written on it: what moves or pales in it is animated.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import { still } from '#ui/hooks.ts';
import { isMac } from '#ui/keys.ts';
import { Pace, spring, sprung } from '#ui/spring.ts';
import { frameOf, onScroll, scrollerOf } from '../scroll.ts';
import { Field, onItsWay, seenOf, standingAt, type Aim, type Span, type Standing } from './aim.ts';
import { twinOf } from './blocks.ts';
import { endStep } from './paste.ts';

interface Point { x: number; y: number }

/** Of a block that is higher only so much goes along, around where it was taken. Nothing is made smaller. */
const MOST_HIGH = 200;
/** Its paper goes past it by so much. */
const EDGES = 8;
/** A mouse that moved so far means to drag, and a finger that moved so far before its time to scroll. */
const MEANT = 3;
const STRAYED = 8;
const HOLD_MS = 260;
/** Where it was taken it stays behind so pale. */
const PALE = 0.3;
/** So far past the middle of another the line goes on, so that a hand that trembles does not send it to and fro. */
const PAST = 2;
/** So far from the only one that it is beside. */
const BESIDE = 6;
/** So near to an end of what is seen the text begins to scroll. */
const EDGE = 96;
const FASTEST = 1100;
/** Past the end it goes faster still, up to so many times as deep. */
const DEEPEST = 1.6;
const RAMP_MS = 500;
/** How it falls, how the others make way, how it comes off the page, and how the line goes. */
const FALL = { response: 0.3, damping: 0.82 };
const ASIDE = { response: 0.3, damping: 0.95 };
const LIFT = { response: 0.18, damping: 0.75 };
const GLIDE = { response: 0.15, damping: 1 };
/** So high it hangs over the page. */
const HANGS = 3;
/** A picture is seen about so long after it was drawn: by then the hand is further on. No guess goes further than so many pixels. */
const AHEAD_MS = 17;
const MOST_AHEAD = 40;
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
    // What plays would be fetched once more, so only the picture that is seen of it goes along.
    if (one instanceof HTMLMediaElement) {
      other.removeAttribute('src');
      for (const source of other.querySelectorAll('source')) source.removeAttribute('src');
    }
    if (one instanceof HTMLVideoElement && one.readyState >= one.HAVE_CURRENT_DATA && one.videoWidth) {
      const still = document.createElement('canvas');
      [still.width, still.height] = [one.videoWidth, one.videoHeight];
      still.style.cssText = `display: block; width: ${one.offsetWidth}px; height: ${one.offsetHeight}px; border-radius: ${getComputedStyle(one).borderRadius}`;
      still.getContext('2d')?.drawImage(one, 0, 0);
      if (at) other.replaceWith(still); else return still;
    }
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

/** What is seen of the text. Safari on a phone lays the keyboard over it, and what is behind that is not. */
function seenIn(view: EditorView): { top: number; bottom: number } {
  const { top, bottom } = frameOf(view.dom);
  const seen = window.visualViewport;
  return { top, bottom: seen ? Math.min(bottom, seen.offsetTop + seen.height) : bottom };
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
    // As wide as what holds it, which is not always the text itself.
    const holder = parts[0]!.parentElement!;
    const { paddingLeft, paddingRight } = getComputedStyle(holder);
    const left = holder.getBoundingClientRect().left + holder.clientLeft + Number.parseFloat(paddingLeft);
    const width = holder.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight);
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

  /** `soon`: where the hand will be when this is seen. */
  go(at: Point, soon = at): void {
    this.#at = soon;
    this.element.style.translate = `${soon.x}px ${soon.y}px`;
  }

  /** Falls to where the block stands, on from as fast as the hand was, and becomes it. `from`: how much is seen of that until then. */
  land(view: EditorView, parts: HTMLElement[], from: number, span: Span | null, thrown: Point): void {
    if (still() || !span) { this.element.remove(); return; }
    this.#follow(view, parts[0]!);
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
    for (const part of parts) part.animate({ opacity: [from, 1] }, { duration: 60, delay: swap - 20, fill: 'backwards' });
    void this.element.animate({ opacity: [1, 0] }, { duration: 90, delay: swap, fill: 'forwards' }).finished.finally(() => this.element.remove());
  }

  /** The text may go on scrolling while it falls, or somebody write above it. */
  #follow(view: EditorView, part: HTMLElement): void {
    const rests = () => part.getBoundingClientRect().top - onItsWay(part, view.dom);
    const was = rests();
    const step = () => {
      if (!this.element.isConnected) return;
      if (part.isConnected) this.element.style.top = `${rests() - was}px`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}

type Before = Map<HTMLElement, { top: number; holder: HTMLElement | null }>;

/** Where the others are, near what is seen, and with what holds them: that one takes them along when it moves. */
function standsNow(field: Field, but: number | null): Before {
  const before: Before = new Map();
  const add = (parent: ProseMirrorNode, start: number, holder: HTMLElement | null) => {
    for (const { node, pos, parts } of field.within(parent, start)) {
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
  add(field.view.state.doc, 0, null);
  return before;
}

/** They have been put elsewhere at once. What is seen of it is that they go there. */
function settle(before: Before): void {
  if (still()) return;
  const moved = new Map<HTMLElement, number>();
  for (const [part, { top }] of before) if (part.isConnected) moved.set(part, top - part.getBoundingClientRect().top);
  for (const [part, by] of moved) {
    const { holder } = before.get(part)!;
    const own = by - (holder ? moved.get(holder) ?? 0 : 0);
    if (Math.abs(own) >= 1) part.animate(...sprung((left) => ({ translate: `0 ${own * left}px` }), ASIDE));
  }
}

/** Where it would go. It glides from one place to the next, and can be called elsewhere on the way. */
class Line {
  readonly element = document.createElement('div');
  #going: Animation | null = null;
  #on = false;

  constructor(host: HTMLElement) {
    this.element.className = 'ed-aim';
    host.append(this.element);
  }

  /** `left` and `top`: from the corner of what it lies in. */
  show(to: { left: number; top: number; width: number } | null): void {
    const { element } = this;
    const was = this.#on;
    this.#on = Boolean(to);
    if (!to) { delete element.dataset.on; return; }
    const { translate, width } = getComputedStyle(element);
    const [x = 0, y = 0] = translate.split(' ').map((one) => Number.parseFloat(one) || 0);
    const wide = Number.parseFloat(width) || 0;
    this.#going?.cancel();
    element.style.translate = `${to.left}px ${to.top}px`;
    element.style.width = `${to.width}px`;
    element.dataset.on = '';
    if (still()) return;
    this.#going = was
      ? element.animate(...sprung((left) => ({ translate: `${to.left + (x - to.left) * left}px ${to.top + (y - to.top) * left}px`, width: `${Math.max(0, to.width + (wide - to.width) * left)}px` }), GLIDE))
      // It comes where it is, and grows from its ring.
      : element.animate(...sprung((left) => ({ width: `${to.width * (1 - left * 0.4)}px` }), GLIDE));
  }
}

/** One block from when it is taken until it is let go. */
class Carrying {
  readonly #field: Field;
  readonly #card: Card;
  readonly #line: Line;
  readonly #pace = { x: new Pace(), y: new Pace() };
  readonly #watch: ResizeObserver;
  readonly #unhear: () => void;
  /** Lies over the page, so that the hand looks the same everywhere and nothing under it stirs. To say so of all that is on the page takes longer than a picture. */
  readonly #hand = document.createElement('div');
  #pale: Animation[] = [];
  #aim: Aim | null = null;
  #at: Point;
  #over = true;
  #copies = false;
  /** Whether what is carried is drawn ahead of the hand, since when. */
  #ahead = 0;
  #frame = 0;
  #then = 0;
  #since = 0;
  #doc: ProseMirrorNode;

  constructor(private view: EditorView, private host: HTMLElement, private source: Standing, span: Span, at: Point) {
    this.#field = new Field(view);
    this.#at = at;
    this.#doc = view.state.doc;
    this.#card = new Card(view, source, span, at, host);
    this.#line = new Line(host);
    this.#fade();
    document.documentElement.dataset.carried = '';
    this.#hand.className = 'ed-hand';
    // What lies over all of it is no part of what scrolls.
    this.#hand.addEventListener('wheel', (event) => {
      if (event.ctrlKey) return;
      // Where the page itself scrolls it would do so once more.
      event.preventDefault();
      scrollerOf(view.dom).scrollTop += event.deltaY * (event.deltaMode ? 20 : 1);
    }, { passive: false });
    host.append(this.#hand);
    this.#unhear = onScroll(scrollerOf(view.dom), () => this.#look());
    // A picture may only come now, and what is under it goes down.
    this.#watch = new ResizeObserver(() => { this.#field.forget(); this.#look(true); });
    this.#watch.observe(view.dom);
    this.#frame = requestAnimationFrame(this.#step);
  }

  /** Where it was taken it is pale, but not when it stays there. */
  #fade(): void {
    for (const one of this.#pale) one.cancel();
    this.#pale = this.#copies ? [] : this.source.parts.map((part) => part.animate({ opacity: PALE }, { duration: still() ? 0 : 120, fill: 'forwards' }));
  }

  /** `over`: whether the text is under it. `soon`: where the hand is on its way to. */
  move(at: Point, over: boolean, copies: boolean, soon = at): void {
    const now = performance.now();
    this.#pace.x.add(at.x, now);
    this.#pace.y.add(at.y, now);
    this.#at = at;
    this.#over = over;
    this.#card.go(at, soon);
    this.#ahead = soon === at ? 0 : now;
    if (copies !== this.#copies) {
      this.#copies = copies;
      this.#fade();
      this.#hand.toggleAttribute('data-copies', copies);
    }
    this.#look();
  }

  /** Where it stands by now. */
  get pos(): number { return this.source.pos; }

  /** Somebody else has written meanwhile: whether it is still there. */
  changed(): boolean {
    const { doc } = this.view.state;
    const before = this.#doc;
    if (doc === before) return true;
    this.#doc = doc;
    let found: number | null = null;
    // What did not change is the very same as before, wherever it is by now.
    doc.descendants((node, pos) => {
      if (node === this.source.node) found = pos;
      return found === null && !node.inlineContent;
    });
    const source = found === null ? this.#written(before, doc) : standingAt(this.view, this.source.node, found);
    if (!source) return false;
    const same = source.parts.every((part, at) => part === this.source.parts[at]);
    this.source = source;
    if (!same) this.#fade();
    this.#look(true);
    return true;
  }

  /** Somebody wrote in it: what stands for it on the page is still the same. That may have gone to another as well, but not to one that was there before. */
  #written(before: ProseMirrorNode, doc: ProseMirrorNode): Standing | null {
    const { node: { type }, parts: [first] } = this.source;
    const others = new Set<ProseMirrorNode>();
    before.descendants((node) => { others.add(node); return !node.inlineContent; });
    let source: Standing | null = null;
    doc.descendants((node, pos) => {
      if (source) return false;
      if (node.type === type && !others.has(node)) {
        const one = standingAt(this.view, node, pos);
        if (one?.parts[0] === first) source = one;
      }
      return !node.inlineContent;
    });
    return source;
  }

  #look(anew = false): void {
    const aim = this.#over ? this.#found() : null;
    if (!anew && aim?.pos === this.#aim?.pos) return;
    this.#aim = aim;
    this.#draw();
  }

  #found(): Aim | null {
    const { source } = this;
    const { top, bottom } = seenIn(this.view);
    // Past the upper or lower end of what is seen, the last that is seen there is meant.
    const y = Math.max(top, Math.min(bottom, this.#at.y)) - this.view.dom.getBoundingClientRect().top;
    const at = (y: number) => {
      const aim = this.#field.aim(y, source);
      // Where it stands already there is nothing to show.
      return aim && !this.#copies && (aim.pos === source.pos || aim.pos === source.pos + source.node.nodeSize) ? null : aim;
    };
    for (const near of [at(y - PAST), at(y + PAST)]) if (near?.pos === this.#aim?.pos) return near;
    return at(y);
  }

  #draw(): void {
    const aim = this.#aim;
    const [above, below] = [aim?.above && this.#field.span(aim.above), aim?.below && this.#field.span(aim.below)];
    const beside = above ?? below;
    if (!beside) { this.#line.show(null); return; }
    const [box, text] = [this.host.getBoundingClientRect(), this.view.dom.getBoundingClientRect()];
    const y = above && below ? (above.bottom + below.top) / 2 : above ? above.bottom + BESIDE : below!.top - BESIDE;
    this.#line.show({ left: Math.round(beside.left - box.left), top: Math.round(y + text.top - box.top), width: Math.round(beside.right - beside.left) });
  }

  /** At the upper and lower end of what is seen the text goes on, faster the nearer. */
  #step = (now: number): void => {
    this.#frame = requestAnimationFrame(this.#step);
    const past = Math.min(64, now - (this.#then || now));
    this.#then = now;
    // The hand has stopped: there it is.
    if (this.#ahead && performance.now() - this.#ahead > AHEAD_MS) { this.#ahead = 0; this.#card.go(this.#at); }
    const { top, bottom } = seenIn(this.view);
    const { y } = this.#at;
    const deep = !this.#over ? 0 : y < top + EDGE ? (y - top - EDGE) / EDGE : y > bottom - EDGE ? (y - bottom + EDGE) / EDGE : 0;
    if (!deep) { this.#since = 0; return; }
    // Taken there, it may only be on its way out.
    this.#since ||= now;
    const pace = Math.sign(deep) * Math.min(DEEPEST, Math.abs(deep)) ** 2 * FASTEST * Math.min(1, (now - this.#since) / RAMP_MS);
    const scroller = scrollerOf(this.view.dom);
    const was = scroller.scrollTop;
    scroller.scrollTop += Math.round((pace * past) / 1000);
    if (scroller.scrollTop !== was) this.#look();
  };

  /** Let go: there, or back where it was. */
  drop(): void {
    const { view, source } = this;
    const aim = this.#aim;
    const now = performance.now();
    const thrown = { x: this.#pace.x.of(now), y: this.#pace.y.of(now) };
    if (!aim) {
      this.#end();
      this.#card.land(view, source.parts, this.#copies ? 1 : PALE, seenOf(source), thrown);
      return;
    }
    const before = standsNow(this.#field, this.#copies ? null : source.pos);
    this.#end();
    // A move is undone by itself, and not with what was typed before it.
    endStep(view);
    const { tr } = view.state;
    if (!this.#copies) NodeSelection.create(tr.doc, source.pos).replace(tr);
    const at = tr.mapping.map(aim.pos);
    tr.insert(at, this.#copies ? twinOf(source.node) : source.node);
    tr.setSelection(source.node.isAtom && NodeSelection.isSelectable(source.node) ? NodeSelection.create(tr.doc, at) : Selection.near(tr.doc.resolve(at + source.node.nodeSize), -1));
    view.dispatch(tr.setMeta('uiEvent', 'drop'));
    view.focus();
    const there = view.state.doc.nodeAt(at);
    // What React draws of it is only there in a moment, and nothing has been painted yet.
    requestAnimationFrame(() => {
      const placed = there && !view.isDestroyed && view.state.doc.nodeAt(at) === there ? standingAt(view, there, at) : null;
      // What holds it may be about to go aside.
      const span = placed && seenOf(placed);
      settle(before);
      this.#card.land(view, placed?.parts ?? [], 0, span, thrown);
    });
  }

  #end(): void {
    cancelAnimationFrame(this.#frame);
    this.#watch.disconnect();
    this.#unhear();
    this.#line.element.remove();
    this.#hand.remove();
    for (const one of this.#pale) one.cancel();
    delete document.documentElement.dataset.carried;
  }

  /** The text is gone, or the block. */
  leave(): void { this.#end(); this.#card.element.remove(); }
}

/** Where the hand will be in a moment. The browser guesses that from how it went so far. */
function soonAt(event: PointerEvent, at: Point): Point {
  const next = event.getPredictedEvents?.().findLast((one) => one.timeStamp - event.timeStamp <= AHEAD_MS);
  if (!next || still()) return at;
  const [x, y] = [next.clientX - at.x, next.clientY - at.y];
  const less = Math.min(1, MOST_AHEAD / Math.max(1, Math.hypot(x, y)));
  return { x: at.x + x * less, y: at.y + y * less };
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

/** Lets the blocks of a text be carried about. `field`: how far around the text it is still meant. `onHeld`: a finger stayed on one, and let it go again. */
export function carryBlocks(view: EditorView, host: HTMLElement, field: HTMLElement, onCarry: (on: boolean) => void, onHeld: (at: Point, pos: number) => void): { grip: (grip: HTMLElement, pos: () => number | null) => () => void; changed: () => void; stop: () => void } {
  let now: Carrying | null = null;
  /** Ends what is heard of the pointer that is down. */
  let quit: (() => void) | null = null;

  /** Up and down there is no way out of it: whoever goes past its end wants to go on. */
  const over = ({ x }: Point) => {
    const { left, right } = field.getBoundingClientRect();
    return x >= left && x <= right;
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
    // That asks for a menu, and nobody is told when it is let go.
    if (isMac && event.ctrlKey) return;
    quit?.();
    const { pointerId } = event;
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
      // It was let go where nobody heard of it.
      if (!next.buttons) { end('back'); return; }
      at = { x: next.clientX, y: next.clientY };
      if (!now && held) { if (far() > STRAYED) end('leave'); return; }
      if (!now && far() < MEANT) return;
      if (!now) begin();
      moved ||= far() >= MEANT;
      now?.move(at, over(at), copies(next), soonAt(next, at));
    });
    all('pointerup', (next) => {
      if (next.pointerId !== pointerId) return;
      at = { x: next.clientX, y: next.clientY };
      const stayed = now && held && !moved ? now.pos : null;
      if (stayed === null) now?.move(at, over(at), copies(next));
      end(stayed === null ? 'drop' : 'back');
      // Held and let go again, it is asked what can be done with it.
      if (stayed !== null) onHeld(at, stayed);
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
