// What a page says about itself, for a link card: its title, a line about it,
// a picture. Asked for by the owner, so an address may be any; the answer is
// only ever those few words, and nothing inside this network is looked at.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import { SAYS_AT } from '../shared/says.ts';
import type { LinkFace } from '../../../text/src/cards.ts';
import { signed } from './asking.ts';
import { readSays, type Heard } from './says.ts';

const TIMEOUT = 6_000;
const LIMIT = 512 * 1024;
const HOPS = 4;
export const AS = 'Mozilla/5.0 (compatible; Inkstone)';

/** Addresses that are not out in the world. */
export function isInside(address: string): boolean {
  if (isIP(address) === 6) {
    const text = address.toLowerCase();
    const old = text.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/u)?.[1];
    if (old) return isInside(old);
    // `::ffff:7f00:1` is 127.0.0.1 in other letters.
    if (/^::(?:ffff:)?[\da-f]{1,4}:[\da-f]{1,4}$/u.test(text)) return true;
    return text === '::' || text === '::1' || /^f[cdef]/u.test(text) || text.startsWith('64:ff9b:') || text.startsWith('2002:');
  }
  const [a = 0, b = 0, c = 0] = address.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19));
}

/**
 * Where a proxy does the asking for an address, names are its business. At the edge there is
 * no network around this to look into, and nobody to ask for a name.
 */
export function namesAreElsewhere({ protocol, hostname, host }: URL): boolean {
  if (navigator.userAgent === 'Cloudflare-Workers') return true;
  const said = (name: string) => process.env[name.toLowerCase()] || process.env[name] || '';
  if (!said(protocol === 'https:' ? 'HTTPS_PROXY' : 'HTTP_PROXY')) return false;
  return !said('NO_PROXY').toLowerCase().split(',').map((one) => one.trim().replace(/^\*?\./u, '')).some((one) => one && (one === '*' || hostname.endsWith(one) || host.endsWith(one)));
}

/** Whether an address leads out of here. */
export async function leadsOut(address: string, find: typeof lookup = lookup): Promise<boolean> {
  const url = URL.parse(address);
  if (!url || !/^https?:$/u.test(url.protocol) || (url.port && !/^(?:80|443|8080|8443)$/u.test(url.port))) return false;
  const host = url.hostname.replace(/^\[|\]$/gu, '');
  if (isIP(host)) return !isInside(host);
  if (!host.includes('.') || /\.(?:local|localhost|internal|lan|home|arpa)\.?$/iu.test(host)) return false;
  try {
    const found = await find(host, { all: true });
    return found.length > 0 && found.every((entry) => !isInside(entry.address));
  } catch {
    return namesAreElsewhere(url);
  }
}

/** At this address, whatever a name says a moment later. */
export type Found = { address: string; family: number };
export function calling(address: string, { address: ip, family }: Found): [URL, RequestInit] {
  const url = new URL(address);
  const { host, hostname: name } = url;
  url.hostname = family === 6 ? `[${ip}]` : ip;
  // Another name can be at the same address, and is not to get this one's line. No proxy either: it was looked up for a call from here.
  return [url, { headers: { Host: host }, keepalive: false, proxy: false, tls: { serverName: name.replace(/\.$/u, '') } } as RequestInit];
}

/** This long an address may say nothing before the next one is asked as well. */
const PATIENCE = 250;
/** The first that answers. A name may have more than one address, and this network not the way to each. */
function firstOf(ways: ((signal: AbortSignal) => Promise<Response>)[], signal?: AbortSignal | null): Promise<Response> {
  const stops = ways.map(() => new AbortController());
  return new Promise((done, fail) => {
    let [next, left, isOver] = [0, ways.length, false];
    let timer: Timer | undefined;
    const start = () => {
      clearTimeout(timer);
      const at = next;
      if (isOver || at >= ways.length) return;
      next += 1;
      if (next < ways.length) timer = setTimeout(start, PATIENCE);
      ways[at]!(AbortSignal.any([stops[at]!.signal, ...(signal ? [signal] : [])])).then((response) => {
        if (isOver) { void response.body?.cancel().catch(() => undefined); return; }
        isOver = true;
        clearTimeout(timer);
        for (const [index, stop] of stops.entries()) if (index !== at) stop.abort();
        done(response);
      }, (error: unknown) => {
        left -= 1;
        if (isOver) return;
        if (left && !signal?.aborted) { start(); return; }
        isOver = true;
        clearTimeout(timer);
        fail(error);
      });
    };
    start();
  });
}

