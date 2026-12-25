// How one page takes the place of another on a phone: from the right where it
// leads on, back to the right where it leads back, as everywhere on a phone. The
// browser draws it from pictures of the two (View Transitions), so neither of
// them has to be there twice. How it looks is in ui/pass.css. On a desk a page
// is simply there.

import { flushSync } from 'react-dom';

import { still } from '#ui/hooks.ts';
import { isNarrow } from '#ui/sheet.ts';

/** `over`: beside the one before, as with the places in the bar at the foot. */
export type Way = 'in' | 'out' | 'over';

/** Said by whoever leads there, for the next page alone. */
let said: Way | undefined;
let way: Way | null = null;
/** Safari shows the page before under a finger that swipes back. It has been seen by then, and does not come twice. */
let seen = false;

/** A step on from where nothing is any more. The finger brought the page to there, and the browser says nothing of it for the rest of the way. */
let further = false;

export const passing = (next: Way): void => { said = next; };
/** The same, where nobody has said anything yet. */
export const passingUnlessSaid = (next: Way): void => { said ??= next; };
export const goesFurther = (): void => { further = true; };
/** How the page that is there now has come. */
export const cameBy = (): Way | null => way;

const STEPS: Record<string, Way | null> = { PUSH: 'in', FORWARD: 'in', BACK: 'out', GO: 'out', REPLACE: null };
export function stepped(kind: string): void {
  way = said ?? STEPS[kind] ?? null;
  if (kind === 'PUSH' || kind === 'REPLACE') seen = false;
  said = undefined;
}

const CAN = typeof document !== 'undefined' && 'startViewTransition' in document && CSS.supports('selector(:active-view-transition-type(a))');
if (CAN) window.addEventListener('popstate', (event) => {
  seen = (event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true || (further && seen);
  further = false;
}, { capture: true });
/** Two frames so close after one another, and the page has nothing left to do that would hold up the next. */
const CLOSE_MS = 34;
const HOLD_MS = 250;
const isPass = ({ effect }: Animation): boolean => effect instanceof KeyframeEffect && Boolean(effect.pseudoElement?.startsWith('::view-transition'));
/** Of the page itself. One that never ends, as the sign that something is being waited for, goes on. */
const isOwn = (one: Animation): boolean => one instanceof CSSAnimation && !isPass(one) && one.effect?.getComputedTiming().endTime !== Infinity;
let begun: Promise<void> = Promise.resolve();
/** Once what moves is on its way. What takes long waits for that: before, it would hold up the finger, and from then on the browser moves the page by itself. */
export const onWay = (): Promise<void> => begun;
let over: Promise<void> = Promise.resolve();
/** Once the page stands still. What it is made of is not exchanged while it moves: it would be drawn anew right then. */
export const arrived = (): Promise<void> => over;
/**
 * The clock of a movement runs from the moment it is asked for, also while the new page is still being drawn. In Safari it
 * then began a third of the way in, or was over before anything was seen. So it waits at its beginning until frames come.
 */
function hold(pass: ViewTransition): ViewTransition {
  let begin = () => undefined as void;
  begun = new Promise((resolve) => { begin = resolve; });
  // A page that comes in moves as one: what would open, rise or fade in on it by itself is there already.
  const settle = ({ target }: Event) => { if (target instanceof Element) for (const one of target.getAnimations()) if (isOwn(one)) one.finish(); };
  document.addEventListener('animationstart', settle, true);
  pass.ready.then(() => {
    const all: Animation[] = [];
    for (const one of document.getAnimations()) if (isPass(one)) { one.pause(); all.push(one); } else if (isOwn(one)) one.finish();
    let [first, last] = [0, 0];
    const look = (now: number) => {
      if (last && (now - last < CLOSE_MS || now - first > HOLD_MS)) {
        for (const one of all) one.play();
        // Safari hands it on with the next picture, and nothing holds it up from then on.
        requestAnimationFrame(() => setTimeout(begin));
        return;
      }
      first ||= now;
      last = now;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, begin);
  const end = () => { document.removeEventListener('animationstart', settle, true); begin(); };
  over = pass.finished.then(end, end);
  return pass;
}
if (CAN) {
  // The router begins one by itself, and keeps it to itself.
  const start = document.startViewTransition.bind(document);
  document.startViewTransition = (how) => hold(start(how));
}
/** One takes the place of the other right now. */
export const isPassing = (): boolean => CAN && document.documentElement.matches(':active-view-transition');
const bare = /^\/(?:p|docs)\//u;
const list = /^\/(?:$|s\/[^/]+|(?:all|waiting|drafts|deferred|published|pages|unlisted|archived)$)/u;

/** Groups that are not whole in the sidebar go no way of their own: they would lie over what is below it. It is as wide as ever while it is not seen. */
function setApart(): void {
  const box = document.querySelector('.side-scroll')?.getBoundingClientRect();
  for (const group of box ? document.querySelectorAll('.side-group') : []) {
    const { top, bottom } = group.getBoundingClientRect();
    group.toggleAttribute('data-apart', top < box!.top - 4 || bottom > box!.bottom);
  }
}

/** What the router asks before it shows another page. */
export const passes = CAN && {
  types: ({ fromLocation, toLocation, pathChanged }: { fromLocation?: { pathname: string }; toLocation: { pathname: string }; pathChanged: boolean }): string[] | false => {
    if (!fromLocation || !pathChanged || !way || seen || still()) return false;
    const [from, to] = [fromLocation.pathname, toLocation.pathname];
    // On a desk only the sidebar moves: it unfolds to all spaces at once, and folds up again.
    if (!isNarrow()) return from !== to && [from, to].includes('/spaces') ? (setApart(), ['unfold']) : false;
    // The same text in another language, and another part of the same list.
    if (from.startsWith('/p/') && from.split('/')[2] === to.split('/')[2]) return ['over'];
    if (way === 'in' && list.test(from) && list.test(to) && !document.querySelector('.app[data-side]')) return ['over'];
    // The bar at the foot is not there where somebody writes or reads.
    return bare.test(from) === bare.test(to) ? [way] : [way, bare.test(to) ? 'bare' : 'bars'];
  },
};

/** What a page has to have before it moves: see `readyWith`. */
let ready: ((post: string, lang: string | undefined) => Promise<unknown> | undefined) | undefined;
/** Longer than this a finger does not wait for a page to move. */
const WAIT_MS = 120;
export const readyWith = (get: typeof ready): void => { ready = get; };
/** Only where it moves. Elsewhere somebody may be typing already, and the page is there as soon as it can be. */
export const readied = (post: string, lang: string | undefined): Promise<void> | undefined => {
  const text = passes && isNarrow() && !still() ? ready?.(post, lang) : undefined;
  return text && Promise.race([text, new Promise((late) => { setTimeout(late, WAIT_MS); })]).then(() => undefined);
};

/** The same for what is no page of its own, as the sidebar where it covers the whole screen. */
export function pass(how: Way, change: () => void): void {
  if (!passes || !isNarrow() || still()) return change();
  document.startViewTransition({ update: () => flushSync(change), types: [how] });
}
