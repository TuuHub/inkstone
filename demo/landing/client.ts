// What moves on the first page, and the way in. The page is whole without it.
// It is one screen, and scrolling turns what is on it: at each place a scene
// begins, plays by itself, and stays as it ends. The way down into the water follows
// the hand, and so does the ink that rises in the stone at the end. In between all of
// it is water: whoever moves over it leaves ink there, and the others who are in it
// come, write, and get out of the way.

import { fitted } from '#core/shared/fitted.ts';
import { FILLS, pour, wants, WELL } from '../../src/client/ui/water.ts';
import { drawCaret } from './caret.ts';
import { type Aim, fly, gather, type Hand } from './hands.ts';
import { fill as pondOf, type Ground, type Ink, inkOf, type Pool, type Spot, type View } from './pool.ts';

fitted();

const page = document.documentElement;
const still = !page.classList.contains('pinned');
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
const SCENES = [['write', 0.8, 4.4], ['friends', 1.4, 5.1], ['agents', 2, 5.6], ['publish', 2.65, 0.8], ['site', 3.1, 1.5], ['kinds', 3.65, 0.8], ['last', 4.35, 2.4]] as const;
type Name = typeof SCENES[number][0];
const BEGINS = Object.fromEntries(SCENES.map(([name], at) => [name, SCENES.slice(0, at).reduce((sum, [, , plays]) => sum + plays, 0)])) as Record<Name, number>;
/** Down to the water, and into it. */
const DIVE = [0, 0.8] as const;
const IN = [0.6, 0.94] as const;
/** Ink rises between the two. At the second the page ends. */
const FILL = [4.75, 5.47] as const;
/** In seconds from where the scene begins. */
const WRITES = { you: ['write', 0.1, 2.9], guest: ['friends', 2.4, 3.2], mate: ['friends', 3.1, 4.6] } as const;
/** In the middle of it the net is gone for a while. */
const [CUT, JOINS] = [0.95, 3.4] as const;
/** What has been written gets through this quickly, in letters a second. */
const [SENDS, SENDS_ALL_IN] = [70, 0.3] as const;
/** What is shared opens, and they are asked by name, one after the other. On a phone it makes room again. */
const [OPENS, CLOSES] = [0.35, 2.1] as const;
const ASKED = { guest: [0.6, 0.95], mate: [1.3, 1.6] } as const;
/** So long before they write they are there. */
const COMES = 0.95;
/** The agents: one strikes it out and does the sum, the other looks it over. Then they wait for whoever reads this. */
const [STRUCK, SUMS, TICKED, ASKS, WAITS, TAKEN, LAUGHS] = [[0.75, 1.05], [1.25, 2.45], [2.75, 3.1], 3.3, 3.7, 3.8, 4.3] as const;
const [SHOWS, SET] = [1.5, 0.55] as const;
/** How high the other phone is for how wide it is. */
const TALL = 2.087;
/** When whoever reads this may write a line too, and when the address of the site is there. */
const [YOURS, LIVE] = [4.8, 1.3] as const;
/** Who writes which letters of the way in, all at once. */
const LETTERS = [['mate', [0], 1.15], ['guest', [1], 1.5], ['claude', [2], 1.4], ['chatgpt', [3, 4], 1.6]] as const;
const LETTERS_FROM = 0.5;
/** So long ink takes from the sheet to the other device. */
const RUNS = 0.45;
/** What was passed over is made up for in this time. */
const CATCHES_UP = 0.35;
/** What a wheel does in jumps is followed in this time. */
const FOLLOWS = 0.07;
/** As many points as the water is drawn with: a phone has a finer screen than anybody can see on smoke. */
const FINEST = matchMedia('(pointer: coarse)').matches ? 1_600_000 : 2_600_000;
/** In seconds a frame. */
const GIVES_UP = 0.14;
/** With nobody there for so long, all of it comes to rest. */
const RESTS_AFTER = 40;