/**
 * Asks for what is at one address out in the world, or null for one in here. The name is looked up once and the
 * call goes to what was found, so it cannot lead somewhere else between the two. What it is sent on to is not
 * gone after.
 */
export async function askOut(address: string, init: RequestInit): Promise<Response | null> {
  let found: Found[] = [];
  const isOut = await leadsOut(address, (async (name: string, options: { all: true }) => { found = await lookup(name, options); return found; }) as unknown as typeof lookup);
  if (!isOut) return null;
  // Written as a number, or a name that a proxy looks up.
  if (!found.length || namesAreElsewhere(new URL(address))) return fetch(address, { ...init, redirect: 'manual' });
  // What was sent is not sent twice.
  const ways = (init.method ?? 'GET') === 'GET' ? found : found.slice(0, 1);
  return await firstOf(ways.map((one) => (signal) => {
    const [url, call] = calling(address, one);
    return fetch(url, { ...init, ...call, signal, redirect: 'manual', headers: { ...init.headers as Record<string, string>, ...call.headers as Record<string, string> } });
  }), init.signal);
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };
export const plain = (text: string | null | undefined, most: number) => [...(text ?? '')
  .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/giu, (whole, hex?: string, number?: string, name?: string) => {
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return name ? NAMED[name] ?? whole : code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
  }).replace(/\s+/gu, ' ').trim()].slice(0, most).join('');

/** No more of it than its head can be long. */
export async function begin(response: Response, limit = LIMIT): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader && size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  void reader?.cancel().catch(() => undefined);
  return Buffer.concat(parts).subarray(0, limit);
}

