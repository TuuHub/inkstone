// What moves on the first page, and the way in. The page is whole without it.
// It is one screen, and scrolling turns what is on it: at each place a scene
// begins, plays by itself, and stays as it ends. Only two things follow the hand:
// the way down into the water, and the ink that rises in the stone at the end.

import { FILLS, pour, wants, WELL } from '../../src/client/ui/water.ts';

const page = document.documentElement;
const still = !page.classList.contains('pinned');
const all = <E extends HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<E>(what)];
const one = <E extends HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<E>(what)!;
const rest = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** How far `now` is between the two, from 0 to 1. */
const within = (now: number, from: number, to: number) => Math.min(1, Math.max(0, (now - from) / (to - from)));
const mark = (element: HTMLElement, name: string, on: boolean) => { if (on !== name in element.dataset) { if (on) element.dataset[name] = ''; else delete element.dataset[name]; } };

const INK = 0.34;
const water = wants(INK);
/** How dark the water is at the beginning: the more somebody writes, the darker. */
let ink = INK;
/** The words come first, and the picture of the stone is there already. */
const later = (does: () => void) => { if ('requestIdleCallback' in window) requestIdleCallback(does, { timeout: 1200 }); else setTimeout(does, 250); };

// --- The scenes ------------------------------------------------------------------------------

/** Where each begins, in heights of the window, and how many seconds it plays. As high as all of it is, landing.css says. */
const SCENES = [['write', 0.8, 2.6], ['friends', 1.4, 1.7], ['agents', 2, 3.4], ['publish', 2.65, 1.1], ['site', 3.1, 0.1], ['kinds', 3.65, 0.8], ['last', 4.35, 0.7]] as const;
type Name = typeof SCENES[number][0];
const BEGINS = Object.fromEntries(SCENES.map(([name], at) => [name, SCENES.slice(0, at).reduce((sum, [, , plays]) => sum + plays, 0)])) as Record<Name, number>;
/** Down to the water, and the paper that it turns into. */
const DIVE = [0, 0.8] as const;
const PAPER = [0.62, 0.96] as const;
/** Ink rises between the two. At the second the page ends. */
const FILL = [4.75, 5.47] as const;
/** In seconds from where the scene begins. */
const WRITES = { you: ['write', 0.1, 2.5], bea: ['friends', 0.2, 1.4], dot: ['friends', 0.7, 1.5] } as const;
const [STRUCK, SUMS, SEALED, TAKEN] = [[0.3, 0.6], [0.8, 2.1], 2.3, 3.1] as const;
const [PRESSED, SET] = [0.7, 0.55] as const;
/** What was passed over is made up for in this time. */
const CATCHES_UP = 0.35;
/** What a wheel does in jumps is followed in this time. */
const FOLLOWS = 0.07;
/** As many points as the water is drawn with: a phone has a finer screen than anybody can see on smoke. */
const FINEST = matchMedia('(pointer: coarse)').matches ? 1_600_000 : 2_600_000;

/** What `enter` says to the scenes. */
let went: { into: () => Promise<void>; out: () => void; back: () => void } | null = null;

