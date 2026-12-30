// What every widget has under it in its frame: the script that speaks with the
// page around it, and the colours, letters and names a piece by Claude counts
// on. The other half of the talk is host.ts:
//
//   frame   { is: 'here', board? }                read, and can be shown
//           { is: 'drawn', board? }               loaded, letters and all
//           { is: 'whole' }                       a board that was drawn before, asked what changed: only the page that draws can say
//           { is: 'drawing', drawing }            a board that is only measured: what it drew, to be kept
//           { is: 'size', height, fills?, active? }
//           { is: 'error', message, line? }
//           { is: 'large' } { is: 'close' }       a board that asks for the whole window, and to leave it
//   page    { theme: 'light' | 'dark', opens? }
//           { height }                            only when measuring; answered with a size
//
// The address says the rest: `#theme=dark`, `#measure`.

/**
 * Before anything of the piece itself, and all on one line, so that a line the
 * browser complains about is the line it was written on. `aware`: whether the
 * piece knows how to be dark. One that does not is left on white paper.
 */
const PRELUDE = String.raw`((aware, from) => {
  document.currentScript.remove();
  const root = document.documentElement;
  const later = setTimeout.bind(window);
  const wait = (ms) => new Promise((done) => later(done, ms));
  const tell = (is, more) => { if (parent !== window) parent.postMessage({ type: 'inkstone-widget', is, ...more }, '*'); };
  const asked = new URLSearchParams(location.hash.slice(1));

  /* What goes wrong is said to whoever wrote it. */
  addEventListener('error', (event) => { if (event.message && !/^ResizeObserver/.test(event.message)) tell('error', { message: event.message, line: event.filename && event.filename.split('#')[0] !== place ? undefined : event.lineno - from }); });
  const place = location.href.split('#')[0];
  const lineOf = (error) => { const text = String(error?.stack ?? ''); const at = text.indexOf(place + ':'); const line = at < 0 ? 0 : parseInt(text.slice(at + place.length + 1), 10) - from; return line > 0 ? line : undefined; };
  window.__failed = (error) => tell('error', { message: String(error?.message ?? error), line: lineOf(error) });
  addEventListener('unhandledrejection', (event) => window.__failed(event.reason));

  /* A frame of its own has no storage, and a script that only wanted to remember a setting would stop there. */
  const store = () => {
    const items = new Map();
    return { getItem: (key) => items.get(String(key)) ?? null, setItem: (key, value) => { items.set(String(key), String(value)); }, removeItem: (key) => { items.delete(String(key)); }, clear: () => items.clear(), key: (index) => [...items.keys()][index] ?? null, get length() { return items.size; } };
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    try { void window[name].length; } catch { Object.defineProperty(window, name, { configurable: true, value: store() }); }
  }
  const items = store();
  window.storage ??= {
    get: async (key) => { const value = items.getItem(key); if (value === null) throw new Error('Nothing is kept as ' + key); return { key, value }; },
    set: async (key, value) => { items.setItem(key, value); return { key, value }; },
    delete: async (key) => { items.removeItem(key); return { key, deleted: true }; },
    list: async (start = '') => ({ keys: Array.from({ length: items.length }, (_, index) => items.key(index)).filter((key) => key.startsWith(start)) }),
  };
  window.sendPrompt ??= () => {};
  window.openLink ??= (address) => { open(address, '_blank', 'noopener'); };

  /* Light or dark: what the page around says, or else the device. */
  const real = matchMedia.bind(window);
  const device = real('(prefers-color-scheme: dark)');
  const SCHEME = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi;
  const queries = new Set();
  const written = new WeakMap();
  let given = asked.get('theme');
  const theme = () => (aware && (given ? given === 'dark' : device.matches) ? 'dark' : 'light');
  const plain = (query) => query.replace(SCHEME, (_, scheme) => (scheme.toLowerCase() === theme() ? '(min-width: 0px)' : '(max-width: 0px)'));
  const rules = (list) => {
    for (const rule of list) {
      if (rule.media) {
        const text = written.get(rule) ?? rule.media.mediaText;
        if (/prefers-color-scheme/i.test(text)) { written.set(rule, text); rule.media.mediaText = plain(text); }
      }
      if (rule.cssRules) rules(rule.cssRules);
    }
  };
  const settle = () => {
    root.dataset.theme = theme();
    root.classList.toggle('dark', theme() === 'dark');
    root.style.colorScheme = theme();
    if (!aware) root.style.background = given === 'light' ? '' : '#fff';
    for (const sheet of document.styleSheets) { try { rules(sheet.cssRules); } catch { /* somebody else's */ } }
    for (const query of queries) query.look();
  };
  window.matchMedia = (query) => {
    if (!/prefers-color-scheme/i.test(query)) return real(query);
    const list = new EventTarget();
    const now = () => real(plain(query)).matches;
    let matches = now();
    list.look = () => { if (now() === matches) return; matches = !matches; const event = Object.assign(new Event('change'), { matches, media: query }); list.dispatchEvent(event); list.onchange?.(event); };
    Object.defineProperties(list, { matches: { get: () => matches }, media: { value: query } });
    list.addListener = (hear) => list.addEventListener('change', hear);
    list.removeListener = (hear) => list.removeEventListener('change', hear);
    queries.add(list);
    return list;
  };
  settle();
  device.addEventListener('change', settle);

  /* When somebody last did something in it. */
  let touched = 0;
  for (const name of ['pointerdown', 'keydown', 'input']) addEventListener(name, (event) => { if (event.isTrusted) touched = performance.now(); }, true);

  /* A link leads out of the frame, not into it. */
  addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (link && /^https?:/.test(link.href) && !link.getAttribute('href').startsWith('#')) link.target = '_blank';
  }, true);

  /* The page gives the frame its height, so there is nothing to scroll in it. */
  const measuring = asked.has('measure');
  const style = document.createElement('style');
  style.textContent = 'html::-webkit-scrollbar{display:none}@supports not selector(html::-webkit-scrollbar){html{scrollbar-width:none}}';
  document.head.append(style);
  const height = () => (root.scrollHeight > innerHeight ? root.scrollHeight : Math.ceil(root.getBoundingClientRect().height));
  const fills = () => [document.body, ...document.body.querySelectorAll('*')].some((element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0 && Math.abs(box.bottom - innerHeight) < 1.5; });
  if (measuring) {
    /* Nobody sees this one, and a browser stops drawing what nobody sees. */
    window.requestAnimationFrame = (draw) => later(() => draw(performance.now()), 16);
    window.cancelAnimationFrame = clearTimeout.bind(window);
  }
  const loaded = new Promise((done) => addEventListener('load', done, { once: true })).then(() => { void root.offsetHeight; return document.fonts?.ready; }).then(() => wait(60));
  addEventListener('message', async ({ source, data }) => {
    if (source !== parent || data?.type !== 'inkstone-widget') return;
    if (data.theme === 'light' || data.theme === 'dark') {
      const before = theme();
      given = data.theme;
      settle();
      /* What is painted on a canvas has its colours from when it began. Nobody has touched it, so it begins again. */
      if (theme() !== before && document.querySelector('canvas') && !touched) { location.hash = 'theme=' + given; location.reload(); }
    }
    if (measuring && typeof data.height === 'number') {
      await loaded;
      await window.__draws;
      for (let tries = 0; tries < 200 && innerHeight !== data.height; tries += 1) await wait(4);
      await wait(24);
      tell('size', { height: height(), fills: fills() });
    }
  });
  const board = () => (document.querySelector('body > .inkboard') ? { board: true } : {});
  addEventListener('DOMContentLoaded', () => { settle(); tell('here', board()); }, { once: true });
  if (measuring) return;
  /* A board is drawn later than the page is loaded, and says so itself. */
  loaded.then(() => { if (!window.__draws) tell('drawn', board()); });
  addEventListener('load', () => {
    const sizes = new ResizeObserver(() => tell('size', { height: height(), active: touched > 0 && performance.now() - touched < 5000 }));
    const watch = () => { for (const child of document.body.children) sizes.observe(child); };
    sizes.observe(root);
    sizes.observe(document.body);
    watch();
    new MutationObserver(watch).observe(document.body, { childList: true });
  }, { once: true });
})`;

