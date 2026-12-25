/**
 * The room a keyboard on the screen leaves.
 *
 * Other browsers make the page smaller for it, as `theme.js` asks them to.
 * Safari on a phone lays the keyboard over the page, and pushes the page up
 * until the caret shows. Asked for a smaller page (27.3 and later) it does
 * both, and leaves a strip as high as its own bars empty. So there the app is
 * fitted into what is seen: `--high` is how far the page was pushed, `--tall`
 * what is seen of it and `--low` what is hidden below.
 *
 * Where the whole page scrolls (scroll.ts) Safari may push as it likes: the text
 * is as long as before, and only what stands at an edge of it follows.
 *
 * `data-keys` is on the page for as long as there is a keyboard, in any browser.
 */

import { still } from '#ui/hooks.ts';
import { sprung } from '#ui/spring.ts';
import { frameOf, scrollerOf } from './scroll.ts';

/** Lower than any keyboard. The row of keys that a real one brings along is not one. */
const LEAST_PX = 100;
/** For so long after a field was tapped a keyboard is taken to be on its way. */
const COMES_MS = 1000;
/** Some keyboards say late how high they are, and some without an event: looked at every frame, and then now and then. */
const CLOSELY_MS = 300;
const WATCH_MS = 3000;
const WATCH_EVERY_MS = 100;
/** Safari says a while after a keyboard has gone that it has. */
const GONE_MS = 600;
/** Between what is written in and the edge of what is seen. */
const APART_PX = 12;
const TAP_MOST_MS = 500;
const TAP_MOST_PX = 10;
/** Safari tells of a page pushed up on its way to where it scrolls to instead. Only what stays is meant. */
const STEADY_MS = 700;
const SETTLED_MS = 100;
/** A tap is told as a press and a click only once the finger has been lifted, by some browsers a while after. */
const CLICK_MS = 300;
/** How high the last one was, to know where the next will lie. Until there was one, about as high as they are. */
const LAST = 'keys-high';
const ABOUT = 0.43;
/** Between a line and the keyboard. */
const LINE_PX = 48;
/** All of Safari stops while it brings the keyboard. What has set out by then is not seen to go, but to have gone. */
const STOPS_MS = 40;
/** So long after a field was left does the keyboard set out. */
const GOES_MS = 80;
/** So many of the screen's pictures pass at most before something sets out. */
const FRAMES = 14;
const NO_LETTERS = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
/** What says where the letters of a field are. */
const LIKE = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-feature-settings', 'letter-spacing', 'line-height', 'text-align', 'text-indent', 'text-autospace', 'direction', 'padding', 'border'];
/** These let the caret be put somewhere. */
const CARET = new Set(['text', 'search', 'url', 'tel', 'password', 'textarea']);

/** Told right before the room changes, for whatever moves with it. */
const ROOM = 'room';

/** `then`, once Safari has stopped for the keyboard and goes on. */
function afterStop(then: () => void): void {
  let [before, left, stopped] = [now(), FRAMES, false];
  const next = () => requestAnimationFrame(() => {
    const time = now();
    left -= 1;
    if (stopped || !left) return then();
    stopped = time - before > STOPS_MS;
    before = time;
    next();
  });
  next();
}

/** It goes to its new place when the room changes, instead of being there. `held`: it goes up with a keyboard that is only on its way. */
export function glides(ref: React.RefObject<HTMLElement | null>, how: KeyframeAnimationOptions, held = false): () => void {
  let glide: Animation | undefined;
  let waits = false;
  const move = () => {
    if (waits) return;
    waits = true;
    const from = ref.current?.getBoundingClientRect().top ?? 0;
    requestAnimationFrame(() => {
      waits = false;
      glide?.cancel();
      const way = from - (ref.current?.getBoundingClientRect().top ?? from);
      if (Math.abs(way) <= 1 || still()) return;
      const comes = page.hasAttribute('data-keys');
      const one = glide = ref.current!.animate({ translate: [`0 ${way}px`, '0 0'] }, held && !comes ? { ...how, delay: GOES_MS, fill: 'backwards' } : how);
      const there = window.innerHeight - (window.visualViewport?.height ?? 0) > LEAST_PX;
      if (!held || there || !comes || !isPhoneSafari()) return;
      one.pause();
      afterStop(() => { if (one === glide) one.play(); });
    });
  };
  window.addEventListener(ROOM, move);
  return () => window.removeEventListener(ROOM, move);
}

