// What moves on the first page, and the way in. The page is whole without it.
// It is one screen, and scrolling turns what is on it: at each place a scene
// begins, plays by itself, and stays as it ends. The way down into the water follows
// the hand, and so does the ink that rises in the stone at the end. In between all of
// it is water: whoever moves over it leaves ink there, and the others who are in it
// come, write, and get out of the way.

import { fitted } from '#core/shared/fitted.ts';
import { Pace, strained } from '#ui/spring.ts';
import { FILLS, pour, wants, WELL } from '../../src/client/ui/water.ts';
import { drawCaret } from './caret.ts';
import { TRY } from './hand.ts';
import { type Aim, fly, gather, type Hand } from './hands.ts';
import { fill as pondOf, type Ground, type Ink, inkOf, type Pool, type Spot, type View } from './pool.ts';

/** The window of the app, in the language of the page: front.ts puts it before this. */
declare const DESK: { html: string; css: string };

const page = document.documentElement;
// In the other languages nothing here is set in them.
if (page.lang.startsWith('zh')) fitted();
const still = !page.classList.contains('pinned');
/** How far down they were when they came. What lies before that has been told, and from there on it plays, also for whoever scrolls before all of it is there. */
const CAME = matchMedia('(pointer: coarse)').matches ? 0 : scrollY;
const all = <E extends HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<E>(what)];
const one = <E extends HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<E>(what)!;
const rest = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** How far `now` is between the two, from 0 to 1. */
const within = (now: number, from: number, to: number) => Math.min(1, Math.max(0, (now - from) / (to - from)));
const mark = (element: HTMLElement, name: string, on: boolean) => { if (on !== name in element.dataset) { if (on) element.dataset[name] = ''; else delete element.dataset[name]; } };

/** After dark the page is ink, and what drifts in it is light. */
const night = matchMedia('(prefers-color-scheme: dark)');

const INK = 0.34;
const water = wants(INK);
/** How dark the water is at the beginning: the more somebody writes, the darker. */
let ink = INK;
/** The words come first, and the picture of the stone is there already. */
const later = (does: () => void) => { if ('requestIdleCallback' in window) requestIdleCallback(does, { timeout: 1200 }); else setTimeout(does, 250); };

// --- The scenes ------------------------------------------------------------------------------

/** Where each begins, in heights of the window, and how many seconds it plays. As high as all of it is, landing.css says. */
const PLAYS = [['write', 0.8, 7.2], ['library', 1.65, 7], ['friends', 2.5, 6.6], ['agents', 3.35, 7], ['publish', 4.2, 4.6], ['site', 4.9, 1.5], ['yours', 5.55, 1], ['last', 6.25, 2.6]] as const;
type Name = typeof PLAYS[number][0];
const BEGINS = Object.fromEntries(PLAYS.map(([name], at) => [name, PLAYS.slice(0, at).reduce((sum, [, , plays]) => sum + plays, 0)])) as Record<Name, number>;
/** When each of the three facts is shown, in seconds from where its scene begins. Whoever goes on is shown the next one at these parts of the way. */
const FACTS: Partial<Record<Name, readonly [number, number, number]>> = { write: [0, 2.6, 4.7], library: [0, 2.3, 4.6], friends: [0, 1.9, 3.5], agents: [0, 1.5, 3.2], publish: [0, 1.3, 2.9] };
const NEXT = [0, 0.45, 0.75] as const;
/** For a finger the page does not scroll: Safari would lay a band of one colour over whatever stays in its place, and shows a white page for a moment when it is scrolled by itself. The finger moves what is shown, from one place to the next: the first of them is at 1, before it is the headline, after the last the way in. */
const TOUCHED = matchMedia('(pointer: coarse)').matches;
const STOPS = PLAYS.flatMap(([name]) => (FACTS[name] ?? [0]).map((_, fact) => ({ name, fact })));
const stopOf = (name: Name, fact = 0) => 1 + STOPS.findIndex((stop) => stop.name === name && stop.fact === fact);
/** Whoever pushes before all of it is there has pushed, and is led on once it is. The finger may still lie on it by then. */
const early = { pushed: false, hears: TOUCHED && !still, leads: () => { early.pushed = true; } };
if (early.hears) {
  let from: number | null = null;
  document.addEventListener('touchstart', ({ touches }) => { from = early.hears ? touches[0]!.clientY : null; }, { passive: true });
  document.addEventListener('touchend', ({ changedTouches }) => { if (from !== null && from - changedTouches[0]!.clientY > 24) early.leads(); from = null; }, { passive: true });
}
/** From one to the next is so much of the screen. So far on, the next one is there; whoever turns back has it back, once they have gone so far that they mean it. */
const [ONE, GIVES, MEANT] = [0.38, 0.34, 0.03] as const;
/** Before that a finger has not moved, in pixels. Faster than this, in pixels a second, it has thrown it. */
const [STILL, THROWN] = [8, 260] as const;
/** In seconds: how long it takes to where it belongs, into the water, by itself, and how long the window swings. */
const [GLIDES, SINKS, GOES_ON, SWINGS] = [0.42, 0.7, 0.62, 0.32] as const;
/** In seconds: so long nothing goes on by itself once a finger is gone, and whoever pushes so soon after it did has pushed what was there before. */
const [CALM, SEEN] = [1.4, 0.6] as const;
/** As far as all of it can be pulled up and down, in pixels: above it is the bar. */
const SLACK = [28, 64] as const;
/** Over so much of it, in pixels, what turns fades at its edges. */
const SOFT = 12;
/** A spring that comes to rest without going past it. */
const pulls = (of: { at: number; speed: number }, wanted: number, response: number, took: number, near: number) => {
  const [stiff, off] = [2 * Math.PI / response, of.at - wanted];
  const [left, pulled] = [Math.exp(-stiff * took), (of.speed + stiff * off) * took];
  of.speed = (of.speed - stiff * pulled) * left;
  of.at = wanted + (off + pulled) * left;
  if (Math.abs(of.at - wanted) < near && Math.abs(of.speed) < near * 20) Object.assign(of, { at: wanted, speed: 0 });
};
/** Down to the water, and into it. */
const DIVE = [0, 0.8] as const;
const IN = [0.6, 0.94] as const;
/** Ink rises between the two. At the second the page ends. */
const FILL = TOUCHED ? [stopOf('last') + 0.2, stopOf('last') + 0.97] as const : [6.65, 7.37] as const;
/** In seconds from where the scene begins. */
const WRITES = { you: ['write', 0.1, 4.2], guest: ['friends', 3.7, 4.4], mate: ['friends', 4.4, 5.8] } as const;
/** At first the net is gone for a while. */
const [CUT, JOINS] = [0.7, 2.7] as const;
/** What has been written gets through this quickly, in letters a second. */
const [SENDS, SENDS_ALL_IN] = [70, 0.3] as const;
/** When what stands over the text opens and closes in each. */
const PANELS: Partial<Record<Name, readonly [number, number]>> = { write: [4.8, Infinity], library: [4.7, Infinity], friends: [0.35, 3.5], agents: [0.35, 3.1], publish: [0.35, Infinity] };
/** An older version is looked at between the two, and so much of the text was there then. */
const [LOOKS_BACK, WAS] = [[5.4, 6.4], 0.44] as const;
/** In the library a word begins to lead to another page, which then knows of it, and at last something is looked for, so many seconds a letter. */
const [LINKS, KNOWN, LOOKS_FOR, A_LETTER] = [2.7, 3.2, 5.4, 0.16] as const;
/** Here the pages lie beside the text, except where an agent needs the room for what it says. On a smaller screen they are only there while it is about them. */
const BESIDE = 1100;
/** The link is copied, and with it they come. Then one of them may write: the list is opened, and it is chosen. */
const COPIED = [0.9, 1.8] as const;
const JOIN = { guest: 1.1, mate: 1.45 } as const;
const GRANTS = { friends: ['mate', 2.2, 2.9], agents: ['chatgpt', 1.8, 2.5] } as const;
/** So long before they write they are there. */
const COMES = 0.95;
/** The agents: one finds something, and the other agrees. Then they wait for whoever reads this. */
const [FOUND, AGREES, ASKS, WAITS, TAKEN, LAUGHS] = [3.6, 4.2, 4, 4.7, 4.8, 5.2] as const;
/** What else could stand in a row, one after the other. */
const OTHERS = { site: [1.45, 0.24], look: [3.05, 0.42] } as const;
const SHOWS = 1.5;
/** When whoever reads this may write a line too, and when the address of the site is there. */
const [YOURS, LIVE] = [6, 1.3] as const;
/** The stone lies on the right again, and goes to the middle in this time. */
const MOVES = 1.1;
/** Who writes which letters of the way in, all at once. */
const LETTERS = [['mate', [0], 1.15], ['guest', [1], 1.5], ['claude', [2], 1.4], ['chatgpt', [3, 4], 1.6]] as const;
const LETTERS_FROM = 0.8;
/** So long ink takes from the sheet to the other device. */
const RUNS = 0.45;
/** What was passed over is made up for in this time, and at least so many times as fast. */
const [CATCHES_UP, HURRIES] = TOUCHED ? [0.14, 14] as const : [0.35, 6] as const;
/** What a wheel does in jumps is followed in this time. A finger does not jump, and feels when something lags behind it. */
const FOLLOWS = TOUCHED ? 0.02 : 0.07;
/** So many times a second somebody can go into the water, or out of it. */
const DIVES = 4.5;
/** As many points as the water is drawn with: a phone has a finer screen than anybody can see on smoke. */
const FINEST = matchMedia('(pointer: coarse)').matches ? 1_600_000 : 2_600_000;
/** In seconds a frame. */
const GIVES_UP = 0.14;
/** In thousandths of a second: so long a text takes to go before it is there in another look. */
const TURNS = 190;
/** With nobody there for so long, all of it comes to rest. */
const RESTS_AFTER = 40;
/** How long each end of the line under the headline is there, in thousandths of a second, and after how many it stays as it is. */
const [TURNS_EVERY, MOST_TURNS] = [2800, 20] as const;