const coloursOf = (dark: boolean): Record<string, Ink> => Object.fromEntries(Object.entries({ you: ['#262523', '#e8e6e2'], mate: ['#3f6b55', '#86bfa1'], guest: ['#6b4c77', '#b795c6'], claude: ['#c96a48', '#e58c69'], chatgpt: ['#1d1d1c', '#d5d3cf'] }).map(([who, [day, dark_]]) => [who, inkOf((dark ? dark_ : day)!, dark)]));
let COLOURS = coloursOf(night.matches);
/** `--page`, by day and by night. */
const groundOf = (dark: boolean): Ground => ({ page: dark ? [0.098, 0.098, 0.094] : [0.996, 0.996, 0.992], night: dark });
let ground = groundOf(night.matches);
const LEFT = new Set(['mate', 'claude', 'friend-0', 'reader-1', 'reader-2']);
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
  const stage = one('.stage', story);
  const [paper, canvas, mends, correction, sheet, answer, publish, piece, stoneAtEnd, share, yours, address, device, state] = [one('.paper', stage), one<HTMLCanvasElement>('.water', stage), one('.mends', stage), one('.correction', stage), one('.sheet', stage), one<HTMLButtonElement>('.answer', stage), one<HTMLButtonElement>('.publish', stage), one('.piece', stage), one('[data-stone="last"]', stage), one('[data-share]', stage), one('[data-yours]', stage), one('.address', stage), one('.far', stage), one('.state', stage)];
  const [stones, fill, hill] = [all('[data-stone]', stage), one('.fill', stage), one<HTMLImageElement>('.hill img', stage)];
  const pond = one<HTMLCanvasElement>('.pool', stage);
  const hands = gather(stage);

  // Who writes what, and when each of it begins and ends.
  const pieces = all('.types', stage).map((element) => ({ element, letters: [...one('[data-there]', element).textContent!], who: element.dataset.who as keyof typeof WRITES, from: 0, to: 0, before: 0, shown: '' }));
  for (const [who, [scene, from, to]] of Object.entries(WRITES)) {
    const theirs = pieces.filter((piece) => piece.who === who);
    const total = theirs.reduce((sum, { letters }) => sum + letters.length, 0);
    let before = 0;
    const at = () => BEGINS[scene] + from + (to - from) * before / total;
    for (const piece of theirs) { piece.from = at(); piece.before = before; before += piece.letters.length; piece.to = at(); }
  }
  /** The same on their other device, which has only what has got through. */
  const far = all('[data-far]', stage).map((element, at) => ({ element, piece: pieces.filter(({ who }) => who === 'you')[at]!, shown: -1 }));
  const farMend = one('[data-far-mend]', stage);
  /** What stands right after the mistake: once it is begun, so is that. */
  const afterwards = pieces.find(({ element }) => element.previousElementSibling === mends)!;
  const by = (who: string) => all(`[data-by="${who}"]`, correction) as unknown as SVGGElement[];
  const sum = plan(by('claude'), BEGINS.agents + SUMS[0], BEGINS.agents + SUMS[1]);
  const tick = plan(by('chatgpt'), BEGINS.agents + TICKED[0], BEGINS.agents + TICKED[1]);
  const letters = new Map(LETTERS.map(([who, which, until]) => [who as string, plan(which.map((at) => one(`[data-letter="${at}"]`, stage) as unknown as SVGGElement), BEGINS.last + LETTERS_FROM, BEGINS.last + LETTERS_FROM + until)]));

  let [wide, high] = [0, 0];
  let lies = stones.map(() => ({ x: 0, y: 0, reach: 1 }));
  const measure = () => {
    [wide, high] = [stage.clientWidth, stage.clientHeight];
    lies = stones.map((stone) => ({ x: stone.offsetLeft, y: stone.offsetTop, reach: stone.offsetWidth / 2 * FILLS }));
    // The phone is seen whole where there is room for that. Where there is not, its lower end is well out of the window, and not just its corners.
    const screen = one('.far-screen', device);
    let from = high;
    for (let on: Element | null = screen; on instanceof HTMLElement && on !== stage; on = on.offsetParent) from -= on.offsetTop;
    from += parseFloat(device.style.getPropertyValue('--sinks') || '0');
    const whole = (from - 28) / TALL;
    const phone = whole > 206 ? Math.min(252, whole) : Math.max(206, Math.min(236, wide * 0.164));
    device.style.setProperty('--phone', `${phone.toFixed(1)}px`);
    device.style.setProperty('--sinks', `${whole > 206 ? 0 : Math.max(0, from - phone * (TALL - 0.24)).toFixed(1)}px`);
    mark(device, 'short', from < 330);
  };

  /** Where they have scrolled to. */
  let to = 0;
  /** What is seen now. `far`: into the water. `told`: seconds of the scenes. `sent`: so many letters have got through to the other device. `full`, `sunk`, `gone`: the ink, into it, and out of it onto the paper of the app. */
  const is = { far: 0, told: 0, sent: 0, full: 0, sunk: 0, gone: 0 };
  let [going, spent, frame, last, clock, touched] = [false, false, 0, 0, 0, 0];
  let arrived: (() => void)[] = [];
  /** What became of what the agents found, which of the two is seen, and since when somebody is under water. */
  let [choice, kind, under]: ['taken' | 'left' | null, 'note' | 'post' | null, number] = [null, null, -1];
  /** Whether there is a net, if it was they who said so. */
  let net: 'on' | 'off' | null = null;
  const joined = () => (net ? net === 'on' : is.told < BEGINS.write + CUT || is.told >= BEGINS.write + JOINS);
  /** Who may do what with it, and since when somebody writes theirs once more who was not let before. */
  const may = new Map<string, string>([['guest', 'write'], ['mate', 'write'], ['link', 'read']]);
  const again = new Map<string, number>();
  const barred = (who: string) => may.get(who) !== 'write';
  /** Those whom whoever reads this has asked, and when. */
  const asked = new Map<string, number>();
  /** Whether what shares it is open, if they said so. */
  let opened: boolean | null = null;
  const toldOf = (who: keyof typeof WRITES) => {
    const [where, from] = WRITES[who];
    return again.has(who) ? Math.min(is.told, BEGINS[where] + from - 0.7 + clock - again.get(who)!) : is.told;
  };
  let pool: Pool | null = null;

  const scene = () => SCENES.findLast(([, from]) => to >= from);
  const ends = () => { const now = scene(); return now ? BEGINS[now[0]] + (now[0] === 'agents' && !choice ? WAITS : now[2]) : 0; };
  /** The water that covers all hides which of the two stones is under it. */
  const atEnd = () => is.told > BEGINS.last;
  const covered = () => (atEnd() ? 1 - within(is.told, BEGINS.last + 0.05, BEGINS.last + 0.7) : within(is.far, ...IN));

  /** From where the stone lies to where its water is all there is. */
  const place = () => {
    const from = lies[atEnd() ? 1 : 0]!;
    const near = Math.max(atEnd() ? 0 : 1 - (1 - is.far) ** 1.7, is.sunk ** 2 * (3 - 2 * is.sunk));
    const comes = atEnd() ? 0.92 + 0.08 * (1 - (1 - within(is.told, BEGINS.last, BEGINS.last + 0.7)) ** 3) : 1;
    const reach = Math.hypot(wide, high) / 2 / WELL.wide * 1.04;
    const end = { x: wide / 2 - WELL.x * reach, y: high / 2 + WELL.y * reach };
    return { x: from.x + (end.x - from.x) * near, y: from.y + (end.y - from.y) * near, reach: from.reach * comes * (reach / from.reach) ** near };
  };

  /** How many letters they have written themselves. */
  const written = () => pieces.reduce((sum, { who, letters: { length }, from, to: until }) => sum + (who === 'you' ? Math.round(within(is.told, from, until) * length) : 0), 0);

  /** What it is shared with, as far as that has come. */
  const [lend, ask] = [one('.lend', stage), one<HTMLInputElement>('.lend-ask input', stage)];
  const rows = new Map(all('[data-lent]', lend).map((row) => [row.dataset.lent!, row]));
  let typed = '';
  const shares = () => {
    const t = is.told - BEGINS.friends;
    const open = opened ?? (t >= OPENS && (wide > 760 || t < CLOSES));
    if (open === !('open' in lend.dataset)) { mark(lend, 'open', open); share.setAttribute('aria-expanded', String(open)); if (!open) menu(null); }
    for (const [who, row] of rows) {
      const [there, came] = who in ASKED ? [t >= ASKED[who as 'mate'][1], t >= WRITES[who as 'mate'][1] - COMES] : [asked.has(who), clock - (asked.get(who) ?? Infinity) > 1.3];
      mark(row, 'in', there && may.get(who) !== 'gone');
      mark(row, 'came', came);
    }
    // Their names are typed there, unless somebody types there.
    if (document.activeElement === ask || ask.value !== typed) return;
    const now = Object.entries(ASKED).find(([, [from, until]]) => t >= from - 0.1 && t < until);
    const name = now ? [...one('.lend-name b', rows.get(now[0])!).textContent!] : [];
    ask.value = typed = now ? name.slice(0, Math.ceil(within(t, now[1][0] - 0.1, now[1][1] - 0.15) * name.length)).join('') : '';
  };
  /** The one that says who may do what, under the button that was pressed. */
  let asks: HTMLElement | null = null;
  const menu = (button: HTMLElement | null) => {
    asks?.setAttribute('aria-expanded', 'false');
    for (const each of all('.menu', lend)) each.hidden = true;
    asks = button;
    if (!button) return;
    const { mayOf } = button.dataset as { mayOf: string };
    const list = one(`[data-menu="${mayOf === 'link' ? 'link' : 'who'}"]`, lend);
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    for (const item of all('[data-set]', list)) mark(item, 'on', item.dataset.set === may.get(mayOf));
    const [around, { bottom, top }] = [lend.getBoundingClientRect(), button.getBoundingClientRect()];
    const below = bottom + 4 + list.offsetHeight < high;
    list.style.top = `${(below ? bottom + 4 : top - 4 - list.offsetHeight) - around.top}px`;
  };

  const draw = () => {
    const now = scene();
    stage.dataset.step = is.far < IN[1] || !now ? (is.far > 0.03 ? 'dive' : 'hello') : now[0];
    paper.style.opacity = String(Math.max(covered(), is.gone));
    const sent = Math.round(is.sent);
    for (const piece of pieces) {
      const { element, letters: said, from, who, before } = piece;
      const count = barred(who) && who !== 'you' ? 0 : Math.round(within(toldOf(who), from, piece.to) * said.length);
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
    // One caret for each: where they are, or where they were last.
    for (const [who, [where]] of Object.entries(WRITES)) {
      const theirs = pieces.filter((piece) => piece.who === who);
      const here = theirs.findLast(({ from }) => toldOf(who as keyof typeof WRITES) > from) ?? theirs[0]!;
      for (const piece of theirs) { mark(piece.element, 'now', now?.[0] === where && piece === here); mark(piece.element, 'goes', within(toldOf(piece.who), piece.from, piece.to) % 1 > 0); }
    }
    const settled = is.told >= BEGINS.agents + TAKEN;
    const mended = settled && choice === 'taken';
    mark(mends, 'written', is.told >= afterwards.from);
    mends.style.setProperty('--struck', String(within(is.told, BEGINS.agents + STRUCK[0], BEGINS.agents + STRUCK[1])));
    mark(mends, 'found', is.told >= BEGINS.agents + STRUCK[1]);
    mark(mends, 'taken', mended);
    mark(stage, 'taken', mended);
    mark(stage, 'left', settled && !mended);
    sum.draw(is.told); tick.draw(is.told);
    for (const letter of letters.values()) letter.draw(is.told);
    mark(stage, 'asks', is.told >= BEGINS.agents + ASKS && !settled);
    mark(answer, 'done', mended);
    shares();
    mark(yours, 'on', is.told >= BEGINS.friends + YOURS);
    mark(stage, 'live', is.told >= BEGINS.site + LIVE);
    const [on, kept] = [joined(), written() - sent];
    if (stage.dataset.net !== (on ? 'on' : 'off')) {
      stage.dataset.net = on ? 'on' : 'off';
      for (const button of all('[data-net-to]', stage)) button.setAttribute('aria-pressed', String((button.dataset.netTo === 'on') === on));
    }
    state.textContent = kept > 2 ? state.dataset.keptAs!.replace('{n}', String(kept)) : on && sent ? state.dataset.synced! : '';
    mark(device, 'gets', on && kept > 0);
    mark(publish, 'done', is.told > BEGINS.site);
    // The button that sends it out becomes the address where it is.
    if (now?.[0] === 'publish') {
      const [button, box] = [middle(publish.getBoundingClientRect()), address.offsetParent!.getBoundingClientRect()];
      address.style.setProperty('--away', `${button.x - box.left - address.offsetLeft}px ${button.y - box.top - address.offsetTop - address.offsetHeight / 2}px`);
    }
    if (now?.[0] !== 'kinds') kind = null;
    mark(piece, 'set', kind ? kind === 'post' : is.told >= BEGINS.kinds + SET);
    // By night one goes down into the dark, so the stone is full of it from the start.
    water.full = !atEnd() && night.matches ? 1 : is.full;
    water.ink = atEnd() ? 0 : going ? 1 : ink;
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
    const page = sheet.getBoundingClientRect();
    const out: Partial<Record<string, Aim>> = {};
    if (now[0] === 'friends') {
      for (const who of ['mate', 'guest'] as const) {
        const [, from, done] = WRITES[who];
        const [stopped, now_] = [barred(who), toldOf(who) - BEGINS.friends];
        if (now_ < from - COMES || may.get(who) === 'gone') continue;
        const caret = one('.types[data-now] .caret', stage.querySelector<HTMLElement>(`.types[data-who="${who}"]`)!.parentElement!).getBoundingClientRect();
        const pen = { x: caret.left + 5, y: caret.bottom - caret.height * 0.1 };
        const seats = who === 'mate'
          ? [{ x: pen.x + 8, y: pen.y + 8 }, small ? { x: page.left + 10, y: page.bottom + 46 } : { x: page.left - 150, y: page.top + page.height * 0.62 }]
          : [small ? { x: page.right - 110, y: page.bottom + 20 } : { x: page.right + 14, y: caret.top }, small ? { x: page.right - 130, y: page.bottom + 70 } : { x: page.right + 20, y: page.top + 12 }];
        const writes = !stopped && now_ >= from - 0.12 && now_ < done + 0.25;
        out[who] = { ...(writes || !stopped && now_ < from ? pen : now_ < done + 1.2 ? seats[0]! : turn(who, seats)), firm: writes, says: stopped ? 'barred' : now_ < done + 0.2 ? 'begins' : undefined };
      }
      for (const [at, who] of FRIENDS.entries()) {
        const since = clock - (asked.get(who) ?? Infinity) - 1.3;
        if (since > 0 && may.get(who) !== 'gone') out[who] = { ...(small ? { x: page.left + 6 + page.width * 0.46 * at, y: Math.min(high - 96, page.bottom + 84) } : { x: page.right + 30 - 10 * at, y: page.top + page.height * (0.3 + 0.52 * at) }), says: barred(who) ? 'barred' : since < 3 ? 'begins' : undefined };
      }
    }
    if (now[0] === 'agents') {
      const [wrong, line] = [mends.getBoundingClientRect(), one('.sum', stage).getBoundingClientRect()];
      const struck = within(t, ...STRUCK);
      const right = line.left + line.width;
      const seat = { claude: small ? { x: page.left + 4, y: line.bottom + 92 } : { x: page.left - 176, y: line.top + 8 }, chatgpt: small ? { x: page.left + 110, y: line.bottom + 78 } : { x: right + 18, y: line.top + line.height * 0.35 } };
      const says = choice && is.told >= BEGINS.agents + LAUGHS ? choice : undefined;
      // Both are glad, and fly around it once.
      const glad = choice === 'taken' ? within(t, TAKEN + 0.05, LAUGHS + 0.5) : 0;
      // Whom it is about comes back to hear it.
      if (choice && t > TAKEN) out.mate = { ...(small ? { x: page.right - 150, y: wrong.top + 34 } : { x: Math.min(wide - 220, page.right + 20), y: page.top + 6 }), says: choice };
      const around = (from: number): Spot => { const at = middle(wrong); const way = from + glad * Math.PI * 2; return { x: at.x + Math.cos(way) * 84, y: at.y + Math.sin(way) * 58 }; };
      out.claude = glad > 0 && glad < 1 ? around(Math.PI)
        : t < SUMS[0] ? { x: wrong.left - 4 + (wrong.width + 8) * struck, y: wrong.top + wrong.height * (0.72 - 0.4 * struck), firm: t > STRUCK[0] - 0.1, says: 'begins' }
          : t < SUMS[1] + 0.1 ? { ...sum.pen(is.told), firm: true, says: 'begins' } : { ...seat.claude, says };
      // It reads along until the sum is there.
      const reads = within(t, 0.7, TICKED[0] - 0.35);
      if (t > 0.25) {
        out.chatgpt = glad > 0 && glad < 1 ? around(0)
          : t < TICKED[0] - 0.3 ? { x: page.left + page.width * (0.95 - 0.55 * Math.sin(reads * Math.PI)), y: page.top + (wrong.top - page.top) * (0.2 + 0.55 * reads) }
            : t < TICKED[1] + 0.1 ? { ...tick.pen(is.told), firm: t > TICKED[0] - 0.1 } : { ...seat.chatgpt, says: says ?? 'checked' };
      }
    }
    if (now[0] === 'publish') {
      const { right, top } = publish.getBoundingClientRect();
      Object.assign(out, small
        ? { guest: { x: right + 16, y: top - 2, says: 'press' } }
        : { guest: { x: right + 16, y: top - 14, says: 'press' }, mate: { x: wide * 0.2, y: high * 0.62 }, claude: { x: wide * 0.34, y: high * 0.82 }, chatgpt: { x: Math.min(wide - 150, page.right + 24), y: page.top + page.height * 0.3 } });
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
    const box = { left: hill.offsetLeft, top: hill.offsetTop, wide: hill.offsetWidth, high: hill.offsetHeight };
    // Among photographs it comes closer.
    near += ((stage.dataset.look === 'photos' ? 1.2 : 1) - near) * 0.06;
    const large = Math.max(box.wide / hill.naturalWidth, box.high / hill.naturalHeight) * (wide <= 760 ? 1 : 1.05) * near;
    const [w, h] = [hill.naturalWidth * large, hill.naturalHeight * large];
    const [x, y] = mine.there ? [mine.x / wide - 0.5, mine.y / high - 0.5] : [0, 0];
    lean.x += (x - lean.x) * 0.05; lean.y += (y - lean.y) * 0.05;
    return { shown: 1 - (1 - shown) ** 1.6, from: seed, left: box.left + (box.wide - w) * 0.62 - lean.x * 26, top: box.top + (box.high - h) * 0.42 - lean.y * 16, wide: w, high: h };
  };
  const lean = { x: 0, y: 0 };
  let near = 1;
  /** The sheet that is read, while somebody can read it. */
  const reads = () => ({ left: sheet.offsetLeft, top: sheet.offsetTop, wide: sheet.offsetWidth, high: sheet.offsetHeight, much: Math.min(within(is.told, 0, 0.6), 1 - within(is.told, BEGINS.site, BEGINS.site + 0.4)) });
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
      const [from, till] = [one('.types[data-now] .caret', sheet).getBoundingClientRect(), one('.far-screen', device).getBoundingClientRect()];
      const [a, b] = [{ x: sheet.offsetLeft - 20, y: Math.min(high - 40, from.bottom) }, { x: till.right + 12, y: Math.min(high - 60, till.top + 120) }];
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

  /** One step of all of them, each at its own pace and in its own turn. */
  const step = (took: number) => {
    const towards = (now: number, wanted: number, up: number, down = up) => (wanted > now ? Math.min(wanted, now + took * up) : Math.max(wanted, now - took * down));
    const eased = (now: number, wanted: number) => { const next = now + (wanted - now) * (1 - Math.exp(-took / FOLLOWS)); return Math.abs(wanted - next) < 0.001 ? wanted : next; };
    // Down before a scene begins, and up once none is left.
    is.far = eased(is.far, is.told > 0 ? 1 : within(to, ...DIVE));
    if (is.far >= IN[1] || is.told > 0) {
      const [end, now] = [ends(), scene()];
      const begins = now ? BEGINS[now[0]] : 0;
      const behind = is.told < begins ? begins - is.told : is.told > end ? is.told - end : 0;
      is.told = behind ? towards(is.told, is.told < begins ? begins : end, Math.max(behind / CATCHES_UP, 6)) : towards(is.told, end, 1);
    }
    // Nothing is changed without a yes. Whoever goes back is asked again.
    if (is.told >= BEGINS.publish) choice ??= 'left';
    if (is.told < BEGINS.agents + ASKS) choice = null;
    if (is.told > BEGINS.friends + 0.1) net = null;
    // Whoever goes back to before they came finds nobody there yet.
    if (is.told < BEGINS.friends) { for (const who of ['guest', 'mate']) may.set(who, 'write'); again.clear(); asked.clear(); opened = null; }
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
    step(took);
    draw();
    const moving = live(Math.min(took, 0.3));
    flows(took);
    mine.was = mine.there ? { x: mine.x, y: mine.y } : null;
    const lives = (moving || again.size > 0 || (pool !== null && covered() > 0)) && clock - touched < RESTS_AFTER;
    frame = JSON.stringify(is) === before && !going && !lives ? 0 : requestAnimationFrame(follow);
  };
  /** When anybody last did anything, and whether it is long ago: water that nobody looks at need not cost a phone its battery. */
  let stirred = performance.now();
  const alone = () => performance.now() - stirred > RESTS_AFTER * 1000;
  const go = () => { touched = clock; stirred = performance.now(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(follow); } };
  const scrolled = () => {
    to = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
    if (to < FILL[0]) spent = false;
    go();
  };

  // As it is where they left it, and not on its way in by itself.
  measure();
  seed = { x: wide * 0.6, y: high * 0.7 };
  to = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
  spent = to >= FILL[0];
  is.far = within(to, ...DIVE);
  is.told = is.far === 1 ? ends() : 0;
  is.sent = written();
  draw();
  addEventListener('scroll', scrolled, { passive: true });
  new ResizeObserver(() => { measure(); scrolled(); draw(); }).observe(stage);
  went = {
    into: () => new Promise((resolve) => { going = true; if (covered() === 1) resolve(); else { arrived.push(resolve); go(); } }),
    out: () => { pond.hidden = true; paper.style.transition = 'opacity 180ms'; paper.style.background = 'var(--ground)'; is.gone = 1; draw(); },
    back: () => { going = false; spent = to >= FILL[0]; is.gone = 0; pond.hidden = false; paper.style.transition = paper.style.background = ''; go(); },
  };

  night.addEventListener('change', ({ matches }) => { [COLOURS, ground] = [coloursOf(matches), groundOf(matches)]; draw(); go(); });

  answer.addEventListener('click', () => { choice = 'taken'; go(); });
  one('[data-leave]', stage).addEventListener('click', () => { choice = 'left'; go(); });
  // Without a net they go on writing, and once it is there again all of it goes out at once.
  for (const button of all('[data-net-to]', stage)) button.addEventListener('click', () => {
    net = button.dataset.netTo as 'on' | 'off';
    if (net === 'off') is.told = Math.min(is.told, BEGINS.write + CUT); else pool?.tap(middle(button.getBoundingClientRect()), 0.6);
    go();
  });
  lend.addEventListener('pointerdown', () => { opened = true; });
  share.addEventListener('click', () => { opened = !('open' in lend.dataset); go(); });
  one<HTMLFormElement>('.lend-ask', lend).addEventListener('submit', (event) => {
    event.preventDefault();
    const name = ask.value.trim();
    if (!name) return;
    ask.value = typed = '';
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
    const button = one(`[data-may-of="${who}"]`, lend);
    one('span', button).textContent = one(`[data-menu="${who === 'link' ? 'link' : 'who'}"] [data-set="${what}"] span`, lend).textContent;
    if (what === 'write' && may.has(who) && barred(who)) again.set(who, clock);
    may.set(who, what);
    mark(lend, 'unlinked', may.get('link') === 'ask');
    stage.dataset.barred = ['guest', 'mate'].filter(barred).join(' ');
  };
  lend.addEventListener('click', ({ target }) => {
    const [button, item] = [(target as Element).closest<HTMLElement>('[data-may-of]'), (target as Element).closest<HTMLElement>('[data-set]')];
    if (item && asks) { allow(asks.dataset.mayOf!, item.dataset.set!); asks.focus({ preventScroll: true }); }
    menu(button === asks ? null : button);
    go();
  });
  lend.addEventListener('keydown', (event) => { if (event.key === 'Escape') { asks?.focus({ preventScroll: true }); menu(null); } });
  addEventListener('pointerdown', ({ target }) => { if (asks && !lend.contains(target as Node)) menu(null); });
  one('[data-copy]', lend).addEventListener('click', ({ currentTarget }) => {
    const button = currentTarget as HTMLElement;
    void navigator.clipboard?.writeText(location.origin).then(() => { mark(button, 'done', true); setTimeout(() => mark(button, 'done', false), 1800); }, () => undefined);
  });
  const among = (name: string, does: (value: string) => void) => { const buttons = all(`[data-${name}]`, stage).filter(({ tagName }) => tagName === 'BUTTON'); for (const button of buttons) button.addEventListener('click', () => { for (const each of buttons) each.setAttribute('aria-pressed', String(each === button)); does(button.dataset[name]!); go(); }); };
  among('look', (value) => { stage.dataset.look = value; });
  publish.addEventListener('click', () => { seed = middle(publish.getBoundingClientRect()); const [, from] = SCENES.find(([name]) => name === 'site')!; scrollTo({ top: story.offsetTop + (from + 0.12) * high, behavior: 'instant' }); });
  all('[data-kinds] .line', stage).forEach((line, at) => line.addEventListener('click', () => { kind = at ? 'post' : 'note'; go(); }));

  // Whoever moves or presses anywhere moves the water there.
  const moves = (x: number, y: number, mouse: boolean) => { if (!mine.there) mine.was = { x, y }; Object.assign(mine, { x, y, there: true, mouse }); go(); };
  stage.addEventListener('pointermove', (event) => { if (event.pointerType === 'touch') return; mine.busy = lend.contains(event.target as Node); moves(event.clientX, event.clientY, true); });
  stage.addEventListener('pointerleave', () => { if (mine.mouse) mine.there = false; });
  // A finger that scrolls is no pointer any more, but still a finger.
  for (const name of ['touchstart', 'touchmove'] as const) stage.addEventListener(name, ({ touches: [touch] }) => { if (touch) { if (name === 'touchstart') mine.there = false; moves(touch.clientX, touch.clientY, false); poured?.moves(touch.clientX, touch.clientY); } }, { passive: true });
  for (const name of ['touchend', 'touchcancel'] as const) stage.addEventListener(name, () => { mine.there = false; }, { passive: true });
  stage.addEventListener('click', (event) => {
    const { clientX: x, clientY: y } = event;
    if (!x && !y) return;
    if (covered() < 1 || atEnd()) { poured?.taps(x, y); return; }
    if ((event.target as Element).closest('button, a, .line, [data-yours], .lend')) return;
    pool?.drop({ x, y }, COLOURS.you!, 1.15, 0.9);
    called = { x, y, until: clock + 1.1 };
    go();
  });

  let poured: ReturnType<typeof pour> = null;
  later(() => {
    poured = pour(canvas, water, { place, most: FINEST, goesOn: true, calm: true, rests: () => document.hidden || (!going && (covered() === 1 || alone())) });
    if (poured) requestAnimationFrame(() => { stage.dataset.pours = ''; });
    // Over the words as well as over the water.
    stage.addEventListener('pointermove', (event) => { if (event.pointerType !== 'touch') poured?.moves(event.clientX, event.clientY); });
    stage.addEventListener('input', () => go());
    // By itself, or the page would stand still for both at once.
    later(() => {
      pool = pondOf(pond, FINEST);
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

function write(): void {
  const places = all('[data-writes]');
  const [title, about] = places as [HTMLElement, HTMLElement];
  const first = new Map(places.map((place) => [place, [...place.childNodes]]));
  const printed = (place: HTMLElement) => all('.line', place).map(({ textContent }) => textContent!.trim()).join('\n') || place.textContent!;
  const as = new Map(places.map((place) => [place, printed(place)]));
  const said = (place: HTMLElement) => place.innerText.replaceAll('\u00a0', ' ').replace(/\n+$/u, '').trim();
  const free = (place: HTMLElement) => { if (!('free' in place.dataset)) { place.textContent = as.get(place)!; place.dataset.free = ''; } };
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
  // The line under the text is on the site as soon as it is written, and in the text they go on with.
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
  // Whoever just begins to type means the headline, or that line once it is there.
  window.addEventListener('keydown', (event) => {
    if (document.activeElement !== document.body || event.ctrlKey || event.metaKey || event.altKey || event.key === ' ' || [...event.key].length !== 1) return;
    if ('on' in yours.dataset && ['friends', 'publish'].includes(one('.stage').dataset.step!)) yours.focus({ preventScroll: true });
    else if (still || scrollY <= innerHeight * 0.1) toEnd(title);
  });
  if (!still) addEventListener('scroll', () => { if (scrollY > innerHeight * 0.3) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-writes]')?.blur(); }, { passive: true });
  addEventListener('resize', fit);
  drawCaret(places);
  // Letters that came later are not as wide as those that stood in for them.
  document.fonts.addEventListener('loadingdone', fit);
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
if (!still) for (const story of all('[data-story]')) tell(story);
write();
// Back from the app by the browser's own button: as it was.
addEventListener('pageshow', (event) => { if ((event as PageTransitionEvent).persisted) { delete page.dataset.going; went?.back(); } });