const page = document.documentElement;
const now = () => performance.now();
/** Safari on a phone, whatever it is called there. */
export const isPhoneSafari = () => CSS.supports('-webkit-touch-callout', 'none');
/** What lies over the page. */
const OVER = 'dialog, .under, .hang, .dock';

/** It lies in what scrolls with the whole page. */
const flows = (field: Element) => scrollerOf(field) === page && field.closest('.sheet, .guest') !== null && !field.closest('dialog, .under, .dock, .hang');

export const takesLetters = (node: EventTarget | null): node is HTMLElement =>
  node instanceof HTMLInputElement ? !NO_LETTERS.has(node.type) && !node.readOnly : node instanceof HTMLTextAreaElement || (node instanceof HTMLElement && node.isContentEditable);

/** The way of a sheet is not for what is written in it to be brought to sight. */
const scrolls = (node: Element) => !node.matches('.hang-way') && node.scrollHeight > node.clientHeight + 1 && /auto|scroll/u.test(getComputedStyle(node).overflowY);
function scrollersOf(node: Element | null): Element[] {
  const all = [];
  for (let at = node; at && at !== document.body; at = at.parentElement) if (scrolls(at)) all.push(at);
  return all;
}

/** What it lies on. All of that moves with it. */
const groundOf = (field: Element) => field.closest<HTMLElement>('.page, .scroll > *');
/** What is on its way, see `rise`, and where its top is by then with nothing scrolled. */
let going: { ground: HTMLElement; box: Element; at: number } | null = null;
/** How far it still has to go. Not asked of its style, which in Safari may be ahead of where it is drawn. */
const onItsWay = (field: Element): number => (going && going.ground === groundOf(field) ? going.ground.getBoundingClientRect().top + going.box.scrollTop - going.at : 0);
/** Where the caret will be, and with it what belongs to it: the field's label over it and the form's button under it. */
function wanted(field: HTMLElement): { top: number; bottom: number; on: number } {
  const at = seenAt(field);
  const way = onItsWay(field);
  return { top: at.top - way, bottom: at.bottom - way, on: at.on - way };
}
function seenAt(field: HTMLElement): { top: number; bottom: number; on: number } {
  if (field.isContentEditable) {
    const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
    const around = range && (range.startContainer instanceof Element ? range.startContainer.childNodes[range.startOffset] ?? range.startContainer : range.startContainer);
    const { top, bottom } = range?.getClientRects()[0] ?? (around instanceof Element ? around : around?.parentElement ?? field).getBoundingClientRect();
    return { top, bottom, on: bottom };
  }
  const { top, bottom } = field.getBoundingClientRect();
  const label = (field as HTMLInputElement).labels?.[0]?.getBoundingClientRect().top ?? top;
  return { top: Math.min(top, label), bottom, on: field.closest('form')?.querySelector('[type=submit]')?.getBoundingClientRect().bottom ?? bottom };
}

/** Scrolls what is written in to where it is seen, with the form's button if there is room for both. */
function bring(field: HTMLElement, from: number, to: number): void {
  const [box] = scrollersOf(field);
  if (!box) return;
  // Not what lies under the line at the top.
  const seen = box === scrollerOf(field) ? frameOf(field) : box.getBoundingClientRect();
  const { top, bottom, on } = wanted(field);
  const spare = Math.min(seen.bottom, to) - Math.max(seen.top, from) - (Math.max(bottom, on) - top);
  const apart = spare < 0 ? APART_PX : Math.min(APART_PX, spare / 2);
  const [first, last] = [Math.max(seen.top, from) + apart, Math.min(seen.bottom, to) - apart];
  const end = spare < 0 ? Math.min(bottom, top + last - first) : Math.max(bottom, on);
  // One that is higher than the room stays where most of the room shows it.
  if (spare < 0 && top < first && bottom > (first + last) / 2) return;
  if (end > last) box.scrollTop += end - last;
  else if (top < first) box.scrollTop -= first - top;
}