export function lettersOf(bytes: Uint8Array, type: string): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const said = type.match(/charset=["']?([\w-]+)/iu)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/iu)?.[1] ?? 'utf-8';
  try { return new TextDecoder(said as 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

export async function readFace(html: string, address: string): Promise<LinkFace> {
  const said: Record<string, string> = {};
  const icons: { href: string; rank: number }[] = [];
  let title = '';
  let titles = 0;
  const page = new HTMLRewriter()
    .on('meta', { element(meta) {
      const name = (meta.getAttribute('property') ?? meta.getAttribute('name') ?? '').toLowerCase();
      const content = meta.getAttribute('content');
      if (name && content && !(name in said)) said[name] = content;
    } })
    .on('link[rel][href]', { element(link) {
      const rel = link.getAttribute('rel')!.toLowerCase();
      if (/\bapple-touch-icon\b/u.test(rel)) icons.push({ href: link.getAttribute('href')!, rank: 1 });
      else if (/\bicon\b/u.test(rel) && !/mask/u.test(rel)) icons.push({ href: link.getAttribute('href')!, rank: 0 });
    } })
    // Not every page writes its head out. Later ones are of the drawings in it.
    .on('title', { element() { titles += 1; }, text(part) { if (titles === 1) title += part.text; } });
  await page.transform(new Response(html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } })).text();
  const whole = (href: string | undefined) => {
    const url = href ? URL.parse(plain(href, 2000), address) : null;
    return url && /^https?:$/u.test(url.protocol) ? url.href : '';
  };
  const site = plain(said['og:site_name'], 100);
  const name = plain(said['og:title'] ?? said['twitter:title'] ?? title, 300);
  return {
    title: name,
    description: plain(said['og:description'] ?? said['twitter:description'] ?? said.description, 500),
    icon: whole(icons.sort((a, b) => a.rank - b.rank)[0]?.href) || new URL('/favicon.ico', address).href,
    site,
    author: /^https?:/u.test(said['article:author'] ?? '') ? '' : plain(said['article:author'] ?? said.author, 100),
    image: whole(said['og:image:secure_url'] ?? said['og:image'] ?? said['twitter:image'] ?? said['twitter:image:src']),
  };
}

/** Asks for what is at an address out in the world, however often it sends one on, and never for anything in here. `own`: what else goes along to this one. */
export async function fetchOut(address: string, signal: AbortSignal, headers: Record<string, string>, own: (address: string) => Record<string, string> = () => ({})): Promise<{ response: Response; at: string } | null> {
  let at = address;
  for (let hop = 0; hop < HOPS; hop += 1) {
    const response = await askOut(at, { signal, headers: { 'User-Agent': AS, ...headers, ...own(at) } });
    if (!response) return null;
    const next = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !next) return { response, at };
    await response.body?.cancel();
    at = new URL(next, at).href;
  }
  return null;
}

/** Pages that come in several languages are asked for in those the site is written in, the usual one first. */
export const wanted = (languages: readonly string[]): string => [...new Set([...languages.flatMap((lang) => (lang === 'zh' ? ['zh-CN', 'zh'] : [lang])), 'en'])]
  .slice(0, 9).map((lang, index) => (index ? `${lang};q=${(1 - index / 10).toFixed(1)}` : lang)).join(',');

/** `keyAt`: the key of a site that is written for here, which its own pages are asked for with. */
export async function faceOf(address: string, languages: readonly string[], keyAt: (address: string) => string | null = () => null): Promise<LinkFace | null> {
  try {
    const found = await fetchOut(address, AbortSignal.timeout(TIMEOUT), { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': wanted(languages) }, (at) => { const key = keyAt(at); return key ? signed(at, key) : {}; });
    if (!found) return null;
    const { response, at } = found;
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !/html/iu.test(type)) return null;
    const face = await readFace(lettersOf(await begin(response), type), at);
    return face.title ? face : null;
  } catch {
    // A page that does not answer has no face.
    return null;
  }
}

// --- A whole site ----------------------------------------------------------------

/** All its posts may be in it, with every word. */
const FEED_LIMIT = 16 * 1024 * 1024;
/** Where one lies that no page names. */
const USUAL_FEEDS = ['/rss.xml', '/feed.xml', '/index.xml', '/atom.xml', '/feed'];
const isFeed = (text: string) => /<(?:rss|feed|rdf:RDF)\b/u.test(text.slice(0, 2000));
const AS_FEED = 'application/rss+xml,application/atom+xml,application/xml,text/xml';
type FeedPage = [feed: string | null, next: string | null];

/** Where a feed goes on. Most end with the latest. Some name the next page, and WordPress has one without saying so. */
export function nextOf(feed: string, at: string): string | null {
  const start = feed.search(/<(?:item|entry)\b/u);
  if (start < 0) return null;
  const link = feed.slice(0, start).match(/<(?:\w+:)?link\b[^>]*\brel=["']next["'][^>]*>/iu)?.[0].match(/\bhref=["']([^"']+)["']/iu)?.[1];
  if (link) return URL.parse(link.replace(/&amp;/gu, '&'), at)?.href ?? null;
  if (!/<generator\b[^<]*wordpress\.(?:org|com)|\/wp-content\//iu.test(feed)) return null;
  const url = new URL(at);
  url.searchParams.set('paged', String(Number(url.searchParams.get('paged') ?? 1) + 1));
  return url.href;
}

async function pageOf({ response, at }: { response: Response; at: string }): Promise<FeedPage> {
  const text = lettersOf(await begin(response, FEED_LIMIT).catch(() => new Uint8Array()), response.headers.get('content-type') ?? '');
  return isFeed(text) ? [text, nextOf(text, at)] : [null, null];
}

export interface SiteFace { address: string; name: string; icon: string; /** What it is built with, where it says so. */ generator: string; /** The posts it gives to readers of feeds, as it wrote them down. */ feed: string | null; /** Where older ones are. */ next: string | null; /** What it says of itself for whoever writes for it. Null when it says nothing. */ heard: Heard | null }

export async function readSite(html: string, address: string): Promise<Pick<SiteFace, 'name' | 'icon' | 'generator'> & { feeds: string[]; /** Where it says something of itself. */ file: string }> {
  const feeds: string[] = [];
  let file = '';
  let generator = '';
  const page = new HTMLRewriter()
    .on('meta[name=generator]', { element(meta) { generator ||= plain(meta.getAttribute('content'), 60); } })
    .on('link[rel=inkstone][href]', { element(link) { file ||= URL.parse(plain(link.getAttribute('href'), 2000), address)?.href ?? ''; } })
    .on('link[rel][href]', { element(link) {
      if (!/\balternate\b/iu.test(link.getAttribute('rel')!) || !/^application\/(?:rss|atom)\+xml/iu.test(link.getAttribute('type') ?? '')) return;
      const at = URL.parse(plain(link.getAttribute('href'), 2000), address);
      // WordPress names one of the comments too.
      if (at && !/comments?\/feed|\/comments\b/iu.test(at.pathname)) feeds.push(at.href);
    } });
  await page.transform(new Response(html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } })).text();
  const { site, title, icon } = await readFace(html, address);
  // "Astro v5.1.2" goes by its name.
  return { name: site || title.split(/\s+[|–—·-]\s+/u)[0]!, icon, generator: generator.replace(/[\s/]+v?\d.*$/u, '').replace(/\s*\(.*$/u, ''), feeds, file: file || new URL(SAYS_AT, address).href };
}

const SAYS_LIMIT = 256 * 1024;

/** The file a site says what it has to say in. Null where there is none: many a site answers with its front page then. */
export async function heardAt(at: string, get: typeof fetchOut = fetchOut): Promise<Heard | null> {
  try {
    const found = await get(at, AbortSignal.timeout(TIMEOUT), { Accept: 'application/json' });
    if (!found?.response.ok) return null;
    const text = lettersOf(await begin(found.response, SAYS_LIMIT), 'charset=utf-8').trim();
    return !text || text.startsWith('<') ? null : readSays(text, found.at);
  } catch {
    return null;
  }
}

/** The same by the address of the site, whose front page may say where the file is. */
export async function heardFrom(site: string, get: typeof fetchOut = fetchOut): Promise<Heard | null> {
  const found = await get(site, AbortSignal.timeout(TIMEOUT), { Accept: 'text/html,application/xhtml+xml' }).catch(() => null);
  if (!found) return null;
  const type = found.response.headers.get('content-type') ?? '';
  const html = found.response.ok && /html/iu.test(type) ? lettersOf(await begin(found.response).catch(() => new Uint8Array()), type) : '';
  return heardAt((await readSite(html, found.at)).file, get);
}

/** Looks a site over that somebody has already, to take it in here. Null where nobody answers. */
export async function siteAt(given: string, languages: readonly string[], get: typeof fetchOut = fetchOut): Promise<SiteFace | null> {
  const signal = AbortSignal.timeout(TIMEOUT * 3);
  const ask = async (at: string, accept: string) => {
    const found = await get(at, signal, { Accept: accept, 'Accept-Language': wanted(languages) }).catch(() => null);
    return found?.response.ok ? found : null;
  };
  const found = await ask(given, 'text/html,application/xhtml+xml');
  if (!found || !/html/iu.test(found.response.headers.get('content-type') ?? '')) return null;
  const { feeds, file, ...about } = await readSite(lettersOf(await begin(found.response), found.response.headers.get('content-type')!), found.at);
  const heard = await heardAt(file, get);
  if (heard && 'says' in heard && heard.name) about.name = heard.name;
  let [feed, next]: FeedPage = [null, null];
  for (const at of [...new Set([...feeds.slice(0, 2), ...feeds.length ? [] : USUAL_FEEDS.map((path) => new URL(path, found.at).href)])]) {
    const came = await ask(at, AS_FEED);
    if (came) [feed, next] = await pageOf(came);
    if (feed) break;
  }
  return { address: new URL(found.at).origin, ...about, feed, next, heard };
}

/** One further page of a feed. Undefined where nobody answers just now, which is not its end. */
export async function feedAt(address: string, languages: readonly string[], get: typeof fetchOut = fetchOut): Promise<{ feed: string | null; next: string | null } | undefined> {
  const came = await get(address, AbortSignal.timeout(TIMEOUT * 2), { Accept: AS_FEED, 'Accept-Language': wanted(languages) }).catch(() => null);
  if (!came || came.response.status === 429 || came.response.status >= 500) return undefined;
  const [feed, next] = came.response.ok ? await pageOf(came) : [null, null];
  return { feed, next };
}