function tell(story: HTMLElement): void {
  const stage = one('.stage', story);
  const [paper, canvas, mends, correction, publish, thesis] = [one('.paper', stage), one<HTMLCanvasElement>('.water', stage), one('.mends', stage), one('.correction', stage), one('.publish', stage), one('.thesis', stage)];
  const [stones, fill] = [all('[data-stone]', stage), one('.fill', stage)];

  // Who writes what, and when each of it begins and ends.
  const pieces = all('.types', stage).map((element) => ({ element, letters: [...one('[data-there]', element).textContent!], who: element.dataset.who as keyof typeof WRITES, from: 0, to: 0, shown: -1 }));
  for (const [who, [scene, from, to]] of Object.entries(WRITES)) {
    const theirs = pieces.filter((piece) => piece.who === who);
    const total = theirs.reduce((sum, { letters }) => sum + letters.length, 0);
    let before = 0;
    const at = () => BEGINS[scene] + from + (to - from) * before / total;
    for (const piece of theirs) { piece.from = at(); before += piece.letters.length; piece.to = at(); }
  }
  /** What stands right after the mistake: once it is begun, so is that. */
  const afterwards = pieces.find(({ element }) => element.previousElementSibling === mends)!;

  // The pen is as long on its way as each stroke is long, and lifts in between.
  const strokes = all('[data-stroke]', correction).map((element) => ({ element, long: Number(element.dataset.stroke), from: 0, to: 0 }));
  const drawn = strokes.reduce((sum, { long }) => sum + long + 26, 0);
  let line = 0;
  for (const stroke of strokes) {
    const at = () => BEGINS.agents + SUMS[0] + (SUMS[1] - SUMS[0]) * line / drawn;
    stroke.from = at(); line += stroke.long; stroke.to = at(); line += 26;
  }

  let [wide, high] = [0, 0];
  let lies = stones.map(() => ({ x: 0, y: 0, reach: 1 }));
  const measure = () => {
    [wide, high] = [stage.clientWidth, stage.clientHeight];
    lies = stones.map((stone) => ({ x: stone.offsetLeft, y: stone.offsetTop, reach: stone.offsetWidth / 2 * FILLS }));
  };

  /** Where they have scrolled to. */
  let to = 0;
  /** What is seen now. `far`: into the water. `told`: seconds of the scenes. `full`, `sunk`, `gone`: the ink, into it, and out of it onto the paper of the app. */
  const is = { far: 0, told: 0, full: 0, sunk: 0, gone: 0 };
  let [going, spent, frame, last] = [false, false, 0, 0];
  let arrived: (() => void)[] = [];

  const scene = () => SCENES.findLast(([, from]) => to >= from);
  const ends = () => { const now = scene(); return now ? BEGINS[now[0]] + now[2] : 0; };
  /** The paper hides which of the two stones is under it. */
  const atEnd = () => is.told > BEGINS.last;
  const covered = () => (atEnd() ? 1 - within(is.told, BEGINS.last + 0.05, BEGINS.last + 0.7) : within(is.far, ...PAPER));

  /** From where the stone lies to where its water is all there is. */
  const place = () => {
    const from = lies[atEnd() ? 1 : 0]!;
    const near = Math.max(atEnd() ? 0 : 1 - (1 - is.far) ** 1.7, is.sunk ** 2 * (3 - 2 * is.sunk));
    const comes = atEnd() ? 0.92 + 0.08 * (1 - (1 - within(is.told, BEGINS.last, BEGINS.last + 0.7)) ** 3) : 1;
    const reach = Math.hypot(wide, high) / 2 / WELL.wide * 1.04;
    const end = { x: wide / 2 - WELL.x * reach, y: high / 2 + WELL.y * reach };
    return { x: from.x + (end.x - from.x) * near, y: from.y + (end.y - from.y) * near, reach: from.reach * comes * (reach / from.reach) ** near };
  };

  const draw = () => {
    const now = scene();
    stage.dataset.step = is.far < PAPER[1] || !now ? (is.far > 0.03 ? 'dive' : 'hello') : now[0];
    paper.style.opacity = String(Math.max(covered(), is.gone));
    for (const piece of pieces) {
      const { element, letters, from } = piece;
      const count = Math.round(within(is.told, from, piece.to) * letters.length);
      if (count !== piece.shown) {
        piece.shown = count;
        one('[data-there]', element).textContent = letters.slice(0, count).join('');
        one('[data-to-come]', element).textContent = letters.slice(count).join('');
      }
    }
    // One caret for each: where they are, or where they were last.
    for (const [who, [where]] of Object.entries(WRITES)) {
      const theirs = pieces.filter((piece) => piece.who === who);
      const here = theirs.findLast(({ from }) => is.told > from) ?? theirs[0]!;
      for (const piece of theirs) { mark(piece.element, 'now', now?.[0] === where && piece === here); mark(piece.element, 'goes', piece.shown > 0 && piece.shown < piece.letters.length); }
    }
    mark(mends, 'written', is.told >= afterwards.from);
    mends.style.setProperty('--struck', String(within(is.told, BEGINS.agents + STRUCK[0], BEGINS.agents + STRUCK[1])));
    mark(mends, 'found', is.told >= BEGINS.agents + STRUCK[1]);
    mark(mends, 'taken', is.told >= BEGINS.agents + TAKEN + 0.1);
    for (const { element, long, from, to: until } of strokes) element.style.strokeDashoffset = String(long * (1 - within(is.told, from, until)));
    mark(correction, 'sealed', is.told >= BEGINS.agents + SEALED);
    const answer = one('.answer', correction);
    mark(answer, 'down', is.told >= BEGINS.agents + TAKEN && is.told < BEGINS.agents + TAKEN + 0.1);
    mark(answer, 'done', is.told >= BEGINS.agents + TAKEN + 0.1);
    mark(publish, 'down', is.told >= BEGINS.publish + PRESSED && is.told < BEGINS.publish + PRESSED + 0.1);
    mark(publish, 'done', is.told >= BEGINS.publish + PRESSED + 0.1);
    mark(thesis, 'set', is.told >= BEGINS.kinds + SET);
    water.full = is.full;
    water.ink = atEnd() ? 0 : going ? 1 : ink;
    stones[1]!.style.setProperty('--full', String(is.full));
    fill.style.setProperty('--sunk', String(is.sunk));
  };

  /** One step of all of them, each at its own pace and in its own turn. */
  const step = (took: number) => {
    const towards = (now: number, wanted: number, up: number, down = up) => (wanted > now ? Math.min(wanted, now + took * up) : Math.max(wanted, now - took * down));
    const eased = (now: number, wanted: number) => { const next = now + (wanted - now) * (1 - Math.exp(-took / FOLLOWS)); return Math.abs(wanted - next) < 0.001 ? wanted : next; };
    // Down before a scene begins, and up once none is left.
    is.far = eased(is.far, is.told > 0 ? 1 : within(to, ...DIVE));
    if (is.far >= PAPER[1] || is.told > 0) {
      const [end, now] = [ends(), scene()];
      const begins = now ? BEGINS[now[0]] : 0;
      const behind = is.told < begins ? begins - is.told : is.told > end ? is.told - end : 0;
      is.told = behind ? towards(is.told, is.told < begins ? begins : end, Math.max(behind / CATCHES_UP, 6)) : towards(is.told, end, 1);
    }
    const wanted = going ? 1 : spent || is.told < BEGINS.last + 0.6 ? 0 : within(to, ...FILL);
    is.full = going ? towards(is.full, 1, 2.4) : towards(is.full, eased(is.full, wanted), 1.5, 3);
    is.sunk = towards(is.sunk, going && is.full > 0.6 ? 1 : 0, 1.7, 3);
    if (going && is.sunk === 1) { const waiting = arrived; arrived = []; for (const arrive of waiting) arrive(); }
    // Full, and by the hand that is there now: in.
    if (!going && !spent && is.full > 0.995 && wanted > 0.995) void enter();
  };
  const follow = (time: number) => {
    // A frame can have begun before it was asked for.
    const took = Math.max(1, Math.min(200, time - last)) / 1000;
    last = time;
    const before = JSON.stringify(is);
    step(took);
    draw();
    frame = JSON.stringify(is) === before && !going ? 0 : requestAnimationFrame(follow);
  };
  const go = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(follow); } };
  const scrolled = () => {
    to = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
    if (to < FILL[0]) spent = false;
    go();
  };

  // As it is where they left it, and not on its way in by itself.
  measure();
  to = Math.max(0, -story.getBoundingClientRect().top / Math.max(1, high));
  spent = to >= FILL[0];
  is.far = within(to, ...DIVE);
  is.told = is.far === 1 ? ends() : 0;
  draw();
  addEventListener('scroll', scrolled, { passive: true });
  new ResizeObserver(() => { measure(); scrolled(); draw(); }).observe(stage);
  went = {
    into: () => new Promise((resolve) => { going = true; if (covered() === 1) resolve(); else { arrived.push(resolve); go(); } }),
    out: () => { paper.style.transition = 'opacity 180ms'; paper.style.background = 'var(--ground)'; is.gone = 1; draw(); },
    back: () => { going = false; spent = to >= FILL[0]; is.gone = 0; paper.style.transition = paper.style.background = ''; go(); },
  };

  later(() => {
    if (pour(canvas, water, { place, most: FINEST, goesOn: true, rests: () => document.hidden || (covered() === 1 && !going) })) requestAnimationFrame(() => { stage.dataset.pours = ''; });
  });
  // The hand is over the words as well as over the water.
  stage.addEventListener('pointermove', (event) => { if (event.target !== canvas) canvas.dispatchEvent(new PointerEvent('pointermove', event)); });
}

// --- The headline, to be written over ----------------------------------------------------------------

const MOST = { title: 60, about: 160 };
/** What they wrote, to go on with. */
const wrote: { title?: string; text?: string } = {};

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
    const lang = page.lang === 'zh' ? '，' : ' ';
    if (large && large !== as.get(title)) wrote.title = large.split('\n').map((line) => line.trim()).filter(Boolean).join(lang); else delete wrote.title;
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
  // Whoever just begins to type means the headline.
  window.addEventListener('keydown', (event) => {
    if (document.activeElement !== document.body || event.ctrlKey || event.metaKey || event.altKey || event.key === ' ' || [...event.key].length !== 1 || !still && scrollY > innerHeight * 0.1) return;
    toEnd(title);
  });
  if (!still) addEventListener('scroll', () => { if (scrollY > innerHeight * 0.3) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-writes]')?.blur(); }, { passive: true });
  addEventListener('resize', fit);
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
    if (/^\/(?:en|zh)?\/?$/u.test(location.pathname)) location.assign('/'); else location.reload();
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
