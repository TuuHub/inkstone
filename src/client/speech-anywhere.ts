// `/speech.js`, for a page with a text that is read out: a player that stays in
// sight, and the paragraph that is heard. It takes one line in the page, and
// the browser's own player stands there without it.

import { beginningOf } from '#core/shared/speech-begins.ts';

const SAYS = { zh: ['进度', '速度', '暂停', '播放'], ja: ['再生位置', '速度', '一時停止', '再生'], en: ['Position', 'Speed', 'Pause', 'Play'] } as const;
const saysIn = (lang: string) => SAYS[/^zh/iu.test(lang) ? 'zh' : /^ja/iu.test(lang) ? 'ja' : 'en'];
const SPEEDS = [1, 1.25, 1.5, 2, 0.75];
const LOOK = `
:host{display:flex;align-items:center;gap:14px;box-sizing:border-box;padding:10px 12px 10px 10px;border-radius:14px;color:inherit;background:color-mix(in srgb,currentColor 6%,var(--ink-paper,Canvas));font:14px/20px var(--ink-font,system-ui,sans-serif);font-variant-numeric:tabular-nums}
button{display:grid;place-items:center;flex:none;height:44px;margin:0;border:0;color:inherit;background:none;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.go{width:44px;border-radius:50%;background:currentColor}.go svg{fill:var(--ink-paper,Canvas)}.fast{min-width:44px;border-radius:10px}
:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.mid{display:grid;flex:1;gap:3px;min-width:0}.top{display:flex;justify-content:space-between;gap:12px;white-space:nowrap}.time{opacity:.65}
input{appearance:none;width:100%;height:14px;margin:0;color:inherit;background:none;cursor:pointer}
input::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(currentColor 0 0) 0/var(--done) 100% no-repeat color-mix(in srgb,currentColor 16%,transparent)}
input::-moz-range-track{height:4px;border-radius:2px;background:linear-gradient(currentColor 0 0) 0/var(--done) 100% no-repeat color-mix(in srgb,currentColor 16%,transparent)}
input::-webkit-slider-thumb{appearance:none;width:14px;height:14px;margin-top:-5px;border-radius:50%;background:transparent}
input::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:transparent}
input:is(:hover,:focus-visible)::-webkit-slider-thumb{background:currentColor}input:is(:hover,:focus-visible)::-moz-range-thumb{background:currentColor}
`;
const PAGE = `.ink-speech[data-upgraded]{position:sticky;top:12px;z-index:2}
[data-being-read]{border-radius:6px;background:color-mix(in srgb,currentColor 7%,transparent);box-shadow:0 0 0 6px color-mix(in srgb,currentColor 7%,transparent)}
@media (prefers-reduced-motion:no-preference){[data-being-read]{transition:background-color .2s,box-shadow .2s}}`;

