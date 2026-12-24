// What moves on the first page, and the way in. The page is whole without it.
// Nothing here moves by itself or moves the page: how far somebody has scrolled
// says how far the story is, and back again.

import { FILLS, pour, wants, WELL, type Wanted } from '../../src/client/ui/water.ts';

const page = document.documentElement;
const still = !page.classList.contains('pinned');
const all = <E extends HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<E>(what)];
const one = <E extends HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<E>(what)!;
const rest = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** How far `now` is between the two, from 0 to 1. */
const within = (now: number, from: number, to: number) => Math.min(1, Math.max(0, (now - from) / (to - from)));
const mark = (element: HTMLElement, name: string, on: boolean) => { if (on !== name in element.dataset) { if (on) element.dataset[name] = ''; else delete element.dataset[name]; } };

const INK = 0.34;
const water: Wanted[] = [];
/** The words come first, and the picture of the stone is there already. */
const later = (does: () => void) => { if ('requestIdleCallback' in window) requestIdleCallback(does, { timeout: 1200 }); else setTimeout(does, 250); };

// --- The story ------------------------------------------------------------------------------

/** Where each step begins, in heights of the window. */
const STEPS = [[0, 'hello'], [0.1, 'dive'], [1.02, 'write'], [2.1, 'friends'], [3.1, 'agents'], [4.05, 'publish'], [4.72, 'site']] as const;
/** Down to the water, and the paper that it turns into. */
const DIVE = [0, 1.05] as const;
const PAPER = [0.62, 1] as const;
const WRITES = { you: [1.1, 1.95], bea: [2.2, 2.75], dot: [2.5, 2.9] } as const;
const [STRUCK, TAKEN, PRESSED, HILL] = [[3.2, 3.38], 3.75, 4.4, [4.55, 5.25]] as const;
/** As many points as the water is drawn with: a phone has a finer screen than anybody can see on smoke. */
const FINEST = matchMedia('(pointer: coarse)').matches ? 1_600_000 : 2_600_000;
/** What a wheel does in jumps is followed in this time. */
const FOLLOWS_MS = 70;

