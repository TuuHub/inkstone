// A post as a file for a site that is built from files: a few lines on top, and
// Markdown below, so that the theme's own headings, code and pictures come out
// as in any other post of the site. What Markdown has no way to say, a block
// above all, stands in it as the finished HTML.

import { Marked } from 'marked';
import { parse, stringify, type Tags } from 'yaml';

import { bodyOf, type Way, type Whole } from './body.ts';
import type { Published, PublishedText } from './release.ts';

// --- What Markdown can say --------------------------------------------------------

/** Markdown the way sites read it, with nothing it was taught here. */
const strict = new Marked({ gfm: true, breaks: false });

const BLOCK = /^(?:h[1-6]|ul|ol|li|blockquote|pre|hr|table|tr|t[dh])$/u;
const SAME: Record<string, string> = { b: 'strong', i: 'em', s: 'del', strike: 'del' };
const ENTITY: Record<string, string> = { lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0', amp: '&' };
const decode = (text: string) => text.replace(/&(lt|gt|quot|#39|nbsp|amp);/gu, (_, name: string) => ENTITY[name]!);

/** What a reader would notice of some HTML, however it was put. */
function gist(html: string): string {
  const said = html.replace(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/giu, (_, close: string, raw: string, rest: string) => {
    const tag = SAME[raw.toLowerCase()] ?? raw.toLowerCase();
    if (tag === 'br') return '\uE013';
    if (tag === 'input') return /\schecked\b/u.test(rest) ? '\uE014x' : '\uE014';
    const has = (name: string) => decode(rest.match(new RegExp(`\\s${name}="([^"]*)"`, 'u'))?.[1] ?? '');
    const about = close ? '' : tag === 'a' ? has('href') : tag === 'img' ? `${has('src')} ${has('alt')} ${has('title')}` : tag === 'ol' ? has('start').replace(/^1$/u, '') : tag === 'code' ? has('class') : /^t[dh]$/u.test(tag) ? has('align') || (has('style').match(/text-align:\s*(\w+)/u)?.[1] ?? '') : '';
    if (BLOCK.test(tag)) return `\n\uE015${close}${tag} ${about}\n`;
    return /^(?:strong|em|del|code|a|img|sup|sub|u|mark|kbd)$/u.test(tag) ? `\uE015${close}${tag} ${about}\uE016` : '\n';
  });
  return decode(said).replace(/(?<=\uE014x?)\s+/gu, '').replace(/[^\S\u00a0]*\n\s*/gu, '\n').trim();
}

/** Notes are no part of plain Markdown, and one that begins a line would be taken for an address. */
const unnoted = (text: string) => text.replace(/\[\^([^\]\n]+)\]/gu, '\u2042$1\u2042');

/** Whether any site would make the same of this Markdown as Inkstone does. */
export const saysTheSame = (markdown: string, html: string): boolean => gist(strict.parse(unnoted(markdown), { async: false })) === gist(unnoted(html));

// --- Each kind of site --------------------------------------------------------------

/** What sets one way of building a site apart from another. */
export interface Profile extends Way {
  /** What lies at the top of a repository of that kind: one of each. A site with no posts yet has no folder for them: git keeps no empty ones. */
  signs: RegExp[];
  /** Where a post goes. A site's usual language does without `{lang}` and the mark before it. */
  place: string;
  /** The folders themes keep posts in, the usual one first, and what they are in. */
  folders?: { in: string; names: string[] };
  /** The lines on top. Themes do not agree on names, so this is only where to begin. */
  front: string;
  /** Files it needs besides. */
  files?: { path: string; text: string }[];
}
export const GENERATORS = ['hugo', 'hexo', 'other'] as const;
export type Generator = (typeof GENERATORS)[number];

// --- The lines on top ---------------------------------------------------------------

export const BLANKS = ['title', 'slug', 'lang', 'date', 'updated', 'description', 'excerpt', 'tags', 'authors', 'cover', 'cover_alt', 'cover_caption', 'share_image', 'canonical', 'featured', 'noindex', 'unlisted', 'list', 'comments', 'words'] as const;
export type Blank = (typeof BLANKS)[number];
export type Front = Record<Blank, string | number | boolean | Date | string[]>;

const HUGO = `title: {title}
slug: {slug}
date: {date}
lastmod: {updated}
description: {description}
summary: {excerpt}
tags: {tags}
author: {authors}
images: [{share_image}]
cover: { image: {cover}, alt: {cover_alt}, caption: {cover_caption} }
featured: {featured}
robotsNoIndex: {noindex}
build: { list: {list} }
`;
const HEXO = `title: {title}
date: {date}
updated: {updated}
lang: {lang}
tags: {tags}
author: {authors}
description: {description}
excerpt: {excerpt}
cover: {cover}
comments: {comments}
disableNunjucks: true
`;
const OTHER = `title: {title}
slug: {slug}
date: {date}
updated: {updated}
lang: {lang}
description: {description}
tags: {tags}
authors: {authors}
image: {cover}
unlisted: {unlisted}
`;

export const PROFILES: Record<Generator, Profile> = {
  hugo: {
    signs: [/^(?:hugo\.(?:toml|ya?ml|json)|config\.toml|config|archetypes)$/u, /^(?:content|archetypes|hugo\.(?:toml|ya?ml|json))$/u],
    place: 'content/posts/{slug}.{lang}.md', folders: { in: 'content', names: ['posts', 'post', 'blog', 'articles'] },
    front: HUGO, html: 'shortcode', footnotes: 'own',
    // Whatever stands inside goes out untouched, also where raw HTML is switched off.
    files: [{ path: 'layouts/shortcodes/inkstone.html', text: '{{- .Inner | safeHTML -}}\n' }],
  },
  hexo: { signs: [/^_config\.ya?ml$/u, /^source$/u], place: 'source/_posts/{slug}-{lang}.md', front: HEXO, html: 'bare', footnotes: 'links' },
  other: { signs: [], place: 'posts/{slug}.{lang}.md', front: OTHER, html: 'bare', footnotes: 'links' },
};

/** By the names of what lies at its top. */
export const recognise = (names: string[]): Generator => GENERATORS.find((id) => PROFILES[id].signs.length > 0 && PROFILES[id].signs.every((sign) => names.some((name) => sign.test(name)))) ?? 'other';

const known = (name: string): name is Blank => BLANKS.includes(name as Blank);
const isEmpty = (value: unknown) => value === '' || value === null || value === undefined || (Array.isArray(value) && !value.length) || (typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value) && !Object.keys(value as object).length);

/** The blank a value is. `{title}` without quotes is, to YAML, a map of one name to nothing. */
const blankIn = (value: unknown): string | null => {
  if (typeof value === 'string') return value.match(/^\{([a-z_]+)\}$/u)?.[1] ?? null;
  const [[name, nothing] = [], ...more] = typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.entries(value) : [];
  return name && nothing === null && !more.length ? name : null;
};

/** What is wrong with a template, or null. */
export function frontTrouble(template: string): { blank: string } | { yaml: string } | null {
  let read: unknown;
  try { read = parse(template); } catch (error) { return { yaml: String((error as Error).message).split('\n')[0]! }; }
  if (read !== null && (typeof read !== 'object' || Array.isArray(read))) return { yaml: 'Not a list of names and values' };
  let wrong: string | null = null;
  const walk = (value: unknown): void => {
    const name = blankIn(value);
    if (name) { if (!known(name)) wrong ??= name; } else if (typeof value === 'string') for (const [, one] of value.matchAll(/\{([a-z_]+)\}/gu)) { if (!known(one!)) wrong ??= one!; }
    else if (typeof value === 'object' && value !== null) Object.values(value).forEach(walk);
  };
  walk(read);
  return wrong ? { blank: wrong } : null;
}

/** A time with its zone: left to itself it goes without when it falls on a whole second. */
const customTags = (tags: Tags): Tags => tags.map((tag) => (typeof tag === 'object' && tag.tag === 'tag:yaml.org,2002:timestamp' ? { ...tag, stringify: ({ value }: { value: unknown }) => (value as Date).toISOString().replace('.000Z', 'Z') } : tag) as Tags[number]);

/** Filled in, and without the lines there was nothing for. */
export function frontOf(template: string, values: Front): string {
  const plain = (value: Front[Blank]) => (value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join(', ') : String(value));
  const fill = (value: unknown): unknown => {
    const name = blankIn(value);
    if (name && known(name)) return values[name];
    if (typeof value === 'string') return value.replace(/\{([a-z_]+)\}/gu, (whole, one: string) => (known(one) ? plain(values[one]) : whole));
    if (Array.isArray(value)) return value.map(fill).filter((one) => !isEmpty(one));
    if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, fill(one)] as const).filter(([, one]) => !isEmpty(one)));
    return value;
  };
  // As YAML was before 1.2: many a site still reads `yes` and `on` that way, so words like it get quotes.
  return `---\n${stringify(fill(parse(template) ?? {}), { version: '1.1', lineWidth: 0, customTags })}---\n`;
}