const icon = (path: string) => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
const PLAY = icon('M5 3.2v9.6c0 .6.65.95 1.15.62l7-4.8a.75.75 0 0 0 0-1.24l-7-4.8A.75.75 0 0 0 5 3.2Z');
const PAUSE = icon('M5 3h1c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1H5c-.55 0-1-.45-1-1V4c0-.55.45-1 1-1ZM10 3h1c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1h-1c-.55 0-1-.45-1-1V4c0-.55.45-1 1-1Z');
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Where each stretch stands on the page, by the letters it begins with. The theme may have put anything around them. */
function placesOf(figure: HTMLElement, begins: string[]): (Element | null)[] {
  const all = [...(figure.closest('article,main') ?? document.body).querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,summary,figcaption,td,th,pre,div')]
    .filter((element) => !figure.contains(element) && !element.contains(figure));
  const words = all.map((element) => beginningOf(element.textContent ?? ''));
  let from = 0;
  return begins.map((one) => {
    // A note mark or an emoji in between is no reason to be lost.
    const same = (text: string) => text.length > 0 && (text.startsWith(one) || one.startsWith(text) && text.length > 3 || text.slice(0, 6) === one.slice(0, 6) && one.length > 6);
    let at = words.findIndex((text, index) => index >= from && same(text));
    if (at < 0) return null;
    from = at + 1;
    // The one closest to the words, and not a box around several.
    while (all[at + 1] && all[at]!.contains(all[at + 1]!) && same(words[at + 1]!)) at += 1;
    return all[at]!;
  });
}

function upgrade(figure: HTMLElement): void {
  const sound = figure.querySelector('audio');
  const parts = (() => { try { return JSON.parse(figure.dataset.speech ?? '') as [number, number, string][]; } catch { return null; } })();
  if (!sound || !parts?.length) return;
  figure.dataset.upgraded = '';
  const [position, speed, pause, start] = saysIn(figure.closest('[lang]')?.getAttribute('lang') ?? '');
  const label = figure.querySelector('figcaption')?.textContent ?? '';
  const whole = parts.at(-1)![1];
  const box = document.createElement('div');
  const inside = box.attachShadow({ mode: 'open' });
  inside.innerHTML = `<style>${LOOK}</style><button type="button" class="go"></button><div class="mid"><div class="top"><span class="label"></span><span class="time"></span></div><input type="range" min="0" step="0.1"></div><button type="button" class="fast">1×</button>`;
  const find = <E extends Element>(what: string) => inside.querySelector<E>(what)!;
  const [go, time, bar, fast] = [find<HTMLButtonElement>('.go'), find('.time'), find<HTMLInputElement>('input'), find<HTMLButtonElement>('.fast')];
  find('.label').textContent = label;
  bar.max = String(whole);
  bar.setAttribute('aria-label', position);
  fast.setAttribute('aria-label', speed);
  let places: (Element | null)[] | null = null;
  let lit: Element | null = null;
  const show = () => {
    const now = sound.currentTime;
    const plays = !sound.paused && !sound.ended;
    if (go.dataset.plays !== String(plays)) {
      go.dataset.plays = String(plays);
      go.innerHTML = plays ? PAUSE : PLAY;
      go.setAttribute('aria-label', plays ? pause : start);
    }
    time.textContent = now > 0 ? `${clock(now)} / ${clock(whole)}` : clock(whole);
    bar.value = String(now);
    bar.style.setProperty('--done', `${Math.min(100, now / whole * 100)}%`);
    bar.setAttribute('aria-valuetext', clock(now));
    const at = plays || (now > 0 && !sound.ended) ? parts.findLastIndex(([from]) => from <= now + 0.05) : -1;
    const next = at < 0 ? null : (places ??= placesOf(figure, parts.map(([, , begins]) => begins)))[at] ?? null;
    if (next === lit) return;
    lit?.removeAttribute('data-being-read');
    next?.setAttribute('data-being-read', '');
    lit = next;
  };
  go.addEventListener('click', () => {
    // One at a time on a page.
    if (sound.paused) for (const other of document.querySelectorAll('audio')) if (other !== sound) other.pause();
    if (sound.paused) void sound.play().catch(show); else sound.pause();
  });
  fast.addEventListener('click', () => { sound.playbackRate = SPEEDS[(SPEEDS.indexOf(sound.playbackRate) + 1) % SPEEDS.length]!; fast.textContent = `${sound.playbackRate}×`; });
  bar.addEventListener('input', () => { sound.currentTime = Number(bar.value); show(); });
  for (const event of ['play', 'pause', 'ended', 'timeupdate', 'seeked']) sound.addEventListener(event, show);
  sound.controls = false;
  sound.style.display = 'none';
  for (const child of figure.querySelectorAll('figcaption')) (child as HTMLElement).hidden = true;
  figure.append(box);
  show();
}

function look(): void { for (const figure of document.querySelectorAll<HTMLElement>('.ink-speech:not([data-upgraded])')) upgrade(figure); }
const begin = () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(PAGE);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  look();
  // The page shows another post without being loaded again.
  let timer = 0;
  new MutationObserver(() => { clearTimeout(timer); timer = window.setTimeout(look, 60); }).observe(document.body, { childList: true, subtree: true });
};
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', begin, { once: true });
else begin();