const coloursOf = (dark: boolean): Record<string, Ink> => Object.fromEntries(Object.entries({ you: ['#262523', '#e8e6e2'], mate: ['#3f6b55', '#86bfa1'], guest: ['#6b4c77', '#b795c6'], claude: ['#c96a48', '#e58c69'], chatgpt: ['#1d1d1c', '#d5d3cf'] }).map(([who, [day, dark_]]) => [who, inkOf((dark ? dark_ : day)!, dark)]));
let COLOURS = coloursOf(night.matches);
/** `--page`, by day and by night. */
const groundOf = (dark: boolean): Ground => ({ page: dark ? [0.098, 0.098, 0.094] : [0.996, 0.996, 0.992], night: dark });
let ground = groundOf(night.matches);
const LEFT = new Set(['mate', 'friend-0', 'reader-1', 'reader-2']);
const FRIENDS = ['friend-0', 'friend-1'] as const;
const FOUR = ['mate', 'guest', 'claude', 'chatgpt'] as const;

/** What `enter` says to the scenes. */
let went: { into: () => Promise<void>; out: () => void; back: () => void } | null = null;

/** Lines that are drawn one after the other, each in the time that its length takes, and where the pen is meanwhile. */
function plan(group: SVGGElement[], from: number, to: number) {
  const strokes = group.flatMap((each) => all('[data-stroke]', each as unknown as HTMLElement).map((element) => {
    const points = element.getAttribute('d')!.slice(1).split('L').map((point) => point.split(' ').map(Number) as [number, number]);
    const { a, b, c, d, e, f } = each.transform.baseVal.consolidate()?.matrix ?? { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    return { element, long: Number(element.dataset.stroke), points: points.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f] as const), from: 0, to: 0 };
  }));
  /** In between it lifts. */
  const lift = 26;
  const drawn = strokes.reduce((sum, { long }) => sum + long + lift, -lift);
  let line = 0;
  const at = () => from + (to - from) * line / drawn;
  for (const stroke of strokes) { stroke.from = at(); line += stroke.long; stroke.to = at(); line += lift; }
  const svg = group[0]!.ownerSVGElement!;
  return {
    from, to,
    draw: (told: number) => { for (const { element, long, from: begins, to: until } of strokes) element.style.strokeDashoffset = String(long * (1 - within(told, begins, until))); },
    pen: (told: number): Spot => {
      const now = strokes.findLast((stroke) => told >= stroke.from) ?? strokes[0]!;
      const next = strokes[strokes.indexOf(now) + 1];
      const along = within(told, now.from, now.to) * (now.points.length - 1);
      const [one, two] = [now.points[Math.floor(along)]!, now.points[Math.ceil(along)]!];
      const rest = along % 1;
      let [x, y] = [one[0] + (two[0] - one[0]) * rest, one[1] + (two[1] - one[1]) * rest];
      if (next && told > now.to) { const way = within(told, now.to, next.from); x += (next.points[0]![0] - x) * way; y += (next.points[0]![1] - y) * way; }
      const { left, top, width } = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      return { x: left + (x - box.x) * width / box.width, y: top + (y - box.y) * width / box.width };
    },
  };
}