function tell(story: HTMLElement): void {
  const stage = one('.stage', story);
  const [paper, stone, canvas, hill] = [one('.paper', stage), one('.stone', stage), one<HTMLCanvasElement>('.water', stage), one('.hill', stage)];
  const picture = one('img', hill);
  const [mends, advice, press] = [one('.mends', stage), one('.advice', stage), one('.press', stage)];

  // Who writes what, and when each of it begins and ends.
  const pieces = all('.types', stage).map((element) => ({ element, letters: [...one('[data-there]', element).textContent!], who: element.dataset.who as keyof typeof WRITES, from: 0, to: 0, shown: -1 }));
  for (const [who, [from, to]] of Object.entries(WRITES)) {
    const theirs = pieces.filter((piece) => piece.who === who);
    const total = theirs.reduce((sum, { letters }) => sum + letters.length, 0);
    let before = 0;
    for (const piece of theirs) { piece.from = from + (to - from) * before / total; before += piece.letters.length; piece.to = from + (to - from) * before / total; }
  }

  /** What stands right after the mistake: once it is begun, so is that. */
  const afterwards = pieces.find(({ element }) => element.previousElementSibling === mends)!;

  let [wide, high, start] = [0, 0, { x: 0, y: 0, reach: 1 }];
  const measure = () => {
    [wide, high] = [stage.clientWidth, stage.clientHeight];
    start = { x: stone.offsetLeft, y: stone.offsetTop, reach: stone.offsetWidth / 2 * FILLS };
  };
  let [now, wanted, frame, last] = [0, 0, 0, 0];

  /** From where the stone lies to where its water is all there is. */
  const place = () => {
    const far = within(now, ...DIVE);
    const way = 1 - (1 - far) ** 1.7;
    const reach = Math.hypot(wide, high) / 2 / WELL.wide * 1.04;
    const end = { x: wide / 2 - WELL.x * reach, y: high / 2 + WELL.y * reach };
    return { x: start.x + (end.x - start.x) * way, y: start.y + (end.y - start.y) * way, reach: start.reach * (reach / start.reach) ** way };
  };

  const draw = () => {
    stage.dataset.step = STEPS.findLast(([from]) => now >= from)?.[1] ?? 'hello';
    paper.style.opacity = String(within(now, ...PAPER));
    for (const piece of pieces) {
      const { element, letters, from, to } = piece;
      const count = Math.round(within(now, from, to) * letters.length);
      if (count !== piece.shown) {
        piece.shown = count;
        one('[data-there]', element).textContent = letters.slice(0, count).join('');
        one('[data-to-come]', element).textContent = letters.slice(count).join('');
      }
    }
    // One caret for each: where they are, or where they were last.
    for (const who of Object.keys(WRITES)) {
      const theirs = pieces.filter((piece) => piece.who === who);
      const here = theirs.findLast(({ from }) => now > from) ?? theirs[0]!;
      const awake = who === 'you' ? now < 2.1 : now >= 2.1 && now < 3.1;
      for (const piece of theirs) { mark(piece.element, 'now', awake && piece === here); mark(piece.element, 'goes', piece.shown > 0 && piece.shown < piece.letters.length); }
    }
    mark(mends, 'written', now >= afterwards.from);
    mends.style.setProperty('--struck', String(within(now, ...STRUCK)));
    mark(mends, 'found', now >= STRUCK[1]);
    mark(mends, 'taken', now >= TAKEN);
    mark(advice, 'shown', now >= STRUCK[1]);
    mark(advice, 'taken', now >= TAKEN);
    mark(press, 'down', now >= PRESSED && now < PRESSED + 0.05);
    mark(press, 'done', now >= PRESSED + 0.05);
    const seen = within(now, ...HILL);
    hill.style.opacity = String(seen);
    picture.style.transform = `scale(${1.07 - 0.07 * (1 - (1 - seen) ** 2)})`;
  };
  const follow = (time: number) => {
    const took = Math.min(64, time - last);
    last = time;
    now += (wanted - now) * (1 - Math.exp(-took / FOLLOWS_MS));
    if (Math.abs(wanted - now) < 0.0004) now = wanted;
    draw();
    frame = now === wanted ? 0 : requestAnimationFrame(follow);
  };
  const scrolled = () => {
    wanted = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
    if (!frame && wanted !== now) { last = performance.now(); frame = requestAnimationFrame(follow); }
  };
  measure();
  scrolled();
  now = wanted;
  draw();
  addEventListener('scroll', scrolled, { passive: true });
  new ResizeObserver(() => { measure(); scrolled(); draw(); }).observe(stage);

  later(() => {
    const ink = wants(INK);
    if (pour(canvas, ink, { place, most: FINEST, goesOn: true, rests: () => document.hidden || now > PAPER[1] })) { water.push(ink); requestAnimationFrame(() => { stage.dataset.pours = ''; }); }
  });
  // The hand is over the words as well as over the water.
  stage.addEventListener('pointermove', (event) => { if (event.target !== canvas) canvas.dispatchEvent(new PointerEvent('pointermove', event)); });
}
if (!still) for (const story of all('[data-story]')) tell(story);

// --- The stone at the end, with all the ink in it --------------------------------------------------

for (const stone of all('.yours [data-stone]')) {
  const canvas = one<HTMLCanvasElement>('canvas', stone);
  let seen = false;
  let begun = false;
  new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    if (!seen || begun) return;
    begun = true;
    const ink = wants(1);
    if (pour(canvas, ink, { rests: () => !seen || document.hidden, goesOn: true })) { water.push(ink); requestAnimationFrame(() => { stone.dataset.pours = ''; }); }
  }, { rootMargin: '160px' }).observe(stone);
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
const LEAST_MS = 650;
async function enter(): Promise<void> {
  if (page.dataset.going !== undefined) return;
  page.dataset.going = '';
  const troubles = all('[data-trouble]');
  for (const trouble of troubles) trouble.textContent = '';
  for (const wanted of water) { wanted.ink = 1; wanted.fell = wanted.clock(); }
  const { lang } = page;
  try {
    localStorage.setItem('tongue', lang);
    // Of somebody whose copy is gone by now.
    localStorage.removeItem('library');
  } catch { /* a browser that keeps nothing asks the app again */ }
  try {
    const [answer] = await Promise.all([fetch('/api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang }) }), rest(still ? 0 : LEAST_MS)]);
    if (!answer.ok) throw Object.assign(new Error('demo'), { full: answer.status === FULL });
    // Whoever followed a link goes where it leads.
    if (/^\/(?:en|zh)?\/?$/u.test(location.pathname)) location.assign('/'); else location.reload();
  } catch (error) {
    delete page.dataset.going;
    for (const wanted of water) wanted.ink = INK;
    for (const trouble of troubles) trouble.textContent = trouble.dataset[(error as { full?: boolean }).full ? 'full' : 'failed']!;
  }
}
for (const button of all('[data-go]')) button.addEventListener('click', () => void enter());
// Back from the app by the browser's own button: as it was.
addEventListener('pageshow', (event) => { if ((event as PageTransitionEvent).persisted) delete page.dataset.going; });