/** Whether a template has a place to say that a post is in no list. */
export const canHide = (template: string): boolean => /\{(?:unlisted|list)\}/u.test(template);

// --- Where it lies --------------------------------------------------------------------

export const isPlace = (path: string): boolean => path.length <= 500 && path.includes('{slug}') && /\.(?:md|markdown)$/u.test(path) && !/^\/|\\|\/\/|(?:^|\/)\.{1,2}(?:\/|$)|[\p{Cc}]/u.test(path) && [...path.matchAll(/\{([^}]*)\}/gu)].every(([, name]) => ['slug', 'lang', 'date'].includes(name!));

/** A site's usual language goes without the ending that names the others. */
export const pathOf = (place: string, { slug, lang, usual, date }: { slug: string; lang: string; usual: string; date: string }): string =>
  (lang === usual ? place.replace(/[.-]\{lang\}/gu, '') : place).replaceAll('{slug}', slug).replaceAll('{lang}', lang).replaceAll('{date}', date.slice(0, 10));

/** How a site wants its files. */
export interface Form { generator: Generator; place: string; front: string }
export interface Page { path: string; text: string }

/** Every language of a post as a file of its own. `usual`: the language of the site. */
export function pagesOf(post: Published, { generator, place, front }: Form, usual: string, partsOf: (text: PublishedText) => Whole): Page[] {
  return Object.entries(post.texts).map(([lang, text]) => {
    const by = post.shareImageBy?.name ?? '';
    const values: Front = {
      title: text.title || post.titles[lang] || post.titles[post.lang] || '', slug: post.slug, lang, date: new Date(post.publishedAt), updated: new Date(post.updatedAt),
      description: text.seo.description, excerpt: text.excerpt, tags: post.tags.map(({ name, names }) => names[lang] || name), authors: post.authors.map(({ name }) => name).filter(Boolean),
      cover: post.shareImage, cover_alt: post.shareImage && post.shareImageAlt, cover_caption: post.shareImage && [post.shareImageCaption, by].filter(Boolean).join(' · '),
      share_image: text.seo.image ?? '',
      // Said only when it is so: a line left out is what most themes take for no.
      canonical: post.canonical, featured: post.featured || '', noindex: post.noindex || post.visibility === 'unlisted' || '', unlisted: post.visibility === 'unlisted' || '', list: post.visibility === 'unlisted' ? 'never' : '',
      comments: post.comments !== 'closed', words: text.words,
    };
    return { path: pathOf(place, { slug: post.slug, lang, usual, date: post.publishedAt }), text: `${frontOf(front, values)}\n${bodyOf({ ...partsOf(text), release: post.release }, PROFILES[generator])}` };
  });
}