function tell(story: HTMLElement): void {
  const [whole, stage] = [one('.whole', story), one('.stage', story)];
  document.head.append(Object.assign(document.createElement('style'), { textContent: DESK.css }));
  one('.desk', stage).outerHTML = DESK.html;
  const [paper, canvas, mends, desk, sheet, publish, stoneAtEnd, share, yours, address, device, cloud, state] = [one('.paper', stage), one<HTMLCanvasElement>('.water', stage), one('.mends', stage), one('.desk', stage), one('.sheet', stage), one('.publish', stage), one('[data-stone="last"]', stage), one('[data-share]', stage), one('[data-yours]', stage), one('.address', stage), one('.far-screen', stage), one('.cloud', stage), one('.state', stage)];
  const [board, side, peek, count] = [one('.board', stage), one('.side', stage), one('.peek', stage), one('.count', stage)];
  const [stones, fill, hill] = [all('[data-stone]', stage), one('.fill', stage), one<HTMLImageElement>('.hill img', stage)];
  const pond = one<HTMLCanvasElement>('.pool', stage);
  const acts = new Map(PLAYS.flatMap(([name]) => { const act = stage.querySelector<HTMLElement>(name === 'site' || name === 'last' ? `.${name}` : `[data-act="${name}"]`); return act ? [[name, act] as const] : []; }));
  const claims = new Map([...acts].flatMap(([name, act]) => (act.dataset.act ? [[name, { act, claim: one('h2', act), lines: all('.line', act), list: one('.facts', act), facts: all('[data-fact]', act) }] as const] : [])));
  const hello = one('.hello', stage);
  const hands = gather(stage);

  // Who writes what, and when each of it begins and ends.
  const pieces = all('.types', sheet).map((element) => ({ element, letters: [...one('[data-there]', element).textContent!], who: element.dataset.who as keyof typeof WRITES, from: 0, to: 0, before: 0, shown: '' }));
  for (const [who, [scene, from, to]] of Object.entries(WRITES)) {
    const theirs = pieces.filter((piece) => piece.who === who);
    const total = theirs.reduce((sum, { letters }) => sum + letters.length, 0);
    let before = 0;
    const at = () => BEGINS[scene] + from + (to - from) * before / total;
    for (const piece of theirs) { piece.from = at(); piece.before = before; before += piece.letters.length; piece.to = at(); }
  }
  const total = pieces.reduce((sum, { who, letters: { length } }) => sum + (who === 'you' ? length : 0), 0);
  /** The same on their other device, which has only what has got through. */
  const far = all('[data-far]', stage).map((element, at) => ({ element, piece: pieces.filter(({ who }) => who === 'you')[at]!, shown: -1 }));
  const farMend = one('[data-far-mend]', stage);
  /** What stands right after the mistake: once it is begun, so is that. */
  const afterwards = pieces.find(({ element }) => element.previousElementSibling === mends)!;
  // Written by all four of them, so it comes with what moves, and not in the page.
  one('.by-hand', stage).innerHTML = TRY.map(({ shape, put, strokes }, at) => `<g transform="${put}" data-letter="${at}"><mask id="letter-${at}" maskUnits="userSpaceOnUse" x="-80" y="-80" width="380" height="380">${strokes.map(({ line, long }) => `<path d="${line}" data-stroke="${long}" stroke-dasharray="${long} ${long}"/>`).join('')}</mask><path d="${shape}" mask="url(#letter-${at})"/></g>`).join('');
  const letters = new Map(LETTERS.map(([who, which, until]) => [who as string, plan(which.map((at) => one(`[data-letter="${at}"]`, stage) as unknown as SVGGElement), BEGINS.last + LETTERS_FROM, BEGINS.last + LETTERS_FROM + until)]));

  /** The stage, and as much of its height as the bars of a browser leave. */
  let [wide, high, low] = [0, 0, 0];
  /** How far the water goes on above the window: what stays in one place is larger than that (landing.css). */
  let over = 0;
  let lies = stones.map(() => ({ x: 0, y: 0, reach: 1 }));
  /** How tall what turns is, as far as anybody has asked. */
  const talls = new Map<HTMLElement, number>();
  const measure = () => {
    talls.clear();
    [wide, high, low] = [stage.clientWidth, stage.clientHeight, Math.min(stage.clientHeight, innerHeight)];
    over = -paper.offsetTop;
    lies = stones.map((stone) => ({ x: stone.offsetLeft, y: stone.offsetTop, reach: stone.offsetWidth / 2 * FILLS }));
  };

  /** Where they have scrolled to. */
  let to = 0;
  /** What is seen now. `far`: into the water. `told`: seconds of the scenes. `sent`: so many letters have got through to the other device. `full`, `sunk`, `gone`: the ink, into it, and out of it onto the paper of the app. */
  const is = { far: 0, told: 0, sent: 0, full: 0, sunk: 0, gone: 0 };
  let [going, spent, frame, last, clock, touched] = [false, false, 0, 0, 0, 0];
  let arrived: (() => void)[] = [];
  /** What became of what the agents found, which of the two is seen, and since when somebody is under water. */
  let [choice, under]: ['taken' | 'left' | null, number] = [null, -1];
  /** The scene in which they pressed one of the facts: there it plays from that one on, however far down they are. */
  let held: Name | null = null;
  /** Whether there is a net, if it was they who said so. */
  let net: 'on' | 'off' | null = null;
  const joined = () => (net ? net === 'on' : is.told < BEGINS.write + CUT || is.told >= BEGINS.write + JOINS);
  /** How much of the text there is while they look at an older version. */
  const back = () => is.told >= BEGINS.write + LOOKS_BACK[0] && is.told < BEGINS.write + LOOKS_BACK[1];
  /** Who may do what with it, and since when somebody writes theirs once more who was not let before. */
  const may = new Map<string, string>([['guest', 'write'], ['mate', 'write'], ['link', 'write'], ['claude', 'suggest'], ['chatgpt', 'suggest']]);
  /** For whom they chose that themselves. */
  const chosen = new Set<string>();
  const again = new Map<string, number>();
  const barred = (who: string) => may.get(who) !== 'write';
  /** Those whom whoever reads this has asked, and when. */
  const asked = new Map<string, number>();
  /** Whether what stands over the text is open, if they said so. */
  let opened: { in: Name; open: boolean } | null = null;
  const toldOf = (who: keyof typeof WRITES) => {
    const [where, from] = WRITES[who];
    return again.has(who) ? Math.min(is.told, BEGINS[where] + from - 0.7 + clock - again.get(who)!) : is.told;
  };
  let pool: Pool | null = null;

  /** How far the window hangs from where it belongs, in pixels, and how fast it goes. */
  const swing = { at: 0, speed: 0 };
  /** For a finger: where they are, how fast that changes, in places a second, and where it goes once nobody holds it. */
  const where = { at: 0, speed: 0 };
  let [goes, takes, byItself] = [0, GLIDES as number, false];
  /** The finger that lies on it: where, and at which of the places. Once it has moved it holds it. */
  let began: { x: number; y: number; at: number; from: number } | null = null;
  let grip: { y: number; pulled: number; pace: Pace } | null = null;
  /** Until when it stays as it is, and when it last went on by itself, from where. */
  let calm = 0;
  let turned = { from: 0, when: -Infinity };
  /** The place of what is shown now, which way they went last, and how far they got that way. */
  let [shown, heads, furthest] = [0, 1, 0];
  const stop = () => STOPS[Math.min(shown, STOPS.length) - 1];
  const scene = () => (TOUCHED ? PLAYS.find(([name]) => name === stop()?.name) : PLAYS.findLast(([, from]) => to >= from));
  const ends = () => { const now = scene(); return now ? BEGINS[now[0]] + (now[0] === 'agents' && !choice ? WAITS : now[2]) : 0; };
  /** The water that covers all hides which of the two stones is under it. */
  const atEnd = () => is.told > BEGINS.yours;
  const covered = () => (atEnd() ? 1 - within(is.told, BEGINS.yours + 0.05, BEGINS.yours + 0.8) : within(is.far, ...IN));

  /** From where the stone lies to where its water is all there is. */
  const place = () => {
    // From where it lay at first to the middle.
    const [first, end_, way] = [lies[0]!, lies[1]!, 0.5 - 0.5 * Math.cos(Math.PI * within(is.told, BEGINS.last, BEGINS.last + MOVES))];
    const from = { x: first.x + (end_.x - first.x) * way, y: first.y + (end_.y - first.y) * way, reach: first.reach * (end_.reach / first.reach) ** way };
    const near = Math.max(atEnd() ? 0 : 1 - (1 - is.far) ** 1.7, is.sunk ** 2 * (3 - 2 * is.sunk));
    const comes = atEnd() ? 0.96 + 0.04 * (1 - (1 - within(is.told, BEGINS.yours, BEGINS.yours + 1)) ** 3) : 1;
    const reach = Math.hypot(wide, whole.clientHeight) / 2 / WELL.wide * 1.04;
    const end = { x: wide / 2 - WELL.x * reach, y: whole.clientHeight / 2 - over + WELL.y * reach };
    return { x: from.x + (end.x - from.x) * near, y: over + from.y + (end.y - from.y) * near + (atEnd() ? swing.at : 0), reach: from.reach * comes * (reach / from.reach) ** near };
  };

  /** How many letters they have written themselves. */
  const written = () => pieces.reduce((sum, { who, letters: { length }, from, to: until }) => sum + (who === 'you' ? Math.round(within(is.told, from, until) * length) : 0), 0);

  /** What stands over the text, as far as that has come. */
  const [lend, ask, copy] = [one('[data-panel="friends"]', stage), one<HTMLInputElement>('.lend-ask input', stage), one('[data-copy]', stage)];
  const panels = all('[data-panel]', stage);
  const rows = new Map(all('[data-lent]', lend).map((row) => [row.dataset.lent!, row]));
  const levels = new Map(all('[data-may-of]', stage).map((button) => [button.dataset.mayOf!, button]));
  let given: string | null = null;
  const opens = () => {
    const name = scene()?.[0];
    if (opened && opened.in !== name) opened = null;
    for (const panel of panels) {
      const its = panel.dataset.panel as Name;
      const [from, until] = PANELS[its]!;
      const t = is.told - BEGINS[its];
      const open = name === its && (opened?.open ?? (t >= from && t < until));
      if (open === 'open' in panel.dataset) continue;
      mark(panel, 'open', open);
      if (its === 'friends') share.setAttribute('aria-expanded', String(open));
      if (!open) menu(null);
    }
    const t = is.told - BEGINS.friends;
    mark(copy, 'done', t >= COPIED[0] && t < COPIED[1] || clock < copied);
    for (const [who, row] of rows) {
      const [there, came] = who in JOIN ? [t >= JOIN[who as 'mate'], t >= WRITES[who as 'mate'][1] - COMES] : [asked.has(who), clock - (asked.get(who) ?? Infinity) > 1.3];
      mark(row, 'in', there && may.get(who) !== 'gone');
      mark(row, 'came', came);
    }
    for (const by of all('[data-by]', sheet)) mark(by, 'in', t >= WRITES[by.dataset.by as 'mate'][1] && !barred(by.dataset.by!));
    for (const face of all('[data-face]', desk)) { const who = face.dataset.face!; mark(face, 'in', who in JOIN ? t >= WRITES[who as 'mate'][1] - COMES && may.get(who) !== 'gone' : is.told >= BEGINS.agents + 0.3); }
    // Somebody gets the right to more than to read, once that is told.
    let gives: string | null = null;
    for (const [where, [who, from, until]] of Object.entries(GRANTS)) {
      const now = is.told - BEGINS[where as Name];
      if (now >= from && now < until && name === where && !chosen.has(who)) gives = who;
      if (!chosen.has(who)) says(who, now < until ? 'read' : may.get(who)!);
    }
    if (given !== gives) { given = gives; menu(gives ? levels.get(gives)! : null); }
  };
  /** What they look for in the library themselves, once they have written there. */
  const seeks = one<HTMLInputElement>('.find input', stage);
  const [none, ...pages] = all('.find p', stage) as [HTMLElement, ...HTMLElement[]];
  let sought: string | null = null;
  const seek = (name?: Name) => {
    const t = is.told - BEGINS.library;
    if (name !== 'library') sought = null;
    const what = sought ?? seeks.dataset.finds!.slice(0, Math.max(0, Math.floor((t - LOOKS_FOR) / A_LETTER)));
    if (seeks.value !== what) seeks.value = what;
    for (const each of pages) each.hidden = !each.textContent!.toLowerCase().includes(what.trim().toLowerCase());
    none.hidden = pages.some(({ hidden }) => !hidden);
    mark(desk, 'lists', wide > BESIDE ? name !== 'agents' : name === 'library' && t < FACTS.library![1]);
    mark(desk, 'links', t >= LINKS);
    const peeks = name === 'library' && t >= LINKS + 0.3 && t < PANELS.library![0];
    if (peeks && !('peeks' in desk.dataset)) leads();
    mark(desk, 'peeks', peeks);
    mark(desk, 'known', t >= KNOWN);
  };
  /** What a link leads to is told right under it. */
  const link = one('span[data-links]', sheet);
  const leads = () => {
    const [{ left, bottom }, around] = [link.getBoundingClientRect(), desk.getBoundingClientRect()];
    peek.style.left = `${Math.min(left - around.left - 14, desk.clientWidth - peek.offsetWidth - 14)}px`;
    peek.style.top = `${bottom - around.top + 6}px`;
  };
  const listOf = (who: string) => one(`[data-menu="${who === 'link' ? 'link' : who in JOIN || who.startsWith('friend') ? 'who' : 'agent'}"]`, stage);
  /** What stands beside somebody in the list. */
  const says = (who: string, what: string) => { const [place, now] = [one('span', levels.get(who)!), one(`[data-set="${what}"] span`, listOf(who)).textContent]; if (place.textContent !== now) place.textContent = now; };
  let copied = 0;
  /** The one that says who may do what, under the button that was pressed. */
  let asks: HTMLElement | null = null;
  const menu = (button: HTMLElement | null) => {
    asks?.setAttribute('aria-expanded', 'false');
    for (const each of all('.menu', stage)) each.hidden = true;
    asks = button;
    if (!button) return;
    const { mayOf } = button.dataset;
    const list = listOf(mayOf!);
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    for (const item of all('[data-set]', list)) mark(item, 'on', item.dataset.set === may.get(mayOf!));
    const [around, { bottom, top }] = [list.offsetParent!.getBoundingClientRect(), button.getBoundingClientRect()];
    const below = bottom + 4 + list.offsetHeight < high;
    list.style.top = `${(below ? bottom + 4 : top - 4 - list.offsetHeight) - around.top}px`;
  };

  /** What is around the page, and the bars of a browser, are of the colour that the page has there. */
  let tinted: string | null = null;
  const tint = (white: boolean) => {
    const now = `${white} ${night.matches}`;
    if (now === tinted) return;
    tinted = now;
    mark(page, 'paper', white);
    const { backgroundColor } = getComputedStyle(white ? paper : whole);
    for (const each of all<HTMLMetaElement>('meta[name="theme-color"]')) each.content = backgroundColor;
  };
  const draw = () => {
    const now = scene();
    stage.dataset.step = is.far < IN[1] || !now ? (is.far > 0.03 ? 'dive' : 'hello') : now[0];
    paper.style.opacity = String(Math.max(covered(), is.gone));
    tint(covered() > 0.5 && !is.gone);
    const sent = Math.round(is.sent);
    const [old, most] = [back(), Math.round(total * WAS)];
    mark(desk, 'old', old);
    for (const piece of pieces) {
      const { element, letters: said, from, who, before } = piece;
      const all_ = barred(who) && who !== 'you' ? 0 : Math.round(within(toldOf(who), from, piece.to) * said.length);
      const count = who === 'you' && old ? Math.min(all_, Math.max(0, most - before)) : all_;
      const through = who === 'you' ? Math.min(count, Math.max(0, sent - before)) : count;
      const shows = `${through} ${count}`;
      if (shows === piece.shown) continue;
      piece.shown = shows;
      one('[data-there]', element).textContent = said.slice(0, through).join('');
      if (who === 'you') one('[data-kept]', element).textContent = said.slice(through, count).join('');
      one('[data-to-come]', element).textContent = said.slice(count).join('');
    }
    for (const each of far) {
      const { element, piece: { letters: said, before } } = each;
      const count = Math.min(said.length, Math.max(0, sent - before));
      if (count === each.shown) continue;
      each.shown = count;
      [element.firstElementChild!.textContent, element.lastElementChild!.textContent] = [said.slice(0, count).join(''), said.slice(count).join('')];
    }
    mark(farMend, 'there', sent > afterwards.before);
    mark(mends, 'waits', sent <= afterwards.before);
    for (const version of all('[data-version]', stage)) mark(version, 'on', (version.dataset.version === '2') === old && version.dataset.version !== '1');
    // One caret for each: where they are, or where they were last.
    for (const [who, [where]] of Object.entries(WRITES)) {
      const theirs = pieces.filter((piece) => piece.who === who);
      const here = theirs.findLast(({ from }) => toldOf(who as keyof typeof WRITES) > from) ?? theirs[0]!;
      for (const piece of theirs) { mark(piece.element, 'now', now?.[0] === where && piece === here); mark(piece.element, 'goes', within(toldOf(piece.who), piece.from, piece.to) % 1 > 0); }
    }
    const settled = is.told >= BEGINS.agents + TAKEN;
    const mended = settled && choice === 'taken';
    mark(mends, 'written', is.told >= afterwards.from && !(old && most < afterwards.before));
    mark(mends, 'found', is.told >= BEGINS.agents + FOUND);
    mark(mends, 'taken', mended);
    mark(stage, 'taken', mended);
    mark(stage, 'left', settled && !mended);
    for (const letter of letters.values()) letter.draw(is.told);
    seek(now?.[0]);
    mark(stage, 'asks', is.told >= BEGINS.agents + ASKS && !settled);
    mark(stage, 'agrees', is.told >= BEGINS.agents + AGREES + 0.15);
    const stands = pieces.map(({ element }) => one('[data-there]', element).textContent! + (element.querySelector('[data-kept]')?.textContent ?? '')).join(page.lang === 'en' ? ' ' : '');
    const many = page.lang === 'en' ? stands.split(/\s+/u).filter(Boolean).length : stands.length;
    if (count.dataset.many !== String(many)) { count.dataset.many = String(many); count.textContent = many ? count.dataset.counts!.replace('{n}', String(many)) : ''; }
    opens();
    for (const [row, [from, each]] of Object.entries(OTHERS)) {
      const place = one(`[data-row="${row}"] dd`, stage);
      const [others, own] = [place.dataset.among!.split(','), place.dataset.own ??= place.textContent!];
      const at = Math.floor((is.told - BEGINS.publish - from) / each);
      const now = others[at] ?? own;
      if (place.textContent !== now) place.textContent = now;
    }
    // The fact that is told now.
    if (TOUCHED) words();
    const facts = !TOUCHED && now && FACTS[now[0]];
    if (now && facts) {
      const t = is.told - BEGINS[now[0]];
      const at = facts.findLastIndex((from) => t >= from);
      for (const fact of all(`[data-act="${now[0]}"] [data-fact]`, stage)) mark(fact, 'now', Number(fact.dataset.fact) === at);
    }
    if (!TOUCHED) for (const [name, act] of acts) mark(act, 'now', name === stage.dataset.step);
    mark(yours, 'on', is.told >= BEGINS.friends + YOURS);
    mark(stage, 'live', is.told >= BEGINS.site + LIVE);
    const [on, kept] = [joined(), written() - sent];
    if (stage.dataset.net !== (on ? 'on' : 'off')) {
      stage.dataset.net = on ? 'on' : 'off';
      cloud.setAttribute('aria-pressed', String(!on));
    }
    state.textContent = kept > 2 ? state.dataset.keptAs!.replace('{n}', String(kept)) : on && sent && (now?.[0] === 'write' || now?.[0] === 'library') ? state.dataset.saved! : '';
    mark(device, 'gets', on && kept > 0);
    // The button that sends it out becomes the address where it is.
    if (now?.[0] === 'publish') {
      const [button, box] = [middle(publish.getBoundingClientRect()), address.offsetParent!.getBoundingClientRect()];
      address.style.setProperty('--away', `${button.x - box.left - address.offsetLeft}px ${button.y - box.top - address.offsetTop - address.offsetHeight / 2}px`);
    }
    // By night one goes down into the dark, so the stone is full of it from the start.
    water.full = !atEnd() && night.matches ? 1 : is.full;
    water.ink = is.told > BEGINS.last ? 0 : going ? 1 : ink;
    stoneAtEnd.style.setProperty('--full', String(is.full));
    fill.style.setProperty('--sunk', String(is.sunk));
  };

  // --- Everybody who is there ---

  /** Where the hand of whoever looks at this is, and where it was a frame ago. */
  const mine = { x: 0, y: 0, was: null as Spot | null, there: false, mouse: false, busy: false };
  /** One of them comes to where somebody pressed. */
  let called: Spot & { until: number; who?: string } | null = null;
  const middle = ({ left, top, width, height }: DOMRect): Spot => ({ x: left + width / 2, y: top + height / 2 });
  /** Changes now and then, and for each at another time. */
  const turn = (who: string, among: Spot[]) => among[Math.floor((clock + (hands.get(who)?.seed ?? 0) * 1.3) / 9) % among.length]!;
  /** Who is where, by now. */
  const aims = (): Partial<Record<string, Aim>> => {
    const now = is.far < IN[1] && is.told === 0 ? undefined : scene();
    if (!now) return {};
    const t = is.told - BEGINS[now[0]];
    const small = wide <= 760;
    // The sheet, without what the pages beside it take of it.
    const all_ = board.getBoundingClientRect();
    const beside = 'lists' in desk.dataset && wide > BESIDE ? side.offsetWidth - board.offsetLeft : 0;
    const page = new DOMRect(all_.left + beside, all_.top, all_.width - beside, all_.height);
    const out: Partial<Record<string, Aim>> = {};
    if (now[0] === 'friends') {
      for (const who of ['mate', 'guest'] as const) {
        const [, from, done] = WRITES[who];
        const [stopped, now_] = [barred(who), toldOf(who) - BEGINS.friends];
        if (now_ < from - COMES || may.get(who) === 'gone') continue;
        const caret = one('.types[data-now] .caret', stage.querySelector<HTMLElement>(`.types[data-who="${who}"]`)!.parentElement!).getBoundingClientRect();
        const pen = { x: caret.left + 5, y: caret.bottom - caret.height * 0.1 };
        const seats = who === 'mate'
          // Not over the line that waits for whoever looks at this.
          ? [{ x: Math.max(pen.x + 8, page.left + page.width * 0.54), y: pen.y + 8 }, small ? { x: page.left + 24, y: high - 150 } : { x: page.left + page.width * 0.58, y: page.bottom - 96 }]
          : [{ x: pen.x + 6, y: small ? caret.top - 8 : pen.y }, small ? { x: page.right - 112, y: page.top + 50 } : { x: page.right - 190, y: page.top + page.height * 0.3 }];
        const writes = !stopped && now_ >= from - 0.12 && now_ < done + 0.25;
        out[who] = { ...(writes || !stopped && now_ < from ? pen : now_ < done + 1.2 ? seats[0]! : turn(who, seats)), firm: writes, says: stopped ? 'barred' : now_ < done + 0.2 ? 'begins' : undefined };
      }
      for (const [at, who] of FRIENDS.entries()) {
        const since = clock - (asked.get(who) ?? Infinity) - 1.3;
        if (since > 0 && may.get(who) !== 'gone') out[who] = { ...(small ? { x: page.left + 6 + page.width * 0.46 * at, y: high - 190 } : { x: page.right - 170 - 60 * at, y: page.top + page.height * (0.42 + 0.42 * at) }), says: barred(who) ? 'barred' : since < 3 ? 'begins' : undefined };
      }
    }
    if (now[0] === 'agents' && t > 0.2) {
      const [wrong, card] = [mends.getBoundingClientRect(), one('.advice', stage).getBoundingClientRect()];
      const says_ = choice && t >= LAUGHS ? choice : undefined;
      // First they are only there. One goes to what does not add up, and then both stand beside what they say.
      out.claude = t < FOUND - 0.5 ? (small ? { x: page.left + 26, y: high - 170 } : { x: page.left + page.width * 0.1, y: page.top + page.height * 0.72 })
        : t < FOUND + 0.35 ? { x: wrong.right - 2, y: wrong.bottom - 4, firm: true }
          : { ...(small ? { x: page.left + 22, y: card.bottom + 18 } : { x: card.left + 4, y: card.bottom + 18 }), says: says_ };
      if (t > 0.5) out.chatgpt = t < AGREES ? (small ? { x: page.left + 150, y: high - 130 } : { x: page.left + page.width * 0.36, y: page.top + page.height * 0.82 }) : { ...(small ? { x: page.left + 150, y: card.bottom + 40 } : { x: card.left - card.width * 0.62, y: wide > BESIDE ? card.bottom + 14 : card.top + card.height * 0.45 }), says: says_ };
      // Whom it is about comes back to hear it.
      if (choice && t > TAKEN) out.mate = { ...(small ? { x: page.right - 170, y: wrong.top + 34 } : { x: page.left + page.width * 0.3, y: yours.getBoundingClientRect().top + 14 }), says: choice };
    }
    if (now[0] === 'publish') {
      const { left, bottom } = publish.getBoundingClientRect();
      if (t > 3.4) out.guest = { x: small ? page.right - 150 : left - 34, y: bottom + 10, says: 'press' };
    }
    if (now[0] === 'site') {
      const spots = small ? [[0.44, 0.6], [0.07, 0.7], [0.6, 0.4]] : [[0.58, 0.6], [0.45, 0.8], [0.7, 0.9], [0.78, 0.36], [0.89, 0.56]];
      for (const [at, [x, y]] of (spots as [number, number][]).entries()) if (t > 0.6 + at * 0.16) out[`reader-${at}`] = { x: x * wide, y: y * high };
    }
    if (now[0] === 'last' && t > 0.1) {
      const { x, y, reach } = lies[1]!;
      // Over the line at the bottom, with their names under them.
      const floor = one('.foot', stage).offsetTop - 66;
      const seats: Record<string, Spot> = small
        ? { mate: { x: x - reach * 0.98, y: y - reach * 1.22 }, guest: { x: x + reach * 0.42, y: y - reach * 1.3 }, claude: { x: x - reach * 0.9, y: Math.min(floor - 8, y + reach * 1.02) }, chatgpt: { x: x + reach * 0.2, y: Math.min(floor, y + reach * 1.1) } }
        : { mate: { x: x - reach * 1.42, y: y - reach * 0.55 }, guest: { x: x + reach * 1.12, y: y - reach * 0.62 }, claude: { x: x - reach * 1.5, y: y + reach * 0.38 }, chatgpt: { x: x + reach * 1.14, y: y + reach * 0.32 } };
      // Four hands so close together write without their names. Whoever goes in goes alone.
      if (!going) for (const who of FOUR) {
        const letter = letters.get(who)!;
        out[who] = is.told < letter.to + 0.08 ? { ...letter.pen(is.told), firm: is.told > letter.from - 0.12, quiet: true } : seats[who]!;
      }
    }
    if (called && clock < called.until) {
      // Only the one who is nearest: all of them at once are a crowd.
      const near = Object.entries(out).filter(([, aim]) => aim && !aim.firm).map(([who]) => hands.get(who)!).filter(({ seen }) => seen).toSorted((one_, other) => Math.hypot(one_.x - called!.x, one_.y - called!.y) - Math.hypot(other.x - called!.x, other.y - called!.y))[0];
      if (near && (called.who ??= near.who)) out[called.who] = { ...out[called.who]!, x: called.x + 34, y: called.y - 30 };
    }
    if (!small && mine.mouse && mine.there && !mine.busy && ['friends', 'agents', 'publish'].includes(now[0])) out.you = { x: mine.x, y: mine.y, firm: true };
    // Whoever only stands there stands above the bar of the browser.
    if (small) for (const aim of Object.values(out)) if (aim && !aim.firm) aim.y = Math.min(aim.y, low - 56);
    return out;
  };
  const leaves = (hand: Hand, from: Spot, took: number) => {
    const far = Math.hypot(hand.x - from.x, hand.y - from.y);
    if (!pool || far / took < 50 || hand.who === 'you') return;
    const ink = COLOURS[hand.who];
    if (ink) pool.stir(from, hand, ink, 0.7);
  };
  /** Says if anybody still moves. */
  const live = (took: number): boolean => {
    const wanted = aims();
    let moving = false;
    for (const [who, hand] of hands) {
      const you = who === 'you';
      const home = you ? { x: mine.x, y: mine.y } : { x: LEFT.has(who) ? -190 : wide + 40, y: high * (0.3 + 0.4 * (Math.sin(hand.seed * 5) * 0.5 + 0.5)) };
      moving = fly(hand, wanted[who], { home, wide, took, clock, near: mine.there ? mine : undefined, moved: (one_, from) => leaves(one_, from, took) }) || moving;
    }
    return moving;
  };

  // --- The water all around ---

  /** How the picture lies in it: as the page would lay it. */
  const view = (): View | undefined => {
    const t = is.told - BEGINS.site;
    const now = scene()?.[0];
    const shown = now === 'site' || t < SHOWS ? within(t, 0, SHOWS) : 1 - within(t, SHOWS, SHOWS + 0.45);
    if (shown <= 0) return undefined;
    const box = { left: hill.offsetLeft, top: hill.offsetTop - over, wide: hill.offsetWidth, high: hill.offsetHeight };
    // Among photographs it comes closer.
    near += ((stage.dataset.look === 'photos' ? 1.2 : 1) - near) * 0.06;
    const large = Math.max(box.wide / hill.naturalWidth, box.high / hill.naturalHeight) * (wide <= 760 ? 1 : 1.05) * near;
    const [w, h] = [hill.naturalWidth * large, hill.naturalHeight * large];
    const [x, y] = mine.there ? [mine.x / wide - 0.5, mine.y / high - 0.5] : [0, 0];
    lean.x += (x - lean.x) * 0.05; lean.y += (y - lean.y) * 0.05;
    return { shown: 1 - (1 - shown) ** 1.6, from: seed, left: box.left + (box.wide - w) * 0.62 - lean.x * 26, top: box.top + (box.high - h) * 0.42 - lean.y * 16 + swing.at, wide: w, high: h };
  };
  const lean = { x: 0, y: 0 };
  let near = 1;
  /** The sheet that is read, while somebody can read it. */
  const reads = () => ({ left: desk.offsetLeft, top: desk.offsetTop, wide: desk.offsetWidth, high: desk.offsetHeight, much: Math.min(within(is.told, 0, 0.6), 1 - within(is.told, BEGINS.site, BEGINS.site + 0.4)) });
  /** Where somebody pressed to send it out. */
  let seed: Spot = { x: 0, y: 0 };
  let rains = 0;
  /** How long a frame of it takes by now, once it is drawn as roughly as it can be. */
  let drags = 0;
  /** How far the ink is on its way to the other device. */
  let runs = 0;
  const flows = (took: number) => {
    if (!pool) return;
    if (covered() === 0) { under = -1; return; }
    // The ink that was in the stone comes along, and thins out.
    if (under < 0) { under = clock; if (!atEnd() && is.told < 1) pool.begin(water.clock(), ink); }
    const since = clock - under;
    if (mine.there && mine.was && !atEnd()) pool.stir(mine.was, mine, COLOURS.you!, 0.5);
    if (clock > rains) { rains = clock + 3.5 + Math.random() * 3; pool.tap({ x: Math.random() * wide, y: Math.random() * high }, 0.3); }
    // What gets through to the other device runs there as ink.
    if ('gets' in device.dataset && scene()?.[0] === 'write' && wide > 760) {
      const [from, till] = [one('.types[data-now] .caret', sheet).getBoundingClientRect(), device.getBoundingClientRect()];
      const [a, b] = [{ x: from.left, y: from.bottom }, { x: till.left, y: till.top + till.height * 0.4 }];
      const along = (way: number): Spot => ({ x: a.x + (b.x - a.x) * way, y: a.y + (b.y - a.y) * way * way * (3 - 2 * way) + Math.sin(way * Math.PI) * 14 });
      const [was, now] = [runs, Math.min(1, runs + took / RUNS)];
      pool.stir(along(was), along(now), COLOURS.you!, 0.8);
      runs = now === 1 ? 0 : now;
    } else runs = 0;
    const finely = pool.draw(took, night.matches ? 0.5 + 0.24 * within(since, 0.3, 2) : 0.16 + 0.42 * within(since, 0.3, 2), 0.9 + 0.9 * within(since, 0.5, 1) * (1 - within(since, 2.4, 3.2)), reads(), ground, view());
    mark(stage, 'coarse', !finely);
    // A machine that cannot draw it even so has the page without it.
    if (!finely) drags += (Math.min(took, 0.3) - drags) * 0.25;
    if (drags > GIVES_UP) { pool = null; delete stage.dataset.pools; mark(stage, 'coarse', false); }
  };

  /** Where somebody with a finger was. */
  let stood: { in: Name; at: number } | null = null;
  /** The last of the places is the way in. */
  const LAST = STOPS.length + 1;
  const goTo = (at: number, how = GLIDES as number) => { [goes, takes, byItself] = [Math.min(LAST, Math.max(0, at)), Math.min(where.at, at) < 1 ? SINKS : how, false]; turned.when = -Infinity; came(); };
  /** What they have before them, as far as they have had the time to see it. */
  const stands = () => (clock - turned.when < SEEN ? turned.from : goes);
  /** What is told by itself is where they are from then on, so that their next push leads to what comes after it. */
  const keepsUp = () => {
    const now = scene();
    const facts = now && FACTS[now[0]];
    if (!facts || began || where.at !== goes) return;
    const told = facts.findLastIndex((from) => is.told - BEGINS[now[0]] >= from);
    if (told > stop()!.fact) { const from = goes; goTo(stopOf(now[0], told), GOES_ON); [byItself, turned] = [true, { from, when: clock }]; }
  };
  /** Where nobody holds it, it goes to where it belongs. The window hangs from the finger, less and less the further that is, and swings back. */
  const glides = (took: number) => {
    if (!grip && where.at !== goes) { pulls(where, goes, takes, took, 0.0005); came(); }
    const wanted = grip ? strained(grip.pulled, SLACK[grip.pulled > 0 ? 1 : 0]) : 0;
    if (swing.at !== wanted || swing.speed) pulls(swing, wanted, grip ? 0.12 : SWINGS, took, 0.05);
    for (const element of [desk, ...acts.values()]) lifts(element, swing.at);
    lifts(hello, is.far ? 0 : Math.max(0, swing.at));
  };
  const lifts = ({ style }: HTMLElement, y: number) => { const moves = Math.abs(y) < 0.05 ? '' : `translateY(${y.toFixed(1)}px)`; if (style.transform !== moves) style.transform = moves; };
  const shows = ({ style }: HTMLElement, there: number) => { const much = there === 1 ? '' : there.toFixed(3); if (style.opacity !== much) style.opacity = much; };
  /** One turns away upwards and the next comes from below, as on a roll: so the two never lie over each other. How much of it is seen is in landing.css. */
  const rolls = (parts: HTMLElement[], far: number, room: number) => { for (const part of parts) { lifts(part, -far * room); shows(part, 1 - within(Math.abs(far), 0.15, 0.85)); } };
  const tall = (element: HTMLElement) => talls.get(element) ?? (talls.set(element, element.offsetHeight - 2 * SOFT), element.offsetHeight - 2 * SOFT);
  const words = () => {
    // Out of the water, and into it, the first of them comes in its own way.
    if (to < 1) delete stage.dataset.held; else if (to > 1.001) mark(stage, 'held', true);
    const lie = [...new Set([Math.floor(to), Math.ceil(to)])].flatMap((at) => (STOPS[at - 1] && (to >= 1 || stage.dataset.step === 'write') ? [{ ...STOPS[at - 1]!, at }] : []));
    // Where there is room for all three facts they stay where they are.
    const [alone, turns] = [wide <= 760, lie.length === 2 && lie[0]!.name !== lie[1]!.name];
    const room = (part: 'claim' | 'list') => Math.max(...lie.map(({ name }) => { const each = claims.get(name)?.[part]; return each ? tall(each) : 0; }));
    for (const [name, { act, lines, list, facts }] of claims) {
      const here = lie.filter((each) => each.name === name);
      mark(act, 'now', here.length > 0);
      if (!here.length) continue;
      const far = turns ? to - here[0]!.at : 0;
      // The site has a name of its own where these words are.
      const clear = Math.min(...lie.map((each) => (each.name === 'site' ? within(Math.abs(to - each.at), 1 - GIVES, 0.95) : 1)));
      shows(act, clear);
      rolls(lines, far, turns ? room('claim') : 0);
      if (!alone) { lifts(list, -40 * far); shows(list, 1 - within(Math.abs(far), 0.1, 0.5)); }
      for (const [at, fact] of facts.entries()) {
        const its = here.find((each) => each.fact === at);
        mark(fact, 'now', alone || here.length < 2 ? Boolean(its) : its?.at === shown);
        if (alone && (its || name === 'yours')) rolls([fact], turns || !its ? far : to - its.at, turns ? room('list') : tall(list));
      }
    }
  };

  /** What a finger does with it, and on a tablet a wheel and the keys. */
  const held_ = () => {
    one('[data-next]', stage).addEventListener('click', () => goTo(stands() + 1));
    const lets = (throws: number) => {
      const [held, from] = [grip, began?.from ?? goes];
      [grip, began, calm] = [null, null, clock + CALM];
      go();
      if (!held) return;
      // One push leads to the next, however hard it was. A finger that only touched it stops nothing.
      const far = -held.pulled / (high * ONE);
      const on = Math.abs(far) > GIVES || Math.abs(throws) > THROWN && Math.sign(throws) === Math.sign(held.pulled) ? Math.sign(far) : 0;
      goTo(from + on);
      where.speed = Math.min(Math.abs(throws) / (high * ONE), Math.abs(goes - where.at) * 2 * Math.PI / takes) * Math.sign(goes - where.at) * Number(on !== 0);
    };
    /** Whoever has come closer to it with two fingers looks around in it with one. */
    const nearer = () => (visualViewport?.scale ?? 1) > 1.01;
    visualViewport?.addEventListener('resize', () => { story.style.setProperty('--fingers', nearer() ? 'manipulation' : 'pinch-zoom'); });
    story.addEventListener('touchstart', ({ touches }) => {
      if (began) lets(0);
      if (touches.length === 1 && !nearer()) began = { x: touches[0]!.clientX, y: touches[0]!.clientY, at: where.at, from: stands() };
    }, { passive: true });
    story.addEventListener('touchmove', (event) => {
      const [touch] = event.touches;
      if (!began || !touch) return;
      if (event.cancelable) event.preventDefault();
      if (!grip) {
        const [x, y] = [touch.clientX - began.x, touch.clientY - began.y];
        if (Math.abs(y) < STILL || Math.abs(y) < Math.abs(x)) return;
        grip = { y: began.y + Math.sign(y) * STILL, pulled: 0, pace: new Pace() };
        began.at = where.at;
        where.speed = 0;
      }
      grip.pulled = touch.clientY - grip.y;
      grip.pace.add(touch.clientY, event.timeStamp);
      where.at = Math.min(began.from + 1, Math.max(began.from - 1, began.at - grip.pulled / (high * ONE)));
      came();
    }, { passive: false });
    for (const name of ['touchend', 'touchcancel'] as const) story.addEventListener(name, (event) => { if (began) lets(name === 'touchend' ? grip?.pace.of(event.timeStamp) ?? 0 : 0); }, { passive: true });
    // A wheel runs on after the hand has left it: that is still the same push.
    let [last_, fastest, spun] = [0, 0, false];
    document.addEventListener('wheel', (event) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      const speed = Math.abs(event.deltaY);
      if (event.timeStamp - last_ > 160 || speed > fastest * 1.5 + 20) spun = false;
      [last_, fastest] = [event.timeStamp, spun ? speed : 0];
      if (spun || speed < 4) return;
      [spun, fastest] = [true, speed];
      goTo(stands() + Math.sign(event.deltaY));
    }, { passive: false });
    document.addEventListener('keydown', (event) => {
      const on = ({ ArrowDown: 1, PageDown: 1, ' ': 1, ArrowUp: -1, PageUp: -1, Home: -LAST, End: LAST } as Record<string, number>)[event.key];
      if (!on || event.metaKey || event.ctrlKey || event.altKey || (event.target as HTMLElement).closest('[contenteditable], input, [popover]') || event.key === ' ' && (event.target as HTMLElement).closest('button, a')) return;
      event.preventDefault();
      goTo(Math.min(LAST - Number(event.key === 'End'), stands() + (event.shiftKey ? -on : on)));
    });
    // Safari moves the page up for the keyboard, and leaves it there.
    const rests = () => { if (!nearer() && !document.activeElement?.closest('[contenteditable], input') && scrollY !== over) scrollTo({ top: over, behavior: 'instant' }); };
    addEventListener('scroll', rests, { passive: true });
    addEventListener('focusout', () => setTimeout(rests, 120));
    rests();
    Object.assign(early, { hears: false, leads: () => goTo(1) });
    if (early.pushed) goTo(1);
  };

  /** One step of all of them, each at its own pace and in its own turn. */
  const step = (took: number) => {
    const towards = (now: number, wanted: number, up: number, down = up) => (wanted > now ? Math.min(wanted, now + took * up) : Math.max(wanted, now - took * down));
    const eased = (now: number, wanted: number) => { const next = now + (wanted - now) * (1 - Math.exp(-took / FOLLOWS)); return Math.abs(wanted - next) < 0.001 ? wanted : next; };
    // Down before a scene begins, and up once none is left.
    is.far = towards(is.far, eased(is.far, is.told > 0 ? 1 : within(to, ...DIVE)), DIVES);
    if (is.far >= IN[1] || is.told > 0) {
      const now = scene();
      // While somebody holds it, or it still moves, it is not taken from them: the next thing waits.
      const waits = TOUCHED && now && (began || clock < calm || where.at !== goes && !byItself) ? BEGINS[now[0]] + (FACTS[now[0]]?.[stop()!.fact + 1] ?? Infinity) - 0.01 : Infinity;
      const end = Math.min(ends(), waits);
      if (held && held !== now?.[0]) held = null;
      // Whoever goes on before a fact is through is shown the next one.
      const facts = now && !held && FACTS[now[0]];
      const way = now ? within(to, now[1], PLAYS[PLAYS.indexOf(now) + 1]?.[1] ?? Infinity) : 0;
      const fact = facts ? (TOUCHED ? stop()!.fact : NEXT.findLastIndex((from) => way >= from)) as 0 : 0;
      const begins = Math.min(end, (now ? BEGINS[now[0]] : 0) + (facts ? facts[fact] : 0));
      // Whoever goes back to a fact is told it again.
      if (TOUCHED && now && facts) { if (stood?.in === now[0] && fact < stood.at) { is.told = begins; is.sent = Math.min(is.sent, written()); } stood = { in: now[0], at: fact }; }
      const behind = is.told < begins ? begins - is.told : is.told > end ? is.told - end : 0;
      is.told = behind ? towards(is.told, is.told < begins ? begins : end, Math.max(behind / CATCHES_UP, HURRIES)) : towards(is.told, end, 1);
    }
    // Nothing is changed without a yes. Whoever goes back is asked again.
    if (is.told >= BEGINS.publish) choice ??= 'left';
    if (is.told < BEGINS.agents + ASKS) choice = null;
    if (is.told > BEGINS.library + 0.1) net = null;
    // Whoever goes back to before they came finds nobody there yet.
    if (is.told < BEGINS.friends) { for (const who of ['guest', 'mate']) { may.set(who, 'write'); chosen.delete(who); } again.clear(); asked.clear(); }
    const all_ = written();
    is.sent = joined() ? Math.min(all_, is.sent + took * Math.max(SENDS, (all_ - is.sent) / SENDS_ALL_IN)) : Math.min(is.sent, all_);
    const wanted = going ? 1 : spent || is.told < BEGINS.last + 0.6 ? 0 : within(to, ...FILL);
    is.full = going ? towards(is.full, 1, 2.4) : towards(is.full, eased(is.full, wanted), 1.5, 3);
    is.sunk = towards(is.sunk, going && is.full > 0.6 ? 1 : 0, 1.7, 3);
    if (going && is.sunk === 1) { const waiting = arrived; arrived = []; for (const arrive of waiting) arrive(); }
    // Full, and by the hand that is there now: in.
    if (!going && !spent && is.full > 0.995 && wanted > 0.995) void enter();
  };
  const follow = (time: number) => {
    // A frame can have begun before it was asked for.
    const took = Math.max(1, Math.min(600, time - last)) / 1000;
    last = time;
    clock += took;
    const before = JSON.stringify(is);
    if (TOUCHED) glides(Math.min(took, 0.1));
    step(took);
    draw();
    if (TOUCHED) keepsUp();
    const moving = live(Math.min(took, 0.3)) || Boolean(began) || clock < calm || where.at !== goes || swing.at !== 0;
    flows(took);
    mine.was = mine.there ? { x: mine.x, y: mine.y } : null;
    const lives = (moving || again.size > 0 || (pool !== null && covered() > 0)) && clock - touched < RESTS_AFTER;
    frame = JSON.stringify(is) === before && !going && !lives ? 0 : requestAnimationFrame(follow);
  };
  /** When anybody last did anything, and whether it is long ago: water that nobody looks at need not cost a phone its battery. */
  let stirred = performance.now();
  const alone = () => performance.now() - stirred > RESTS_AFTER * 1000;
  const go = () => { touched = clock; stirred = performance.now(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(follow); } };
  /** They are somewhere else now. */
  const came = () => {
    if (TOUCHED) {
      to = Math.min(LAST, Math.max(0, where.at));
      if ((to - furthest) * heads < -MEANT) heads = -heads;
      if ((to - furthest) * heads > 0) furthest = to;
      shown = grip ? Math.min(LAST, Math.max(0, heads > 0 ? Math.ceil(to - GIVES) : Math.floor(to + GIVES))) : goes;
    } else to = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
    if (to < FILL[0]) spent = false;
    if (to > 0.3) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-writes]')?.blur();
    go();
  };

  // As it is where they left it, and not on its way in by itself.
  measure();
  seed = { x: wide * 0.6, y: high * 0.7 };
  to = Math.min(CAME, scrollY) / Math.max(1, high);
  spent = to >= FILL[0];
  is.far = within(to, ...DIVE);
  is.told = is.far === 1 ? ends() : 0;
  is.sent = written();
  draw();
  came();
  if (TOUCHED) held_(); else addEventListener('scroll', came, { passive: true });
  const fits = () => { measure(); came(); draw(); };
  new ResizeObserver(fits).observe(stage);
  // What Safari lays above the page moves the stone in it, and leaves the stage as large as it was.
  addEventListener('resize', fits);
  went = {
    into: () => new Promise((resolve) => { going = true; if (covered() === 1) resolve(); else { arrived.push(resolve); go(); } }),
    out: () => { pond.hidden = true; paper.style.transition = 'opacity 180ms'; paper.style.background = 'var(--ground)'; is.gone = 1; draw(); },
    back: () => { going = false; spent = to >= FILL[0]; if (spent && TOUCHED) goTo(stopOf('last')); is.gone = 0; pond.hidden = false; paper.style.transition = paper.style.background = ''; go(); },
  };

  night.addEventListener('change', ({ matches }) => { [COLOURS, ground] = [coloursOf(matches), groundOf(matches)]; draw(); go(); });

  one('[data-take]', stage).addEventListener('click', () => { choice = 'taken'; go(); });
  one('[data-leave]', stage).addEventListener('click', () => { choice = 'left'; go(); });
  // Without a net they go on writing, and once it is there again all of it goes out at once.
  cloud.addEventListener('click', () => {
    // It can have come back by itself since it was last drawn: what counts is what the sign shows to whoever presses it.
    net = stage.dataset.net === 'on' ? 'off' : 'on';
    if (net === 'off') is.told = Math.min(is.told, BEGINS.write + CUT); else pool?.tap(middle(cloud.getBoundingClientRect()), 0.6);
    draw();
    go();
  });
  for (const act of all('[data-act]', stage)) for (const fact of all('[data-fact] button', act)) fact.addEventListener('click', () => {
    const [name, which] = [act.dataset.act as Name, Number(fact.parentElement!.dataset.fact) as 0];
    opened = null; net = null;
    if (TOUCHED) { goTo(stopOf(name, which)); stood = null; } else held = name;
    is.told = BEGINS[name] + FACTS[name]![which];
    is.sent = Math.min(is.sent, written());
    go();
  });
  const opensHere = (open: boolean) => { opened = { in: scene()?.[0] ?? 'write', open }; };
  for (const panel of panels) panel.addEventListener('pointerdown', () => { opensHere(true); });
  one('[data-search]', stage).addEventListener('click', () => { opensHere(true); opens(); seeks.focus({ preventScroll: true }); });
  // Whoever wants to look for something begins with nothing in it.
  seeks.addEventListener('focus', () => { opensHere(true); sought ??= seeks.value = ''; go(); });
  seeks.addEventListener('input', () => { opensHere(true); sought = seeks.value; go(); });
  share.addEventListener('click', () => { opensHere(!('open' in lend.dataset)); go(); });
  one<HTMLFormElement>('.lend-ask', lend).addEventListener('submit', (event) => {
    event.preventDefault();
    const name = ask.value.trim();
    if (!name) return;
    ask.value = '';
    // Who was sent away can be asked again.
    const known = (['guest', 'mate'] as const).find((each) => one('.lend-name b', rows.get(each)!).textContent === name);
    if (known) { allow(known, 'write'); go(); return; }
    // Room for two. Whoever is asked after that takes the place of the first.
    const who = FRIENDS.find((each) => !asked.has(each)) ?? [...asked].toSorted(([, one_], [, other]) => one_ - other)[0]![0];
    for (const place of [one('.lend-name b', rows.get(who)!), one('.tag b', hands.get(who)!.element)]) place.textContent = name;
    hands.get(who)!.long = 0;
    asked.set(who, clock);
    allow(who, 'write');
    go();
  });
  const allow = (who: string, what: string) => {
    chosen.add(who);
    says(who, what);
    if (what === 'write' && may.has(who) && barred(who)) again.set(who, clock);
    may.set(who, what);
    mark(lend, 'unlinked', may.get('link') === 'ask');
    stage.dataset.barred = ['guest', 'mate'].filter(barred).join(' ');
  };
  for (const panel of panels) panel.addEventListener('click', ({ target }) => {
    const [button, item] = [(target as Element).closest<HTMLElement>('[data-may-of]'), (target as Element).closest<HTMLElement>('[data-set]')];
    if (item && asks) { allow(asks.dataset.mayOf!, item.dataset.set!); asks.focus({ preventScroll: true }); }
    menu(button === asks ? null : button);
    go();
  });
  for (const panel of panels) panel.addEventListener('keydown', (event) => { if (event.key === 'Escape') { if (event.target === seeks) { seeks.blur(); opensHere(false); go(); } asks?.focus({ preventScroll: true }); menu(null); } });
  addEventListener('pointerdown', ({ target }) => { if (asks && !panels.some((panel) => panel.contains(target as Node))) menu(null); });
  copy.addEventListener('click', () => { void navigator.clipboard?.writeText(location.origin).then(() => { copied = clock + 1.8; go(); }, () => undefined); });
  // The text goes, and comes back in the look that was chosen last.
  const looks = one('.looks', stage);
  const themes = all('button', looks);
  for (const [at, button] of themes.entries()) button.addEventListener('click', () => {
    for (const each of themes) each.setAttribute('aria-pressed', String(each === button));
    looks.style.setProperty('--at', String(at));
    mark(stage, 'turns', true);
    void rest(TURNS).then(() => { if (button.ariaPressed !== 'true') return; stage.dataset.look = button.dataset.look; mark(stage, 'turns', false); go(); });
  });
  for (const button of all('[data-publish]', stage)) button.addEventListener('click', () => { seed = middle(button.getBoundingClientRect()); if (TOUCHED) goTo(stopOf('site')); else scrollTo({ top: story.offsetTop + (PLAYS.find(([name]) => name === 'site')![1] + 0.12) * high, behavior: 'instant' }); });

  // Whoever moves or presses anywhere moves the water there.
  const moves = (x: number, y: number, mouse: boolean) => { if (!mine.there) mine.was = { x, y }; Object.assign(mine, { x, y, there: true, mouse }); go(); };
  stage.addEventListener('pointermove', (event) => { if (event.pointerType === 'touch') return; mine.busy = Boolean((event.target as Element).closest('.lend, .advice, .desk-top')); moves(event.clientX, event.clientY, true); });
  stage.addEventListener('pointerleave', () => { if (mine.mouse) mine.there = false; });
  // A finger that scrolls is no pointer any more, but still a finger.
  for (const name of ['touchstart', 'touchmove'] as const) stage.addEventListener(name, ({ touches: [touch] }) => { if (touch) { if (name === 'touchstart') mine.there = false; moves(touch.clientX, touch.clientY, false); poured?.moves(touch.clientX, touch.clientY); } }, { passive: true });
  for (const name of ['touchend', 'touchcancel'] as const) stage.addEventListener(name, () => { mine.there = false; }, { passive: true });
  stage.addEventListener('click', (event) => {
    const { clientX: x, clientY: y } = event;
    if (!x && !y) return;
    if (covered() < 1 || atEnd()) { poured?.taps(x, y); return; }
    if ((event.target as Element).closest('button, a, [data-yours], .lend')) return;
    pool?.drop({ x, y }, COLOURS.you!, 1.15, 0.9);
    called = { x, y, until: clock + 1.1 };
    go();
  });

  /** The one that the page itself shows there. */
  const stoneOf = (dark: boolean) => { const [small, all_] = [matchMedia('(max-width: 760px)').matches, one('picture', stones[0]!)]; const of = all_.querySelectorAll('source'); return small ? of[dark ? 0 : 1]!.srcset : dark ? of[2]!.srcset : one<HTMLImageElement>('img', all_).src; };
  let poured: ReturnType<typeof pour> = null;
  later(() => {
    poured = pour(canvas, water, { stone: stoneOf, begins: () => { stage.dataset.pours = ''; }, place, most: FINEST, goesOn: true, calm: true, rests: () => document.hidden || (!going && (covered() === 1 || alone())) });
    // Over the words as well as over the water.
    stage.addEventListener('pointermove', (event) => { if (event.pointerType !== 'touch') poured?.moves(event.clientX, event.clientY); });
    stage.addEventListener('input', () => go());
    // By itself, or the page would stand still for both at once.
    later(() => {
      pool = pondOf(pond, FINEST, () => over);
      if (!pool) return;
      stage.dataset.pools = '';
      void hill.decode().then(() => { pool?.look(hill); go(); }, () => { delete stage.dataset.pools; });
      go();
    });
  });
}

