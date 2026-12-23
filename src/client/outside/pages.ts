// Posts that are files: Markdown with a few lines about itself on top (Hugo,
// Hexo, Jekyll, Obsidian, Notion), or pages of HTML (Medium).

import { ID, isDeferral, KEPT_AS, slugify, STAGES } from '#core/shared/model.ts';
import { isSetup } from '#core/shared/sheet.ts';
import { isNumbering } from '#core/shared/text/numbering.ts';
import { BLANK, dateOf, type Incoming } from './shelf.ts';
import { CODE, spelled } from './spelled.ts';

type Value = string | boolean | string[];
const bare = (text: string) => text.trim().replace(/^(["'])([\s\S]*)\1$/u, '$2');
const listed = (text: string) => text.slice(1, -1).split(',').map(bare).filter(Boolean);

/** What a post says of itself is never said by something further in: whoever wrote it has a name and a title too. */
const OF_THE_POST = new Set(['title', 'slug', 'date', 'id', 'url', 'name', 'type', 'layout', 'draft', 'published']);

/** As much of YAML and TOML as the top of a post holds: values, lists of them, and lines of words. */
export function readFront(text: string): { about: Record<string, Value>; rest: string } {
  const whole = text.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n');
  const front = whole.match(/^(---|\+\+\+)[ \t]*\n([\s\S]*?)\n\1[ \t]*(?:\n|$)/u);
  if (!front) return { about: {}, rest: whole };
  const about: Record<string, Value> = {};
  /** Those that were said by something further in, which the post itself may still say. */
  const inner = new Set<string>();
  const lines = front[2]!.split('\n');
  let open = '';
  let section = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (front[1] === '+++' && /^\s*\[/u.test(line)) { section = true; open = ''; continue; }
    const item = line.match(/^\s*-\s+(.+)$/u);
    if (item && open) {
      const before = about[open];
      const value = item[1]!.trim();
      // Of somebody with a page and a picture, the name.
      const named = value.match(/^[\w-]+:\s+(.*)$/u);
      if (named && !/^name:/iu.test(value)) continue;
      about[open] = [...(Array.isArray(before) ? before : []), ...(value.startsWith('[') && value.endsWith(']') ? listed(value) : [bare(named?.[1] ?? value)])];
      continue;
    }
    const pair = line.match(/^(\s*)([\w-]+)\s*[:=]\s*(.*)$/u);
    if (!pair) continue;
    const [, indent, name, raw] = pair as unknown as [string, string, string, string];
    const key = name.toLowerCase();
    let value = raw.replace(/(?:^|\s+)#\s.*$/u, '').trim();
    // Words over several lines, as they stand or as one.
    if (/^[|>][+-]?\d?$/u.test(value)) {
      const words: string[] = [];
      while (index + 1 < lines.length && (!lines[index + 1]!.trim() || /^\s/u.test(lines[index + 1]!))) words.push(lines[index += 1]!.trim());
      value = words.join(value.startsWith('|') ? '\n' : ' ').trim();
    }
    while (value.startsWith('[') && !value.endsWith(']') && index + 1 < lines.length) value += ` ${lines[index += 1]!.trim()}`;
    const deep = Boolean(indent) || section;
    // `cover:` with `image:` under it is Hugo's; the inner name is enough.
    if (deep && (OF_THE_POST.has(key) || (key in about && !inner.has(key)))) continue;
    if (deep) inner.add(key); else inner.delete(key);
    if (!deep || !value) open = key;
    about[key] = value.startsWith('[') && value.endsWith(']') ? listed(value) : value === 'true' ? true : value === 'false' ? false : bare(value);
  }
  return { about, rest: whole.slice(front[0].length) };
}

const nameOf = (path: string) => path.split('/').at(-1)!.replace(/\.\w+$/u, '');
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');

/** Code is what it is: `[[ -f x ]]` in it is no link. */
export function besidesCode(text: string, change: (part: string) => string): string {
  let last = 0;
  let out = '';
  for (const { 0: code, index } of text.matchAll(CODE)) { out += change(text.slice(last, index)) + code; last = index + code.length; }
  return out + change(text.slice(last));
}

/** A link that names a file and not an address: `[[Name]]` in Obsidian, `ref` in Hugo and others of their kind. */
export const BY_NAME = 'named:';
const byName = (said: string, to: string) => `[${said}](<${BY_NAME}${to.trim()}>)`;

/** Notion writes a table's columns under the title, a line each. */
function withoutColumns(text: string, about: Record<string, Value>): string {
  const [all, title = '', lines = ''] = text.match(/^(\s*#\s[^\n]*\n\s*)((?:[^\n:]{1,40}: [^\n]*(?:\n|$))+)(?=\s*(?:\n|$))/u) ?? [];
  const found = lines.trim().split('\n').map((line) => line.split(/:\s(.*)/su)).map(([name = '', value = '']) => [name.trim().toLowerCase(), value.trim()] as const);
  if (!all || !found.some(([name]) => /^(?:tags?|date|created(?: time)?|status|category|categories|author|slug|url|published)$/u.test(name))) return text;
  for (const [name, value] of found) about[name === 'created time' ? 'created' : name] ??= /^(?:yes|no)$/iu.test(value) ? /^yes$/iu.test(value) : value;
  return title + text.slice(all.length);
}

const jsonIn = (said: string): object | null => {
  try {
    const value: unknown = JSON.parse(said);
    return typeof value === 'object' ? value : null;
  } catch { return null; }
};
/** What it has from a template, or could have. */
function rulesIn(say: (name: string) => string): Pick<Incoming, 'sheet' | 'numbering' | 'facts' | 'template'> {
  const [sheet, facts, numbering, template] = [jsonIn(say('sheet')), jsonIn(say('facts')), say('numbering'), say('template')];
  const told = Object.entries(facts ?? {}).filter((fact): fact is [string, string] => typeof fact[1] === 'string').slice(0, 20).map(([name, value]) => ({ name: name.slice(0, 80), value: value.slice(0, 500) }));
  return { ...(sheet && isSetup(sheet) ? { sheet } : {}), ...(numbering && isNumbering(numbering) ? { numbering } : {}), ...(told.length ? { facts: told } : {}), ...(ID.test(template) ? { template } : {}) };
}

export function readMarkdown(path: string, text: string): Incoming {
  const { about, rest: under } = readFront(text);
  const rest = /\s[0-9a-f]{32}\.\w+$/u.test(path) ? withoutColumns(under, about) : under;
  const say = (...names: string[]) => names.map((name) => about[name]).find((value): value is string => typeof value === 'string' && value !== '') ?? '';
  const several = (...names: string[]) => names.flatMap((name) => { const value = about[name]; return Array.isArray(value) ? value : typeof value === 'string' && value ? value.split(/\s*,\s*/u) : []; });
  // Without a title of its own, the first heading is it.
  const heading = say('title') ? null : rest.match(/^\s*#\s+([^\n]+)\n?/u);
  // `2024-05-01-name.md` is Jekyll's, `name/index.md` Hugo's, `Name 1a2b….md` Notion's.
  const named = /^(?:index|_index|readme)$/iu.test(nameOf(path)) ? nameOf(folderOf(path)) : nameOf(path);
  // Its language can stand at the end of the name, as here and in Hugo.
  const translates = say('translates');
  const dated = named.match(/^(\d{4}-\d{2}-\d{2})[-_ ](.+)$/u);
  const plain = (dated?.[2] ?? named).replace(/\s+[0-9a-f]{32}$/u, '');
  const publishedAt = dateOf(say('date', 'published', 'publishdate', 'created', 'pubdate')) ?? dateOf(dated?.[1]);
  const draft = about.draft === true || about.published === false || /^(?:draft|private)$/iu.test(say('status'));
  const stage = STAGES.find((known) => known === say('stage'));
  const deferred = say('deferred');
  const keptAs = KEPT_AS.find((known) => known === say('kept_as'));
  const [lang] = say('lang', 'language', 'locale').toLowerCase().split('-');
  return {
    ...BLANK,
    title: say('title') || heading?.[1]?.trim() || plain.replace(/[-_]+/gu, ' '),
    slug: say('slug', 'permalink', 'url').replace(/^\/|\/$/gu, '').split('/').at(-1)?.replace(/\.html?$/u, '') || slugify(plain),
    markdown: besidesCode(spelled(heading ? rest.slice(heading[0].length) : rest, /\.mdx$/iu.test(path)), (part) => part
      .replace(/!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/gu, (_match, file: string, alt?: string) => `![${alt && !/^\d+(?:x\d+)?$/u.test(alt) ? alt : ''}](<${file.trim()}>)`)
      .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/gu, (_match, to: string, said?: string) => byName(said || to.replace(/^#/u, '').replace(/#\^?/gu, ' › '), to))
      .replace(/\]\(<?\{\{[<%]\s*(?:rel)?ref\s+"([^"\n]+)"\s*[%>]\}\}>?\)/gu, (_match, to: string) => `](<${BY_NAME}${to}>)`)
      .replace(/\]\(<?\{%\s*(?:post_url|link)\s+([^%\n]+?)\s*%\}>?\)/gu, (_match, to: string) => `](<${BY_NAME}${to}>)`)
      .replace(/\{%\s*post_link\s+(\S+)(?:\s+([^%\n]*?))?\s*%\}/gu, (_match, to: string, said?: string) => byName(said?.replace(/^(['"])(.*)\1.*$/u, '$2') || to, to))),
    excerpt: say('excerpt', 'description', 'summary', 'subtitle'),
    seoTitle: say('seo_title', 'seotitle', 'meta_title'),
    seoDescription: say('seo_description', 'seodescription', 'meta_description'),
    canonical: say('canonical', 'canonicalurl', 'canonical_url'),
    featured: about.featured === true || about.sticky === true || about.pinned === true || about.top === true,
    unlisted: about.unlisted === true || about.hidden === true,
    page: about.page === true || /^page$/iu.test(say('layout', 'type')),
    more: about,
    tags: [...new Set([...several('categories', 'category'), ...several('tags', 'tag', 'keywords')])].map((name) => ({ name: name.replace(/^#/u, ''), slug: slugify(name) })),
    cover: { src: say('image', 'cover', 'thumbnail', 'featured_image', 'featuredimage', 'banner', 'heroimage', 'cover_image'), alt: say('image_alt', 'alt', 'cover_alt'), caption: say('caption', 'image_caption', 'cover_caption'), by: say('image_by') ? { name: say('image_by'), url: say('image_by_url') } : null },
    publishedAt: draft ? null : publishedAt,
    // The site these come from is most often built from them, and stays.
    live: false,
    folder: folderOf(path),
    file: nameOf(path),
    ...(ID.test(say('id')) ? { id: say('id') } : {}),
    authors: several('authors', 'author'),
    archived: /^archived$/iu.test(say('status')),
    ...rulesIn(say),
    ...(stage ? { stage } : {}),
    ...(isDeferral(deferred) ? { deferred } : {}),
    ...(keptAs ? { keptAs } : {}),
    ...(lang ? { lang } : {}),
    ...(translates && lang ? { translates: { lang, slug: translates } } : {}),
  };
}

export function readPage(path: string, text: string): Incoming {
  const page = new DOMParser().parseFromString(text, 'text/html');
  const meta = (...names: string[]) => names.map((name) => page.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content')).find(Boolean) ?? '';
  const heading = page.querySelector('h1');
  const title = heading?.textContent.trim() || page.title.trim() || nameOf(path);
  const main = page.querySelector<HTMLElement>('section[data-field="body"], article, main, [itemprop="articleBody"]') ?? page.body;
  if (heading && main.contains(heading)) heading.remove();
  main.querySelectorAll('nav, footer, script, style, .section-divider').forEach((element) => element.remove());
  const stem = nameOf(path).replace(/^\d{4}-\d{2}-\d{2}_/u, '').replace(/-+[0-9a-f]{8,12}$/u, '');
  return {
    ...BLANK,
    title,
    slug: slugify(stem) || slugify(title),
    html: main.innerHTML,
    excerpt: page.querySelector('section[data-field="subtitle"]')?.textContent.trim() || meta('description', 'og:description'),
    canonical: '',
    cover: { ...BLANK.cover, src: meta('og:image') },
    publishedAt: /^draft/iu.test(nameOf(path)) ? null : dateOf(page.querySelector('time[datetime]')?.getAttribute('datetime') ?? (meta('article:published_time') || nameOf(path).match(/^\d{4}-\d{2}-\d{2}/u)?.[0])),
    folder: folderOf(path),
    file: nameOf(path),
  };
}
