// What a page says about itself, for a link card: its title, a line about it,
// a picture. Asked for by the owner, so an address may be any; the answer is
// only ever those few words, and nothing inside this network is looked at.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import type { LinkFace } from '../shared/text/cards.ts';

const TIMEOUT = 6_000;
const LIMIT = 512 * 1024;
const HOPS = 4;
const AS = 'Mozilla/5.0 (compatible; Inkstone)';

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
  const [a = 0, b = 0] = address.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
}

/**
 * Where a proxy does the asking, names are its business. At the edge there is
 * no network around this to look into, and nobody to ask for a name.
 */
export const namesAreElsewhere = () => Boolean(process.env.HTTPS_PROXY ?? process.env.https_proxy) || navigator.userAgent === 'Cloudflare-Workers';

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
    return namesAreElsewhere();
  }
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };
const plain = (text: string | null | undefined, most: number) => [...(text ?? '')
  .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/giu, (whole, hex?: string, number?: string, name?: string) => {
    const code = hex ? Number.parseInt(hex, 16) : Number(number);
    return name ? NAMED[name] ?? whole : code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
  }).replace(/\s+/gu, ' ').trim()].slice(0, most).join('');

/** No more of it than its head can be long. */
async function begin(response: Response): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader && size < LIMIT) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
  }
  void reader?.cancel().catch(() => undefined);
  return Buffer.concat(parts).subarray(0, LIMIT);
}

function lettersOf(bytes: Uint8Array, type: string): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const said = type.match(/charset=["']?([\w-]+)/iu)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/iu)?.[1] ?? 'utf-8';
  try { return new TextDecoder(said as 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

export async function readFace(html: string, address: string): Promise<LinkFace> {
  const said: Record<string, string> = {};
  const icons: { href: string; rank: number }[] = [];
  let title = '';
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
    .on('head > title', { text(part) { title += part.text; } });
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

/** Asks for what is at an address out in the world, however often it sends one on, and never for anything in here. */
export async function fetchOut(address: string, signal: AbortSignal, headers: Record<string, string>): Promise<{ response: Response; at: string } | null> {
  let at = address;
  for (let hop = 0; hop < HOPS; hop += 1) {
    if (!await leadsOut(at)) return null;
    const response = await fetch(at, { redirect: 'manual', signal, headers: { 'User-Agent': AS, ...headers } });
    const next = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !next) return { response, at };
    await response.body?.cancel();
    at = new URL(next, at).href;
  }
  return null;
}

export async function faceOf(address: string): Promise<LinkFace | null> {
  try {
    const found = await fetchOut(address, AbortSignal.timeout(TIMEOUT), { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' });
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