// --- The headline, to be written over ----------------------------------------------------------------

const MOST = { title: 60, about: 160, line: 60 };
/** What they wrote, to go on with. */
const wrote: { title?: string; text?: string; line?: string } = {};

/** What somebody wrote there, and nothing where nobody did. */
const said = (place: HTMLElement) => ('writes' in place.dataset && !('free' in place.dataset) ? '' : place.innerText).replaceAll('\u00a0', ' ').replace(/\n+$/u, '').trim();

function write(): void {
  const places = all('[data-writes]');
  const [title, about] = places as [HTMLElement, HTMLElement];
  const first = new Map(places.map((place) => [place, [...place.childNodes]]));
  const printed = (place: HTMLElement) => all('.line, .turns b, [data-turn][data-now]', place).map(({ className, textContent }) => (className === 'line' ? textContent!.trim() : textContent!)).join(place === title ? '\n' : '') || place.textContent!;
  const as = new Map(places.map((place) => [place, printed(place)]));
  const free = (place: HTMLElement) => { if (!('free' in place.dataset)) { as.set(place, printed(place)); place.textContent = as.get(place)!; place.dataset.free = ''; } };
  /** As large as it can be in the room that it has: a few words on two lines, more on three. */
  const fit = () => {
    if (!('free' in title.dataset)) { title.style.removeProperty('--fit'); return; }
    for (const size of [1, 0.88, 0.76, 0.66, 0.57, 0.49, 0.42]) {
      title.style.setProperty('--fit', String(size));
      const { lineHeight } = getComputedStyle(title);
      if (title.scrollWidth <= title.clientWidth + 1 && title.clientHeight < parseFloat(lineHeight) * (size > 0.8 ? 2.5 : 3.5)) return;
    }
  };
  const tell = () => {
    for (const place of places) if (!place.textContent!.trim() && place.childNodes.length) place.replaceChildren();
    const [large, small] = [said(title), said(about)];
    const between = { zh: '，', ja: '、' }[page.lang] ?? ' ';
    if (large && large !== as.get(title)) wrote.title = large.split('\n').map((line) => line.trim()).filter(Boolean).join(between); else delete wrote.title;
    if (small && small !== as.get(about)) wrote.text = small; else delete wrote.text;
    const theirs = Boolean(wrote.title ?? wrote.text);
    mark(one('.stage'), 'theirs', theirs);
    for (const ready of all('[data-on]')) { ready.dataset.printed ??= ready.textContent!; ready.textContent = theirs ? ready.dataset.on! : ready.dataset.printed; }
    water.ink = ink = Math.min(0.85, INK + (theirs ? (large.length + small.length) * 0.012 : 0));
    fit();
  };
  for (const place of places) {
    place.setAttribute('contenteditable', 'plaintext-only');
    if (place.contentEditable !== 'plaintext-only') place.setAttribute('contenteditable', 'true');
    place.spellcheck = false;
    place.setAttribute('enterkeyhint', place === title ? 'next' : 'done');
    place.addEventListener('pointerdown', () => free(place));
    // What was pressed is gone by then, and Safari gives the focus to nobody.
    place.addEventListener('pointerup', ({ pointerType, clientX, clientY }) => {
      if (pointerType !== 'mouse' || document.activeElement === place) return;
      place.focus({ preventScroll: true });
      const at = document.caretRangeFromPoint?.(clientX, clientY);
      if (at && place.contains(at.startContainer)) getSelection()?.collapse(at.startContainer, at.startOffset); else toEnd(place);
    });
    place.addEventListener('focus', () => {
      if (page.dataset.write) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: page.dataset.write }));
      delete page.dataset.write;
      free(place);
    });
    place.addEventListener('blur', () => {
      if (said(place) && said(place) !== as.get(place)) return;
      place.replaceChildren(...first.get(place)!);
      delete place.dataset.free;
      tell();
    });
    place.addEventListener('beforeinput', (event) => {
      if (event.inputType.startsWith('insert') && !event.isComposing && getSelection()?.isCollapsed && place.textContent!.length >= MOST[place.dataset.writes as keyof typeof MOST]) event.preventDefault();
      if (event.inputType.startsWith('format')) event.preventDefault();
    });
    place.addEventListener('paste', (event) => { event.preventDefault(); document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') ?? '').replaceAll(/\s+/gu, ' ').slice(0, MOST[place.dataset.writes as keyof typeof MOST])); });
    place.addEventListener('drop', (event) => event.preventDefault());
    place.addEventListener('input', tell);
    place.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') place.blur();
      if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
      event.preventDefault();
      if (place === title) toEnd(about); else place.blur();
    });
  }
  const toEnd = (place: HTMLElement) => { free(place); place.focus({ preventScroll: true }); getSelection()?.selectAllChildren(place); getSelection()?.collapseToEnd(); };
  // Whoever just begins to type means the headline, or that line once it is there.
  window.addEventListener('keydown', (event) => {
    if (document.activeElement !== document.body || event.ctrlKey || event.metaKey || event.altKey || event.key === ' ' || [...event.key].length !== 1) return;
    const yours = document.querySelector<HTMLElement>('[data-yours]');
    if (yours && 'on' in yours.dataset && ['friends', 'publish'].includes(one('.stage').dataset.step!)) yours.focus({ preventScroll: true });
    else if (still || one('.stage').dataset.step === 'hello') toEnd(title);
  });
  addEventListener('resize', fit);
  drawCaret(places);
  // Under the headline the end of the line changes, for as long as somebody is there to read it and does not write there.
  const turns = all('[data-turn]', about);
  let turned = 0;
  if (!still) setInterval(() => {
    if (one('.stage').dataset.step !== 'hello' || document.hidden || 'free' in about.dataset || about.matches(':hover') || turned > MOST_TURNS) return;
    const [now, next] = [turns[turned % turns.length]!, turns[++turned % turns.length]!];
    for (const turn of turns) { mark(turn, 'was', turn === now); mark(turn, 'now', turn === next); }
  }, TURNS_EVERY);
  // Letters that came later are not as wide as those that stood in for them.
  document.fonts.addEventListener('loadingdone', fit);
}

