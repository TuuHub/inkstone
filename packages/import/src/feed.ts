// The feed of a site: RSS or Atom. It says where readers find each post, and
// most give the whole text, though often only of the latest.

import { slugify } from './names.ts';
import { BLANK, dateOf, type Incoming, type Shelf } from './shelf.ts';

const CONTENT = 'http://purl.org/rss/1.0/modules/content/';
const DC = 'http://purl.org/dc/elements/1.1/';

// Each xml:base is read from the one above it, starting at the site.
function baseOf(part: Element, home: string, fallback = home): string {
  const bases: string[] = [];
  for (let at: Element | null = part; at; at = at.parentElement) {
    const base = at.getAttribute('xml:base');
    if (base) bases.push(base);
  }
  return bases.length ? bases.reduceRight((at, base) => URL.parse(base, at)?.href ?? at, home) : fallback;
}

/** A line or two about a post is not the post. */
const isWhole = (html: string) => /<(?:p|h[1-6]|ul|ol|pre|blockquote|figure|img)\b/iu.test(html);

const within = (item: Element, name: string) => [...item.children].find((child) => child.localName === name && (!child.namespaceURI || !/purl\.org|itunes|media/u.test(child.namespaceURI)));
const said = (item: Element, name: string) => within(item, name)?.textContent.trim() ?? '';
const more = (item: Element, space: string, name: string) => [...item.children].filter((child) => child.namespaceURI === space && child.localName === name).map((child) => child.textContent.trim());
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/gu, ' ').trim();

