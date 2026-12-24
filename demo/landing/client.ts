// What moves on the first page, and the way in. The page is whole without it.

import { pour, wants, type Wanted } from '../../src/client/ui/water.ts';

const page = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const all = <E extends HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<E>(what)];
const rest = (ms: number) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Calls once, when that much of it is in sight. */
function onSight(element: Element, does: () => void, much = 0.45): void {
  const eye = new IntersectionObserver((seen) => { if (seen.some(({ isIntersecting }) => isIntersecting)) { eye.disconnect(); does(); } }, { threshold: much });
  eye.observe(element);
}

// --- The stone -----------------------------------------------------------------------

const INK = { day: 0.34, night: 1 };
const water: Wanted[] = [];
for (const stone of all('[data-stone]')) {
  const canvas = stone.querySelector('canvas')!;
  const wanted = wants(INK[stone.dataset.stone as keyof typeof INK]);
  let seen = false;
  let begun = false;
  new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    if (!seen || begun) return;
    begun = true;
    // The words come first, and the picture of it is there already.
    const begin = () => { if (pour(canvas, wanted, () => !seen || document.hidden)) { water.push(wanted); requestAnimationFrame(() => { stone.dataset.pours = ''; }); } };
    if ('requestIdleCallback' in window) requestIdleCallback(begin, { timeout: 1500 }); else setTimeout(begin, 300);
  }, { rootMargin: '120px' }).observe(stone);
}

// --- Friends who write ------------------------------------------------------------------

async function write(types: HTMLElement): Promise<void> {
  const [there, toCome] = [types.querySelector<HTMLElement>('[data-there]')!, types.querySelector<HTMLElement>('[data-to-come]')!];
  const letters = [...toCome.textContent!];
  types.dataset.now = '';
  await rest(700);
  for (let at = 1; at <= letters.length; at += 1) {
    there.textContent = letters.slice(0, at).join('');
    toCome.textContent = letters.slice(at).join('');
    const letter = letters[at - 1]!;
    await rest((letter > '\u2e80' ? 120 : 48) * (0.6 + Math.random() * 0.9) + (/[，。,.]/u.test(letter) ? 240 : 0));
  }
  await rest(500);
  types.dataset.done = '';
}
for (const window_ of all('[data-plays]')) {
  if (still) for (const types of all('[data-types]', window_)) types.dataset.done = 'at-once';
  else onSight(window_, () => void (async () => { await rest(900); for (const types of all('[data-types]', window_)) await write(types); })(), 0.15);
}

for (const scene of all('[data-shows]')) onSight(scene, () => { scene.dataset.seen = ''; });

// --- What an agent suggests ----------------------------------------------------------------

for (const scene of all('[data-suggests]')) {
  const says = scene.querySelector<HTMLElement>('[role=status]')!;
  for (const button of all<HTMLButtonElement>('[data-takes]', scene)) button.addEventListener('click', () => {
    const taken = button.dataset.takes as 'yes' | 'no';
    scene.dataset.taken = taken;
    says.textContent = says.dataset[taken]!;
  });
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
    for (const wanted of water) wanted.ink = INK.day;
    for (const trouble of troubles) trouble.textContent = trouble.dataset[(error as { full?: boolean }).full ? 'full' : 'failed']!;
  }
}
for (const button of all('[data-go]')) button.addEventListener('click', () => void enter());
// Back from the app by the browser's own button: as it was.
addEventListener('pageshow', (event) => { if ((event as PageTransitionEvent).persisted) delete page.dataset.going; });