export function watchKeyboard(): void {
  const seen = window.visualViewport;
  if (!seen || !navigator.maxTouchPoints) return;
  /** What is seen of the page while nobody writes. */
  let rest = seen.height;
  let wide = window.innerWidth;
  let comes = 0;
  let had = { keys: false, high: 0, tall: 0, low: 0, seen: 0 };
  let frame = 0;
  let flow = false;
  let gone = 0;
  let pushed = { by: 0, since: 0 };
  let settled = 0;
  /** A button is being pressed. Leaving the field for it may mean that no keyboard is awaited any more. */
  let pressed = false;
  let letting = 0;
  /** What was written in last, and what it scrolls in. */
  let last: HTMLElement | null = null;
  /** Where the page stays while a field over it is written in. */
  let stays: { field: HTMLElement; at: number } | null = null;
  /** Written in now or last: a field of the comments' sheet, which sets out with the keyboard. */
  let sheet = false;
  let goes = false;

  /** What the keyboard hides. Safari only says so once it is there, or gone. */
  const covers = (field: Element | null): number => {
    const told = window.innerHeight - seen.height;
    const there = told > LEAST_PX;
    if (field) { sheet = field.closest('.dock') !== null; goes = false; } else if (!there) goes = false; else if (had.keys && sheet) goes = true;
    if (!sheet || !isPhoneSafari()) return told;
    if (goes) return 0;
    if (there || !field) return told;
    try {
      if (now() < comes) return Number(localStorage.getItem(LAST)) || told;
      // None came: there are real keys.
      localStorage.removeItem(LAST);
    } catch { /* it is seen when it is there */ }
    return told;
  };

  const look = () => {
    // Drawn larger with two fingers: it is seen in part because somebody wants to.
    if (seen.scale > 1.01) return;
    // What is pressed must still be there when the click comes.
    if (pressed) return;
    const at = document.activeElement;
    const field = takesLetters(at) ? at : null;
    if (field) { flow = flows(field); last = field; }
    if (window.innerWidth !== wide) { wide = window.innerWidth; rest = had.keys ? Infinity : seen.height; }
    const hidden = covers(field);
    const height = window.innerHeight - hidden;
    const there = Math.max(hidden, rest - height) > LEAST_PX;
    // Whoever leaves a field for a button must still find it where it was, so nothing moves before the keyboard has gone.
    const keys = there ? had.keys || field !== null || at instanceof HTMLIFrameElement : field !== null && now() < comes;
    const over = hidden > LEAST_PX || (keys && hidden > 1);
    // With the field left, the page is back at once, and Safari tells of the push until the keyboard has gone.
    const old = flow && !field && !(at instanceof HTMLIFrameElement);
    const by = over && !old ? Math.max(0, seen.offsetTop) : 0;
    if (by !== pushed.by) { pushed = { by, since: now() }; if (flow) window.setTimeout(look, STEADY_MS); }
    // Where the page was scrolled by us, Safari does not scroll.
    const sure = now() - rose < COMES_MS;
    const high = flow && by && !sure && now() - pushed.since < STEADY_MS - 1 ? had.high : by;
    const fits = over && !flow;
    const next = { keys, high, tall: fits ? height : 0, low: over ? Math.max(0, hidden - high) : 0, seen: height };
    if (next.keys === had.keys && next.high === had.high && next.low === had.low && next.tall === had.tall && next.seen === had.seen) return;
    const [before, room] = [had, next.keys !== had.keys || (keys && next.seen !== had.seen)];
    had = next;
    if (keys && hidden > LEAST_PX) try { localStorage.setItem(LAST, String(Math.round(hidden))); } catch { /* then it is guessed again */ }
    if (room) window.dispatchEvent(new Event(ROOM));
    const box = before.keys && !keys && last?.isConnected ? scrollerOf(last) as HTMLElement : null;
    const was = box?.scrollTop ?? 0;
    page.toggleAttribute('data-keys', keys);
    for (const [name, value] of [['--high', high], ['--low', next.low]] as const) {
      if (over) page.style.setProperty(name, `${value}px`); else page.style.removeProperty(name);
    }
    if (fits) page.style.setProperty('--tall', `${next.tall}px`); else page.style.removeProperty('--tall');
    if (fits !== (before.tall > 0)) for (const kind of ['touchstart', 'touchmove'] as const) {
      if (fits) document.addEventListener(kind, hold, { passive: kind === 'touchstart', capture: true }); else document.removeEventListener(kind, hold, { capture: true });
    }
    // The end of a text comes down with the keyboard that it stood on.
    if (box) {
      box.style.paddingBottom = '';
      const text = groundOf(last!);
      if (text && !still() && Math.abs(box.scrollTop - was) >= 1) void slide(text, box.scrollTop - was);
    }
    // The keyboard has gone, and so has the push. Safari still draws the line as high as it was then.
    if (before.keys && !keys && flow && isPhoneSafari()) stir();
    if (!field || !keys || flow) return;
    // The page was pushed up for the caret. It is scrolled there instead, so that what is over it stays.
    if (high > before.high) { const [box] = scrollersOf(field); if (box) box.scrollTop += high - before.high; }
    // In a text the caret is only put where the finger was once the field is chosen.
    if (room && (there || !field.isContentEditable)) show(field);
  };
  const show = (field: HTMLElement, next = false) => {
    // Out of sight for as long as Safari looks, see `calmly`.
    if (flow) return;
    if (field.style.transform) return void requestAnimationFrame(() => show(field, next));
    if (next) window.dispatchEvent(new Event(ROOM));
    bring(field, had.high, had.high + had.seen);
  };
  // Something is said under a field, and its button moves down.
  const grown = new ResizeObserver(() => { const field = document.activeElement; if (had.keys && takesLetters(field) && !field.isContentEditable) show(field); });
  const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; look(); }); };
  const rested = () => {
    window.clearTimeout(gone);
    gone = window.setTimeout(() => { if (!takesLetters(document.activeElement) && seen.scale <= 1.01) rest = seen.height; look(); }, GONE_MS);
  };

  const nudge = () => {
    window.clearTimeout(settled);
    if (had.keys && flow && isPhoneSafari()) settled = window.setTimeout(stir, SETTLED_MS);
  };
  window.addEventListener('scroll', () => {
    // Safari does not say that a field was left when it goes with the sheet it was in.
    if (stays && document.activeElement !== stays.field) stays = null;
    if (stays && Math.abs(window.scrollY - stays.at) > 1) window.scrollTo({ top: stays.at, behavior: 'instant' });
    if (had.high) soon();
    nudge();
  }, { passive: true });

  // A finger that moves what cannot scroll would push the page about under the keyboard.
  let from = { x: 0, y: 0, may: [] as Element[] };
  const hold = (event: TouchEvent) => {
    const { clientX: x, clientY: y } = event.touches[0]!;
    if (event.type === 'touchstart') { from = { x, y, may: scrollersOf(event.target instanceof Element ? event.target : null) }; return; }
    const down = y - from.y;
    if (!event.cancelable || event.touches.length > 1 || seen.scale > 1.01 || Math.abs(x - from.x) > Math.abs(down) || window.getSelection()?.isCollapsed === false || (down > 0 && event.target instanceof Element && event.target.closest('.hang-way'))) return;
    if (!from.may.some((box) => (down > 0 ? box.scrollTop > 0 : box.scrollTop + box.clientHeight < box.scrollHeight - 1))) event.preventDefault();
  };

  const release = (after: number) => {
    if (!pressed) return;
    window.clearTimeout(letting);
    letting = window.setTimeout(() => { pressed = false; look(); }, after);
  };
  document.addEventListener('pointerdown', ({ target }) => {
    window.clearTimeout(letting);
    pressed = target instanceof Element && target.closest('button, a') !== null;
  }, { capture: true, passive: true });
  document.addEventListener('pointerup', () => release(CLICK_MS), { capture: true, passive: true });
  document.addEventListener('pointercancel', () => release(0), { capture: true, passive: true });
  document.addEventListener('click', () => release(0), { capture: true });

  seen.addEventListener('resize', () => { soon(); rested(); nudge(); });
  seen.addEventListener('scroll', () => { soon(); nudge(); });
  // A field over the page is chosen without Safari looking for it. One with words in it takes the caret to the finger, and Safari with it.
  // Where it is to be written on from the end, the caret is there.
  const plain = ({ target }: Event) => (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && takesLetters(target) && (!target.value || target.closest('.dock')) && target.closest(OVER) ? target : null;
  // One of the page itself comes up to where it can be seen, as a line of a text does.
  const laid = ({ target }: Event) => (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && takesLetters(target) && !target.closest(OVER) && target.closest('.sheet') ? target : null;
  document.addEventListener('touchstart', (event) => { if (plain(event) || laid(event)) touch(event); }, { passive: true });
  document.addEventListener('touchend', (event) => {
    if (event.defaultPrevented) return;
    const [over, field] = [plain(event), laid(event)];
    if (over) choose(event, over);
    else if (field && isPhoneSafari()) {
      const letter = CARET.has(field.type) ? letterAt(field, event.changedTouches[0]!) : null;
      rise(event, field, field.getBoundingClientRect(), () => { field.focus({ preventScroll: true }); if (letter !== null) field.setSelectionRange(letter, letter); });
    }
  }, { passive: false });
  document.addEventListener('focusin', (event) => {
    if (!takesLetters(event.target)) return queueMicrotask(look);
    const field = event.target;
    stays = field.closest(OVER) && scrollerOf(document.body) === page ? { field, at: window.scrollY } : null;
    const began = now();
    const form = field.closest('form');
    grown.disconnect();
    if (form) grown.observe(form);
    if (!had.keys) comes = began + COMES_MS;
    else if (!field.isContentEditable) show(field, true);
    // Before the next frame, and once: from one field to the next both a leaving and a coming are told.
    queueMicrotask(look);
    const watch = () => {
      const past = now() - began;
      if (document.activeElement !== field) return look();
      if (past > WATCH_MS) return;
      look();
      if (past < CLOSELY_MS) requestAnimationFrame(watch); else window.setTimeout(watch, WATCH_EVERY_MS);
    };
    requestAnimationFrame(watch);
  });
  document.addEventListener('focusout', () => { stays = null; queueMicrotask(look); rested(); });
}

/** Where a field was touched, to tell a tap from the beginning of a scroll. */
let touched = { x: 0, y: 0, at: 0 };
/**
 * For the fields of a page that makes room by itself. Safari pushes the page up
 * for a field it is about to cover, and does not take that back when the field
 * has moved. Out of sight for the moment it is chosen, there is nothing to push for.
 */
export const touch = (event: Pick<TouchEvent, 'touches'>) => { const { clientX: x, clientY: y } = event.touches[0]!; touched = { x, y, at: now() }; };
type Lifted = Pick<TouchEvent, 'touches' | 'changedTouches' | 'preventDefault'>;
export const isTap = (event: Lifted): boolean => {
  const finger = event.changedTouches[0]!;
  return !event.touches.length && now() - touched.at <= TAP_MOST_MS && Math.hypot(finger.clientX - touched.x, finger.clientY - touched.y) <= TAP_MOST_PX;
};
/** Whether this chooses a field that nobody was in, in the browser this is all for. */
const chooses = (event: Lifted, field: HTMLElement): boolean => field !== document.activeElement && isPhoneSafari() && (window.visualViewport?.scale ?? 1) <= 1.01 && isTap(event);
const choose = (event: Lifted, field: HTMLElement) => {
  if (!chooses(event, field)) return;
  event.preventDefault();
  field.style.transform = 'translateY(-8000px)';
  field.focus({ preventScroll: true });
  if (field instanceof HTMLTextAreaElement) field.setSelectionRange(field.value.length, field.value.length);
  window.setTimeout(() => { field.style.transform = ''; });
};
export const calmly = {
  onTouchStart: (event: React.TouchEvent) => touch(event.nativeEvent),
  onTouchEnd: (event: React.TouchEvent<HTMLInputElement>) => choose(event.nativeEvent, event.currentTarget),
};

/** Which letter of a field is under a finger. No browser says that of a field, but of the same words in a box that lies over it. */
function letterAt(field: HTMLInputElement | HTMLTextAreaElement, { clientX: x, clientY: y }: Pick<Touch, 'clientX' | 'clientY'>): number {
  const box = document.createElement('div');
  const like = getComputedStyle(field);
  const { top, left, width, height } = field.getBoundingClientRect();
  for (const name of LIKE) box.style.setProperty(name, like.getPropertyValue(name));
  const line = field instanceof HTMLTextAreaElement;
  Object.assign(box.style, {
    position: 'fixed', zIndex: '9999', top: `${top}px`, left: `${left}px`, width: `${width}px`, height: `${height}px`, boxSizing: 'border-box', opacity: '0',
    overflow: 'hidden', overflowWrap: 'break-word', whiteSpace: line ? 'pre-wrap' : 'pre', ...(line ? {} : { lineHeight: `${field.clientHeight}px`, paddingBlock: '0' }),
  });
  box.textContent = field.value;
  document.body.append(box);
  const spot = document.caretPositionFromPoint?.(x, y) ?? document.caretRangeFromPoint?.(x, y);
  const [node, at] = !spot ? [null, 0] : spot instanceof Range ? [spot.startContainer, spot.startOffset] : [spot.offsetNode, spot.offset];
  box.remove();
  return node && node === box.firstChild ? at : field.value.length;
}

/**
 * While there is a keyboard Safari scrolls to the caret and leaves the line at the top undrawn, though it is there.
 * It is drawn again when it moves, be it by a pixel.
 */
function stir(): void {
  page.style.setProperty('--nudge', '-1px');
  requestAnimationFrame(() => requestAnimationFrame(() => page.style.removeProperty('--nudge')));
}

/** When a line rose last. */
let rose = -Infinity;
/**
 * The same for a line of a text, which is where the finger was and would be
 * under the keyboard. It is there at once, above where the keyboard will lie, and
 * is seen to go there while that comes up. So there is nothing to push for, and
 * the line at the top of the page stays where it is.
 *
 * `top` and `bottom`: of that line, or of whatever is chosen, on the screen.
 * `put`: chooses the field, with the caret in it.
 */
export function rise(event: Lifted, field: HTMLElement, { top, bottom }: { top: number; bottom: number }, put: () => void): void {
  const ground = groundOf(field);
  if (!ground || !chooses(event, field)) return;
  let last = 0;
  try { last = Number(localStorage.getItem(LAST)); } catch { /* it is guessed */ }
  const [from, to] = [frameOf(field).top + APART_PX, window.innerHeight - (last || window.innerHeight * ABOUT) - LINE_PX];
  // Also where it is high enough: Safari pushes a little all the same, and in a text goes to where the caret was before.
  event.preventDefault();
  rose = now();
  const box = scrollerOf(field) as HTMLElement;
  let up = 0;
  const lift = (by: number) => {
    const more = by - (box.scrollHeight - box.clientHeight - box.scrollTop);
    // At its end a text has nothing left to scroll. There will be, once the keyboard has made the box smaller.
    if (more > 0) box.style.paddingBottom = `${(Number.parseFloat(box.style.paddingBottom) || 0) + more}px`;
    // Not `scrollBy`, see `scrollOn`.
    box.scrollTop += by;
    up += by;
  };
  // What is higher than all the room there is, is seen where the finger was.
  const short = (at: { top: number; bottom: number }) => Math.max(0, Math.min(Math.ceil(at.bottom - to), Math.floor(at.top - from)));
  lift(short({ top: Math.max(top, event.changedTouches[0]!.clientY - LINE_PX), bottom }));
  // Safari looks for where the finger was, and must not find the text there.
  ground.style.transform = 'translateY(-8000px)';
  const there = box.scrollTop;
  put();
  ground.style.transform = '';
  // It also goes to where the caret was before, whatever it is told.
  box.scrollTop = there;
  // A block may have opened for the caret, which then is somewhere else in it.
  const at = seenAt(field);
  lift(at.bottom < from ? Math.floor(at.top - from) : short(at));
  const arrived = () => {
    if (box === page) stir();
    // A page that was still loading, or that ends sooner than it did, may have moved the caret behind the keyboard.
    const seen = window.visualViewport;
    if (!seen || document.activeElement !== field) return;
    const [caret, end] = [seenAt(field), seen.offsetTop + seen.height];
    const by = Math.min(Math.ceil(caret.bottom + LINE_PX - end), Math.floor(caret.top - from));
    if (caret.bottom <= end || by <= 0) return;
    lift(by);
    if (!still()) void slide(ground, by);
  };
  const moves = Math.abs(up) >= 1 && !still();
  if (!moves) { window.setTimeout(() => arrived(), COMES_MS); return; }
  const one = going = { ground, box, at: ground.getBoundingClientRect().top + box.scrollTop };
  ground.style.translate = `0 ${up}px`;
  afterStop(() => { ground.style.translate = ''; void slide(ground, up).then(() => { if (going === one) going = null; arrived(); }); });
}

/** It is somewhere else at once, and is seen to go there. */
const slide = (ground: HTMLElement, from: number): Promise<unknown> => ground.animate(...sprung((left) => ({ translate: `0 ${(from * left).toFixed(2)}px` }), { response: 0.4 })).finished.catch(() => undefined);