// Atom carries HTML as text, but XHTML as the children of a single div.
function atomText(item: Element, name: string, page: Document): string {
  const part = within(item, name);
  const div = part?.firstElementChild;
  if (part?.getAttribute('type') !== 'xhtml' || div?.localName !== 'div') return part?.textContent.trim() ?? '';
  // An HTML reader would take a CDATA section for a comment.
  const sections = div.ownerDocument.createNodeIterator(div, 8);
  for (let node = sections.nextNode(); node; node = sections.nextNode()) {
    const section = node as CDATASection;
    section.replaceWith(section.data);
  }
  // An HTML reader takes h:p for a tag of its own. Each element can
  // have a different prefix, even when the div has none.
  page.adoptNode(div);
  for (const tag of div.querySelectorAll('*')) {
    if (!tag.prefix || tag.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
    const bare = page.createElement(tag.localName);
    for (const { name, value } of tag.attributes) bare.setAttribute(name, value);
    while (tag.firstChild) bare.append(tag.firstChild);
    tag.replaceWith(bare);
  }
  return div.innerHTML.trim();
}

/** The way to the page of an entry, of the several an Atom feed may name. */
function pageOf(item: Element, home: string): string {
  const links = [...item.children].filter((child) => child.localName === 'link');
  const link = links.find((one) => one.getAttribute('href') && (one.getAttribute('rel') ?? 'alternate') === 'alternate') ?? links[0];
  const href = link?.getAttribute('href') ?? link?.textContent.trim();
  const part = href ? link : within(item, 'guid');
  if (!part || (!href && part.getAttribute('isPermaLink') === 'false')) return '';
  const at = href || part.textContent.trim();
  return at ? URL.parse(at, baseOf(part, home))?.href ?? '' : '';
}
const lastOf = (address: string) => {
  const name = URL.parse(address)?.pathname.split('/').filter(Boolean).at(-1)?.replace(/\.html?$/iu, '') ?? '';
  try { return decodeURIComponent(name); } catch { return name; }
};

export function readFeed(text: string, home: string): Shelf {
  const page = new DOMParser().parseFromString(text, 'text/xml');
  const markup = page.implementation.createHTMLDocument();
  const posts = [...page.querySelectorAll('item, entry')].flatMap((item): Incoming[] => {
    const atom = item.localName === 'entry';
    const about = atom ? atomText(item, 'summary', markup) : said(item, 'description');
    const whole = more(item, CONTENT, 'encoded')[0] ?? (atom ? atomText(item, 'content', markup) : '');
    const html = whole || (isWhole(about) ? about : '');
    const title = plain(said(item, 'title'));
    const address = pageOf(item, home);
    if (!title || !address) return [];
    const part = whole
      ? [...item.children].find((child) => child.namespaceURI === CONTENT && child.localName === 'encoded') ?? within(item, 'content')
      : within(item, atom ? 'summary' : 'description');
    const publishedAt = dateOf(said(item, 'pubDate') || said(item, 'published') || said(item, 'updated') || more(item, DC, 'date')[0]);
    const by = atom ? [...item.children].filter(({ localName }) => localName === 'author').map((author) => said(author, 'name')) : more(item, DC, 'creator');
    const tags = [...new Set([...item.children].filter(({ localName }) => localName === 'category').map((tag) => (tag.getAttribute('label') ?? tag.getAttribute('term') ?? tag.textContent).trim()).filter(Boolean))];
    return [{
      ...BLANK, title, slug: lastOf(address), address, publishedAt, live: publishedAt !== null, authors: by.filter(Boolean),
      ...(html ? { html, base: baseOf(part ?? item, home, address) } : {}), excerpt: whole && about && about !== whole ? plain(about) : '', tags: tags.map((name) => ({ name, slug: slugify(name) })),
    }];
  });
  const { origin } = new URL(home);
  return { from: ['RSS'], posts, home: null, files: new Map(), keeps: [`//${new URL(origin).host}/`] };
}

/** So many pages at most, for a site that never comes to an end. */
const PAGES = 1000;

/** The same with what its further pages hold, and whether that is all of it. */
export async function readOn(first: Shelf, next: string | null, home: string, ask: (address: string) => Promise<{ feed: string | null; next: string | null }>): Promise<{ shelf: Shelf; all: boolean }> {
  const posts = new Map(first.posts.map((post) => [post.address, post]));
  let all = true;
  for (let [at, n] = [next, 1]; at; n += 1) {
    const page = n < PAGES ? await ask(at).catch(() => null) : null;
    if (!page) { all = false; break; }
    const before = posts.size;
    for (const post of page.feed ? readFeed(page.feed, home).posts : []) if (!posts.has(post.address)) posts.set(post.address, post);
    // One that gives the same page whatever it is asked for has no other.
    if (posts.size === before) break;
    at = page.next;
  }
  return { shelf: { ...first, posts: [...posts.values()] }, all };
}

/** Whether there is more to take over than names. */
export const hasTexts = (shelf: Shelf): Shelf => ({ ...shelf, posts: shelf.posts.filter(({ html }) => html) });

/** `/2026/06/01/` said as a pattern, where that is the day it went out, on whichever side of midnight. */
function undated(path: string, publishedAt: string | null): string {
  const days = publishedAt ? [0, -12, 12].map((hours) => new Date(Date.parse(publishedAt) + hours * 60 * 60_000).toISOString().split(/[-T]/u)) : [];
  for (const marks of [['{year}', '{month}', '{day}'], ['{year}', '{month}'], ['{year}']]) {
    const day = days.map((parts) => `/${parts.slice(0, marks.length).join('/')}/`).find((one) => path.includes(one));
    if (day) return path.replace(day, `/${marks.join('/')}/`);
  }
  return path;
}

/** Where on the site a post is, when they all lie side by side: `https://example.com/blog/{slug}`. */
export function patternOf(shelf: Shelf): string {
  const all = new Set(shelf.posts.flatMap(({ address, slug, publishedAt }) => {
    const url = address ? URL.parse(address) : null;
    if (!url || !slug) return [];
    const steps = url.pathname.split('/');
    const at = steps.findLastIndex(Boolean);
    return [`${url.origin}${undated(`${steps.slice(0, at).join('/')}/`, publishedAt)}{slug}${/\.html?$/iu.exec(steps[at]!)?.[0] ?? ''}${steps.slice(at + 1).length ? '/' : ''}`];
  }));
  return all.size === 1 ? [...all][0]! : '';
}
