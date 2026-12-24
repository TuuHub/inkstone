// A page by Claude may name scripts and letters that lie elsewhere. They are
// fetched once, when it comes in, and kept with it: readers ask nobody else for
// anything, and the page still works when that place is gone.

import type { Note } from './notes.ts';

/** Where libraries lie. Nothing else is fetched but Google's fonts, or let into the frame. */
export const HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com', 'esm.sh', 'cdn.plot.ly', 'd3js.org', 'code.jquery.com'];
const isLibrary = (address: string) => HOSTS.includes(URL.parse(address)?.hostname ?? '');
const TIMEOUT = 15_000;
const LARGEST = 8 * 1024 * 1024;

const unescape = (text: string) => text.replaceAll('&amp;', '&');
const attribute = (tag: string, name: string) => { const [, a, b, c] = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'iu')) ?? []; return unescape(a ?? b ?? c ?? '').trim().replace(/^\/\//u, 'https://'); };
/** Asks for what lies at an address. */
export type Ask = (address: string, how: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;
async function take(ask: Ask, address: string, headers: Record<string, string> = {}): Promise<Response> {
  const response = await ask(address, { headers, signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  return response;
}

/** For an address that holds what it leads to. */
export function base64(bytes: Uint8Array): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

// --- Letters -----------------------------------------------------------------------------------

// Google cuts a font down to the letters it is told, up to this many of them.
const MOST_LETTERS = 500;
const LATIN = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).join('');
const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const HEAVIEST = 400 * 1024;

/** A sheet of Google Fonts with its files inside it, and only the letters `source` could show. */
async function letters(ask: Ask, address: string, source: string): Promise<string> {
  const others = [...new Set(source.match(/[^\p{ASCII}\p{Cc}\p{Zs}]/gu) ?? [])].sort();
  const wanted = new URL(address);
  wanted.searchParams.set('text', LATIN + (others.length > MOST_LETTERS ? '' : others.join('')));
  const faces = new Map<string, { css: string; weights: number[] }>();
  for (const [css] of (await (await take(ask, wanted.href, { 'User-Agent': BROWSER })).text()).matchAll(/@font-face\s*\{[^}]*\}/gu)) {
    const url = css.match(/url\(\s*["']?(https:\/\/fonts\.gstatic\.com\/[^"')\s]+)/u)?.[1];
    if (!url) continue;
    // Every weight of a font that has them all comes from one file.
    const weights = (css.match(/font-weight:\s*([\d\s]+);/u)?.[1] ?? '400').trim().split(/\s+/u).map(Number);
    const known = faces.get(url);
    if (known) known.weights.push(...weights); else faces.set(url, { css, weights });
  }
  let weight = 0;
  const parts = await Promise.all([...faces].map(async ([url, { css, weights }]) => {
    const bytes = new Uint8Array(await (await take(ask, url)).arrayBuffer());
    weight += bytes.length;
    return css.replace(url, `data:font/woff2;base64,${base64(bytes)}`).replace(/font-weight:[^;]+;/u, `font-weight:${[...new Set([Math.min(...weights), Math.max(...weights)])].join(' ')};`);
  }));
  if (weight > HEAVIEST) throw new Error('is too heavy');
  return parts.join('');
}

// --- All of it ---------------------------------------------------------------------------------

/** `keep` takes a script in and gives its address here. `notes`: what the piece will do without. */
export async function bring(html: string, keep: (script: Uint8Array) => Promise<string>, ask: Ask): Promise<{ html: string; notes: Note[] }> {
  const notes: Note[] = [];
  const places = new Map<string, Promise<string>>();
  const once = (tag: string, work: () => Promise<string>) => { if (!places.has(tag)) places.set(tag, work()); };
  const without = (what: string, lines = '') => { notes.push({ say: '{what} is unavailable, left out', with: { what } }); return lines; };
  // The lines stay where they are, so that an error names the right one.
  const lines = (tag: string) => tag.replace(/[^\n]/gu, '');

  for (const [tag] of html.matchAll(/<script\b[^>]*\bsrc\s*=[^>]*>/giu)) {
    const address = attribute(tag, 'src');
    if (!/^https?:/u.test(address)) continue;
    once(tag, async () => {
      if (!isLibrary(address)) { without(URL.parse(address)?.hostname ?? address); return tag; }
      // A module asks for others by their address, from where it lies.
      if (/\btype\s*=\s*["']?module/iu.test(tag)) return tag;
      try {
        const bytes = new Uint8Array(await (await take(ask, address)).arrayBuffer());
        if (bytes.length > LARGEST) return tag;
        return tag.replace(/\s(?:integrity|crossorigin)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)|\scrossorigin(?=[\s>])/giu, '').replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/iu, `src="${await keep(bytes)}"`);
      } catch {
        // The frame may still get it from there.
        return tag;
      }
    });
  }
  const sheet = (address: string) => letters(ask, address, html).catch(() => without(new URL(address).searchParams.getAll('family').map((name) => name.split(':')[0]).join(', ') || 'Google Fonts'));
  for (const [tag] of html.matchAll(/<link\b[^>]*>/giu)) {
    const address = attribute(tag, 'href');
    const host = URL.parse(address)?.hostname;
    if (!/^https?:/u.test(address)) continue;
    if (/\brel\s*=\s*["']?(?:preconnect|dns-prefetch|preload|icon)/iu.test(tag)) once(tag, async () => lines(tag));
    else if (host === 'fonts.googleapis.com') once(tag, async () => `<style>${await sheet(address)}</style>${lines(tag)}`);
    else if (!isLibrary(address)) once(tag, async () => without(host ?? address, lines(tag)));
  }
  for (const [rule, address] of html.matchAll(/@import\s+(?:url\(\s*)?["']?(https:\/\/fonts\.googleapis\.com\/[^"')\s]+)["']?\s*\)?[^;]*;/giu)) once(rule, () => sheet(unescape(address!)));

  const found = new Map(await Promise.all([...places].map(async ([tag, place]) => [tag, await place] as const)));
  for (const [tag, instead] of found) html = html.replaceAll(tag, () => instead);
  if (/\bfetch\s*\(\s*["'`]https?:|\bnew\s+(?:WebSocket|EventSource)\b|\bXMLHttpRequest\b|\bwindow\.claude\b/u.test(html)) notes.push({ say: 'Widgets cannot load data, put it in the code' });
  return { html, notes: [...new Map(notes.map((note) => [JSON.stringify(note), note])).values()] };
}
