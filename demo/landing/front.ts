// Gives the first page to whoever has no copy of the demo yet: one answer with
// all of it inside, and the few files that it asks for afterwards.

import { readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

import type { Pages } from '#core/server/app.ts';
import { AS_IT_IS } from '#core/server/reader.ts';
import tokens from '../../packages/ui/src/tokens.css' with { type: 'text' };
import dayLarge from '../../src/client/ui/stone/day-2048.avif' with { type: 'file' };
import daySmall from '../../src/client/ui/stone/day-1280.avif' with { type: 'file' };
import nightLarge from '../../src/client/ui/stone/night-2048.avif' with { type: 'file' };
import nightSmall from '../../src/client/ui/stone/night-1280.avif' with { type: 'file' };
import { drawDesk } from './desk.tsx';
import { drawLanding } from './page.tsx';
import { WORDS, type Tongue } from './words.ts';

/** Once it is built, all of the server is one file beside this folder. */
const BUILT = !import.meta.dir.endsWith('landing');
const HERE = BUILT ? join(import.meta.dir, 'landing') : import.meta.dir;
const TONGUES = Object.keys(WORDS) as Tongue[];
const YEAR = 'public, max-age=31536000, immutable';
const hash = (what: string | Uint8Array) => new Bun.CryptoHasher('sha256').update(what).digest('base64');
const small = (css: string) => css.replaceAll(/\/\*[\s\S]*?\*\//gu, '').replaceAll(/\s+/gu, ' ').replaceAll(/(?<=[:;{},]) | (?=[{}])/gu, '');
/** Of the measures and colours only those that are used here, or that one of those is made of. */
function used(all: string, by: string): string {
  const said = /(--[\w-]+):([^;{}]*);/gu;
  const names = (css: string) => [...css.matchAll(/var\((--[\w-]+)/gu)].map(([, name]) => name!);
  const wants = new Set(names(by));
  for (const name of wants) for (const [, made, of] of all.matchAll(said)) if (made === name) for (const each of names(of!)) wants.add(each);
  return all.replaceAll(said, (whole, name: string) => (wants.has(name) ? whole : ''));
}

/** Without the rules and letters that are for the other languages alone, nor those for Latin letters in the app: this page brings its own letters, and breaks its lines by hand. */
const forTongue = (css: string, tongue: Tongue) => css.replaceAll(/([^{}]+)\{[^{}]*\}/gu, (rule, whose: string) => (tongue !== 'ja' && rule.includes("@font-face{font-family:'Japanese") || tongue !== 'zh' && rule.includes("@font-face{font-family:'Chinese") || whose.includes(':is(:lang(en),') || whose.split(/,(?![^(]*\))/u).every((one) => { const lang = /(?::lang\(|\[lang\|=')(\w+)/u.exec(one)?.[1]; return lang && lang !== tongue; }) ? '' : rule));

/** Before the first paint: whether what is said on it may stay while somebody scrolls. */
const FIRST = "if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&CSS.supports('position','sticky')&&'findLast' in Array.prototype)document.documentElement.classList.add('pinned')";

export interface Front {
  /** `head`: what search engines and chats are told. */
  page: (tongue: Tongue, head: string) => Promise<Response>;
  /** Null for what is no file of this page. */
  file: (path: string) => Response | null;
}

/** What moves on it. It is built with the demo, and for whoever works on it when it is asked for. */
async function script(): Promise<string> {
  if (BUILT) return readFileSync(join(HERE, 'client.js'), 'utf8');
  const { outputs } = await Bun.build({ entrypoints: [join(HERE, 'client.ts')], target: 'browser', minify: true });
  return outputs[0]!.text();
}

export async function openFront(pages: Pages): Promise<Front> {
  const files = new Map<string, { path: string; hash: string } | { text: string; hash: string }>();
  for (const name of (readdirSync(HERE, { recursive: true }) as string[]).filter((one) => /\.(?:webp|woff2)$/u.test(one))) files.set(name, { path: join(HERE, name), hash: hash(readFileSync(join(HERE, name))) });
  for (const [name, path] of Object.entries({ 'day-2048.avif': dayLarge, 'day-1280.avif': daySmall, 'night-2048.avif': nightLarge, 'night-1280.avif': nightSmall })) { const at = join(import.meta.dir, isAbsolute(path) ? relative(import.meta.dir, path) : path); files.set(name, { path: at, hash: hash(readFileSync(at)) }); }
  const asset = (name: string) => `/welcome/${name}?${files.get(name)?.hash.replaceAll(/\W/gu, '').slice(0, 10) ?? ''}`;

  const ranges = (letters: string) => [...letters].map((letter) => `U+${letter.codePointAt(0)!.toString(16)}`).join();
  const read = (name: string) => readFileSync(join(HERE, name), 'utf8').trim();
  const face = (family: string, from: string, range: string, weight = '400') => `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;unicode-range:${range};src:url(${from}) format('woff2')}`;
  /** What is seen first comes in the page. What is written further down is there by the time somebody comes to it. */
  const faces = (tongue: Tongue) => {
    const inside = (name: string) => `data:font/woff2;base64,${readFileSync(join(HERE, name)).toString('base64')}`;
    // Marks of quotation are as wide as a letter in Chinese and Japanese.
    const [latin, han] = [tongue !== 'en' ? 'U+0-1FFF,U+2010-201B,U+201E-206F' : 'U+0-1FFF,U+2010-206F', 'U+201C-201D,U+2E80-9FFF,U+FF00-FFEF'];
    return [
      face('plain latin', inside('latin-plain.woff2'), latin, '400 600'),
      face('large latin', (tongue === 'en' ? inside : asset)('latin-large.woff2'), latin),
      ...(tongue === 'en' ? [] : [face('large han', inside(`large-${tongue}.woff2`), ranges(read(`letters-large-${tongue}.txt`))), face('text han', asset(`text-${tongue}.woff2`), han)]),
      face('text latin', asset('latin-text.woff2'), latin),
    ].join('');
  };
  // The rest of the large letters, for whoever writes over the headline.
  const rest = (tongue: 'zh' | 'ja') => {
    const there = new Set(read(`letters-large-${tongue}.txt`));
    const css = (JSON.parse(read(`write/${tongue}/letters.json`)) as string[]).map((letters, at) => face('large han', asset(`write/${tongue}/${at}.woff2`), ranges([...letters].filter((letter) => !there.has(letter)).join('')))).join('');
    files.set(`write-${tongue}.css`, { text: css, hash: hash(css) });
  };
  rest('zh');
  rest('ja');
  const [own, ofDesk] = ['landing.css', 'desk.css'].map((name) => small(readFileSync(join(HERE, name), 'utf8'))) as [string, string];
  const styles = (tongue: Tongue) => {
    const [all, by] = [forTongue(small(tokens), tongue), forTongue(own, tongue)];
    return used(all, by + ofDesk) + by + faces(tongue);
  };
  const keep = (name: string, text: string) => files.set(name, { text, hash: hash(text) });
  keep('client.js', await script());
  // The window of the app is seen only once it moves, so it comes beside what moves it, and the page is not kept waiting for it.
  for (const tongue of TONGUES) keep(`desk-${tongue}.js`, `const DESK=${JSON.stringify({ html: drawDesk({ tongue, words: WORDS[tongue], asset }), css: forTongue(ofDesk, tongue) })}`);
  /** The files that the app begins with, which its first one names, so that they are there before somebody goes in. */
  const app = (async () => {
    const read = async (path: string) => (await pages.file(path, new Request(`http://localhost${path}`), {})).text();
    const first = [...(await pages.index()).matchAll(/<(?:script|link rel="stylesheet")[^>]*(?:src|href)="(\/assets\/[^"]+)"/gu)].map(([, path]) => path!);
    const named = (await Promise.all(first.filter((path) => path.endsWith('.js')).map(read))).flatMap((code) => [...code.matchAll(/assets\/[\w.-]+\.(?:js|css)/gu)].map(([path]) => `/${path}`));
    return [...new Set([...first, ...named])];
  })();
  const drawn = new Map<Tongue, string>();
  const policy = `default-src 'none'; script-src 'self' 'sha256-${hash(FIRST)}'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

  return {
    async page(tongue, head) {
      const body = drawn.get(tongue) ?? drawLanding({ tongue, words: WORDS[tongue], asset, docs: (id) => (tongue === 'zh' ? `/docs/zh/${id}` : `/docs/${id}`), privacy: `/privacy/${tongue}` });
      drawn.set(tongue, body);
      const html = `<!doctype html><html lang="${tongue}" data-write="${asset(`write-${tongue === 'ja' ? 'ja' : 'zh'}.css`)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#f7f6f4" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#121211" media="(prefers-color-scheme: dark)"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png">${head}<script ${AS_IT_IS}>${FIRST}</script><style>${styles(tongue)}</style></head><body>${body}<script type="application/json" data-app>${JSON.stringify(await app)}</script><script ${AS_IT_IS} src="${asset(`desk-${tongue}.js`)}" defer fetchpriority="low"></script><script ${AS_IT_IS} src="${asset('client.js')}" type="module" fetchpriority="low"></script></body></html>`;
      return new Response(Bun.gzipSync(html), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Encoding': 'gzip', 'Cache-Control': 'no-cache', Vary: 'Accept-Language, Cookie', 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
    },
    file(path) {
      const file = files.get(path.replace(/^\/welcome\//u, ''));
      if (!file) return null;
      const [body, type] = 'text' in file ? [file.text, `text/${path.endsWith('.css') ? 'css' : 'javascript'}; charset=utf-8`] : [Bun.file(file.path), path.endsWith('.woff2') ? 'font/woff2' : path.endsWith('.avif') ? 'image/avif' : 'image/webp'];
      return new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': YEAR, 'X-Content-Type-Options': 'nosniff' } });
    },
  };
}