/** The line under the text is on the site as soon as it is written, and in the text they go on with. */
function under(): void {
  const [yours, out] = [one('[data-yours]'), one('[data-out]')];
  yours.setAttribute('contenteditable', 'plaintext-only');
  if (yours.contentEditable !== 'plaintext-only') yours.setAttribute('contenteditable', 'true');
  yours.spellcheck = false;
  yours.setAttribute('enterkeyhint', 'done');
  yours.addEventListener('input', () => {
    if (!yours.textContent!.trim()) yours.replaceChildren();
    out.textContent = said(yours);
    if (said(yours)) wrote.line = said(yours); else delete wrote.line;
  });
  yours.addEventListener('beforeinput', (event) => { if (event.inputType.startsWith('format') || event.inputType.startsWith('insert') && !event.isComposing && yours.textContent!.length >= MOST.line) event.preventDefault(); });
  yours.addEventListener('paste', (event) => { event.preventDefault(); document.execCommand('insertText', false, (event.clipboardData?.getData('text/plain') ?? '').replaceAll(/\s+/gu, ' ').slice(0, MOST.line)); });
  yours.addEventListener('drop', (event) => event.preventDefault());
  yours.addEventListener('keydown', (event) => { if (event.key === 'Escape' || event.key === 'Enter' && !event.isComposing) { event.preventDefault(); yours.blur(); } });
}