const SCRIPT = PRELUDE.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\n\s*/gu, ' ');
/** `from`: how many lines of the page stand before the first of what was written. */
export const prelude = (aware: boolean, from: number): string => `<script data-inkstone="${Number(aware)}:${from}">${SCRIPT}(${aware}, ${from})</script>`;
/**
 * A page that was made some time ago, with the script of today in it, so that it
 * speaks with the page around it the way that page does by now.
 */
export const renew = (page: string): string =>
  // The comment is what Inkstone kept in its place at first.
  page.replace(/<script data-inkstone="([01]):(\d+)">[^\n]*?<\/script>|<!--inkstone:([01]):(\d+)-->/u, (_, aware = '', from = '', was = '', of = '') => prelude((aware || was) === '1', Number(from || of)));

// --- Names a piece may lean on ------------------------------------------------------------

// Pieces that Claude draws in the middle of a chat are written against names
// the chat gives them. Here they are again.
const RAMPS: Record<string, [string, string, string, string, string, string, string]> = {
  purple: ['#EEEDFE', '#CECBF6', '#AFA9EC', '#7F77DD', '#534AB7', '#3C3489', '#26215C'],
  teal: ['#E1F5EE', '#9FE1CB', '#5DCAA5', '#1D9E75', '#0F6E56', '#085041', '#04342C'],
  coral: ['#FAECE7', '#F5C4B3', '#F0997B', '#D85A30', '#993C1D', '#712B13', '#4A1B0C'],
  pink: ['#FBEAF0', '#F4C0D1', '#ED93B1', '#D4537E', '#993556', '#72243E', '#4B1528'],
  gray: ['#F1EFE8', '#D3D1C7', '#B4B2A9', '#888780', '#5F5E5A', '#444441', '#2C2C2A'],
  blue: ['#E6F1FB', '#B5D4F4', '#85B7EB', '#378ADD', '#185FA5', '#0C447C', '#042C53'],
  green: ['#EAF3DE', '#C0DD97', '#97C459', '#639922', '#3B6D11', '#27500A', '#173404'],
  amber: ['#FAEEDA', '#FAC775', '#EF9F27', '#BA7517', '#854F0B', '#633806', '#412402'],
  red: ['#FCEBEB', '#F7C1C1', '#F09595', '#E24B4A', '#A32D2D', '#791F1F', '#501313'],
};
const either = (light: string, dark: string) => `light-dark(${light},${dark})`;
const MEANS: Record<string, string> = { info: 'blue', success: 'green', warning: 'amber', danger: 'red' };
const NAMES = [
  ...[['primary', '#1f1e1d', '#f2f1ed'], ['secondary', '#5f5e5a', '#b4b2a9'], ['tertiary', '#888780', '#888780']].map(([name, light, dark]) => `--color-text-${name}:${either(light!, dark!)}`),
  ...[['primary', '#fff', '#262624'], ['secondary', '#f5f4ef', '#30302e'], ['tertiary', '#eeece6', '#1f1e1d']].map(([name, light, dark]) => `--color-background-${name}:${either(light!, dark!)}`),
  ...[['primary', '66', '66'], ['secondary', '4d', '4d'], ['tertiary', '26', '26']].map(([name, light, dark]) => `--color-border-${name}:${either(`#1f1e1d${light}`, `#dedcd1${dark}`)}`),
  ...Object.entries(MEANS).flatMap(([name, ramp]) => { const c = RAMPS[ramp]!; return [`--color-text-${name}:${either(c[4], c[2])}`, `--color-background-${name}:${either(c[0], c[5])}`, `--color-border-${name}:${either(c[2], c[4])}`]; }),
  "--font-sans:ui-sans-serif,system-ui,-apple-system,'PingFang SC','Noto Sans CJK SC','Microsoft YaHei',sans-serif", "--font-serif:Georgia,'Songti SC','Noto Serif CJK SC',serif", '--font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
  '--border-radius-sm:4px', '--border-radius-md:8px', '--border-radius-lg:12px', '--border-radius-xl:16px',
  '--p:var(--color-text-primary)', '--s:var(--color-text-secondary)', '--t:var(--color-text-tertiary)', '--bg2:var(--color-background-secondary)', '--b:var(--color-border-tertiary)',
].join(';');
/** Names only, which leave a page that has its own look as it is. */
export const GIVEN = `:where(:root){${NAMES}}`;

const DRAWN = Object.entries(RAMPS).map(([name, c]) => [
  `.c-${name}>:is(rect,circle,ellipse),:is(rect,circle,ellipse).c-${name}{fill:${either(c[0], c[5])};stroke:${either(c[4], c[2])};stroke-width:.5px}`,
  `.c-${name}>:is(.t,.th){fill:${either(c[5], c[1])}}.c-${name}>.ts{fill:${either(c[4], c[2])}}`,
].join('')).join('');
/** For a piece that is no page of its own: how the chat it was made for shows it. */
export const CHAT = `${GIVEN}
*{box-sizing:border-box}
body{margin:0;color:var(--color-text-primary);font:400 16px/1.7 var(--font-sans)}
h1{font-size:22px;font-weight:500}h2{font-size:18px;font-weight:500}h3{font-size:16px;font-weight:500}
svg{max-width:100%}
:where(button){padding:6px 14px;border:.5px solid var(--color-border-secondary);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer}
:where(button):hover{background:var(--color-background-secondary)}
:where(select,textarea,input:not([type=range],[type=checkbox],[type=radio],[type=color])){height:36px;padding:0 10px;border:.5px solid var(--color-border-secondary);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:14px}
:where(input){accent-color:var(--color-text-primary)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.t,.ts,.th{font-family:var(--font-sans);fill:var(--color-text-primary)}.t{font-size:14px}.th{font-size:14px;font-weight:500}.ts{font-size:12px;fill:var(--color-text-secondary)}
.box{fill:var(--color-background-secondary);stroke:var(--color-border-tertiary)}.node{cursor:pointer}.node:hover{opacity:.85}
.arr{fill:none;stroke:var(--color-text-secondary);stroke-width:1.5}.leader{fill:none;stroke:var(--color-text-tertiary);stroke-width:.5;stroke-dasharray:4 4}
${DRAWN}`;

/** The colours that shadcn/ui goes by, in both lights. */
const LIGHT = 'background:0 0% 100%;foreground:30 3% 12%;card:0 0% 100%;card-foreground:30 3% 12%;popover:0 0% 100%;popover-foreground:30 3% 12%;primary:30 3% 12%;primary-foreground:0 0% 98%;secondary:45 10% 94%;secondary-foreground:30 3% 12%;muted:45 10% 95%;muted-foreground:40 2% 42%;accent:45 10% 94%;accent-foreground:30 3% 12%;destructive:0 66% 45%;destructive-foreground:0 0% 98%;border:45 6% 88%;input:45 6% 88%;ring:30 3% 40%';
const DARK = 'background:30 3% 12%;foreground:45 10% 94%;card:30 3% 14%;card-foreground:45 10% 94%;popover:30 3% 14%;popover-foreground:45 10% 94%;primary:45 10% 94%;primary-foreground:30 3% 12%;secondary:40 3% 20%;secondary-foreground:45 10% 94%;muted:40 3% 18%;muted-foreground:45 4% 64%;accent:40 3% 20%;accent-foreground:45 10% 94%;destructive:0 60% 52%;destructive-foreground:0 0% 98%;border:40 3% 24%;input:40 3% 24%;ring:45 4% 64%';
const named = (list: string) => list.split(';').map((one) => `--${one}`).join(';');
export const TOKENS = [...new Set(LIGHT.split(';').map((one) => one.split(':')[0]!))];
export const APP = `${GIVEN}:root{--radius:.5rem;${named(LIGHT)}}[data-theme="dark"]{${named(DARK)}}
body{font-family:var(--font-sans)}
:where(input){accent-color:hsl(var(--primary))}`;