// --- In ----------------------------------------------------------------------------------------

/** The app, asked for while the page is read, so that it is there when somebody wants in. */
function getReady(): void {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  for (const href of JSON.parse(document.querySelector('[data-app]')!.textContent!) as string[]) document.head.append(Object.assign(document.createElement('link'), href.endsWith('.css') ? { rel: 'preload', as: 'style', href } : { rel: 'modulepreload', href }));
}
const readied = new Promise<void>((resolve) => { addEventListener('load', () => setTimeout(resolve, 1200), { once: true }); });
void readied.then(getReady);

const FULL = 503;
async function enter(): Promise<void> {
  if (page.dataset.going !== undefined) return;
  page.dataset.going = '';
  const troubles = all('[data-trouble]');
  for (const trouble of troubles) trouble.textContent = '';
  const { lang } = page;
  try {
    localStorage.setItem('tongue', lang);
    // Of somebody whose copy is gone by now.
    localStorage.removeItem('library');
  } catch { /* a browser that keeps nothing asks the app again */ }
  try {
    const [answer] = await Promise.all([fetch('/api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang, ...wrote }) }), went?.into()]);
    if (!answer.ok) throw Object.assign(new Error('demo'), { full: answer.status === FULL });
    went?.out();
    if (went) await rest(180);
    // Whoever followed a link goes where it leads.
    if (/^\/(?:en|zh|ja)?\/?$/u.test(location.pathname)) location.assign('/'); else location.reload();
  } catch (error) {
    delete page.dataset.going;
    went?.back();
    for (const trouble of troubles) trouble.textContent = trouble.dataset[(error as { full?: boolean }).full ? 'full' : 'failed']!;
  }
}
for (const button of all('[data-go]')) button.addEventListener('click', () => void enter());
write();
// The stone is seen before the rest begins: to lay out the window of the app takes a slow phone a while, and would keep the picture waiting.
if (!still) void Promise.race([one<HTMLImageElement>('[data-stone] img').decode().catch(() => undefined), rest(1500)]).then(() => new Promise(requestAnimationFrame)).then(() => {
  for (const story of all('[data-story]')) tell(story);
  under();
});
// Back from the app by the browser's own button: as it was.
addEventListener('pageshow', (event) => { if ((event as PageTransitionEvent).persisted) { delete page.dataset.going; went?.back(); } });
