// A Ghost export (Settings → Export) made into posts here. Ids and addresses
// stay, so comments and links that point at a post go on pointing at it.

import { DOMParser as ProseMirrorParser } from '@tiptap/pm/model';
import { updateYFragment } from '@tiptap/y-tiptap';

import { bodyId, langField, SLUG, slugify, type Credit, type PictureBy, type PostFields } from '../shared/model.ts';
import { checkDirective } from '../shared/text/directives.ts';
import type { DirectiveGrammar } from '../shared/text/grammar.ts';
import type { World } from './library.tsx';

interface GhostPost {
  id: string;
  title: string;
  slug: string;
  html: string | null;
  type?: string;
  status: string;
  featured?: number | boolean;
  feature_image?: string | null;
  custom_excerpt?: string | null;
  canonical_url?: string | null;
  published_at?: string | null;
}
interface GhostTag { id: string; name: string; slug: string; visibility?: string }
interface GhostMeta { post_id: string; og_image?: string | null; feature_image_alt?: string | null; feature_image_caption?: string | null; meta_title?: string | null; meta_description?: string | null }
interface GhostData { posts?: GhostPost[]; tags?: GhostTag[]; posts_tags?: { post_id: string; tag_id: string; sort_order?: number }[]; posts_meta?: GhostMeta[] }

export interface GhostExport { posts: GhostPost[]; tagsOf: Map<string, GhostTag[]>; meta: Map<string, GhostMeta> }

export function readGhost(text: string): GhostExport {
  const file = JSON.parse(text) as { db?: { data?: GhostData }[]; data?: GhostData };
  const data = file.db?.[0]?.data ?? file.data;
  if (!data?.posts) throw new Error('not a Ghost export');
  const tags = new Map((data.tags ?? []).map((tag) => [tag.id, tag]));
  const tagsOf = new Map<string, GhostTag[]>();
  for (const link of [...(data.posts_tags ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    const tag = tags.get(link.tag_id);
    if (tag) tagsOf.set(link.post_id, [...(tagsOf.get(link.post_id) ?? []), tag]);
  }
  return { posts: data.posts.filter((post) => (post.type ?? 'post') === 'post'), tagsOf, meta: new Map((data.posts_meta ?? []).map((meta) => [meta.post_id, meta])) };
}

/** `Photo by <a …>Ada</a> / <a …>Unsplash</a>` names Ada. */
function whose(caption: string | null | undefined): PictureBy | null {
  const said = new DOMParser().parseFromString(caption ?? '', 'text/html').body;
  const link = said.querySelector<HTMLAnchorElement>('a[href^="http"]');
  const name = (link ?? said).textContent.trim().slice(0, 200);
  return name ? { name, url: link?.href ?? '' } : null;
}

// A Chinese keyboard's quotes around a value. Ones inside straight quotes are text.
const straight = (text: string) => text.replace(/=\s*[“”]([^“”]*)[“”]/gu, '="$1"').trim();

/** Ghost's rendered footnotes, back to the marks they are written with. */
function restoreFootnotes(root: ParentNode, make: Document): void {
  for (const reference of root.querySelectorAll('sup.footnote-ref')) {
    const target = reference.querySelector('a')?.getAttribute('href')?.match(/^#fn(.+)$/u)?.[1]?.replace(/:\d+$/u, '');
    if (target) reference.replaceWith(make.createTextNode(`[^${decodeURIComponent(target)}]`));
  }
  for (const section of root.querySelectorAll('section.footnotes')) {
    const notes = [...section.querySelectorAll('li')].map((item) => {
      item.querySelectorAll('.footnote-backref').forEach((back) => back.remove());
      const line = make.createElement('p');
      line.append(`[^${item.id.replace(/^fn/u, '')}]: `);
      const paragraphs = item.querySelectorAll('p');
      (paragraphs.length ? [...paragraphs] : [item]).forEach((source, index) => {
        if (index) line.append(make.createElement('br'));
        line.append(...source.childNodes);
      });
      return line;
    });
    if (section.previousElementSibling?.matches('hr.footnotes-sep')) section.previousElementSibling.remove();
    section.replaceWith(...notes);
  }
}

/** `a<br><br>b` is two paragraphs to a reader; make it two here. */
function splitParagraphs(root: ParentNode, make: Document): void {
  for (const paragraph of root.querySelectorAll('p')) {
    if (paragraph.closest('blockquote')) continue;
    const nodes = [...paragraph.childNodes];
    const pieces: ChildNode[][] = [[]];
    const isBreak = (node: ChildNode | undefined) => node?.nodeName === 'BR';
    for (let index = 0; index < nodes.length; index += 1) {
      if (isBreak(nodes[index]) && isBreak(nodes[index + 1])) {
        while (isBreak(nodes[index + 1])) index += 1;
        pieces.push([]);
      } else pieces.at(-1)!.push(nodes[index]!);
    }
    if (pieces.length < 2) continue;
    paragraph.replaceWith(...pieces.filter((piece) => piece.length).map((piece) => {
      const next = make.createElement('p');
      next.append(...piece);
      return next;
    }));
  }
}

/** The text on its own, and the marks in it that have become fields. */
export function readText(html: string, grammar: DirectiveGrammar): { body: HTMLElement; fields: Partial<PostFields>; credits: Credit[] } {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const { body } = page;
  const fields: Record<string, string> = {};
  const credits: Credit[] = [];
  // A mark may sit in a paragraph or, to keep Ghost off its quotes, in a code block.
  for (const element of body.querySelectorAll('p, pre')) {
    const check = checkDirective(straight(element.textContent ?? ''), grammar);
    const moves = check.status === 'ok' ? grammar[check.directive.name]?.moves : undefined;
    if (check.status !== 'ok' || !moves) continue;
    const credit: Credit = { ai: '', note: '' };
    for (const [attribute, to] of Object.entries(moves)) {
      const value = check.directive.attributes[attribute] ?? '';
      if (to === 'credit.ai') credit.ai = value;
      else if (to === 'credit.note') credit.note = value;
      else if (value) fields[to] = value;
    }
    if (credit.ai) credits.push(credit);
    element.remove();
  }
  restoreFootnotes(body, page);
  splitParagraphs(body, page);
  // Ghost leaves empty paragraphs where a card was; they are gaps, not lines.
  for (const paragraph of body.querySelectorAll('p')) if (!paragraph.childElementCount && !paragraph.textContent?.trim()) paragraph.remove();
  // A heading there is no level for keeps its place in the outline.
  for (const heading of body.querySelectorAll('h1, h5, h6')) {
    const next = page.createElement(heading.tagName === 'H1' ? 'h2' : 'h4');
    next.append(...heading.childNodes);
    heading.replaceWith(next);
  }
  return { body, fields: fields as Partial<PostFields>, credits };
}

const full = (text: string | null | undefined, home: string) => (text ?? '').replaceAll('__GHOST_URL__', home);

export interface Imported { posts: number; translations: number; skipped: string[]; live: string[] }

/**
 * Ghost has no languages. A post tagged `#en:original-slug` (an internal tag) is
 * the English of that one, and becomes its second language here. `#unlisted`
 * keeps a post out of lists.
 */
export async function importGhost(world: World, file: GhostExport, home: string, onStep: (done: number) => void): Promise<Imported> {
  const { sync, host, schema } = world;
  const result: Imported = { posts: 0, translations: 0, skipped: [], live: [] };
  const isTranslation = (post: GhostPost) => file.tagsOf.get(post.id)?.map((tag) => tag.name.match(/^#([a-z]{2,3}(?:-[a-z0-9]+)?):(\S+)$/iu)).find(Boolean) ?? null;
  const taken = new Map(sync.posts.map((post) => [post.slug, post.id]));
  const [main] = world.sync.settings.languages;

  const write = async (body: string, html: string) => {
    const { body: source, ...rest } = readText(full(html, home), host.grammar);
    const node = ProseMirrorParser.fromSchema(schema).parse(source);
    const held = sync.open(body);
    await held.ready;
    held.doc.transact(() => updateYFragment(held.doc, held.doc.getXmlFragment('default'), node, { mapping: new Map(), isOMark: new Map() } as never), 'import');
    held.release();
    let song = false;
    node.descendants((child) => { song ||= child.type.name === 'music'; });
    if (song && !sync.settings.music) sync.set({ music: true });
    return rest;
  };

  const tagId = (tag: GhostTag) => sync.tags.find((known) => known.slug === tag.slug || known.name === tag.name)?.id
    ?? sync.createTag({ name: tag.name, slug: SLUG.test(tag.slug) ? tag.slug : slugify(tag.name) });

  // The originals first, so that a translation finds the post it belongs to.
  const posts = [...file.posts].sort((a, b) => Number(Boolean(isTranslation(a))) - Number(Boolean(isTranslation(b))));
  for (const [index, post] of posts.entries()) {
    onStep(index);
    const translation = isTranslation(post);
    const meta = file.meta.get(post.id);
    const about = { title: post.title, excerpt: post.custom_excerpt ?? '', seoTitle: meta?.meta_title ?? '', seoDescription: meta?.meta_description ?? '' };

    if (translation) {
      const [, lang, slug] = translation as unknown as [string, string, string];
      const original = sync.posts.find((entry) => entry.slug === slug);
      if (!original || original.live) {
        result.skipped.push(post.title);
        continue;
      }
      const code = lang.toLowerCase();
      const { fields } = await write(bodyId(original, code), post.html ?? '');
      const theirs = Object.entries({ ...about, ...fields }).filter(([key, value]) => key in about && value);
      sync.update('post', original.id, {
        ...Object.fromEntries(theirs.map(([key, value]) => [langField(original, key as keyof typeof about, code), value])) as Partial<PostFields>,
        langs: [...new Set([...original.langs, code])],
      });
      if (!sync.settings.languages.includes(code)) sync.set({ languages: [...sync.settings.languages, code] });
      result.translations += 1;
      continue;
    }

    if (sync.posts.some((entry) => entry.id === post.id) || taken.has(post.slug)) {
      result.skipped.push(post.title);
      continue;
    }
    const tags = file.tagsOf.get(post.id) ?? [];
    const image = full(meta?.og_image || post.feature_image, home);
    // What Ghost knows of a picture, it knows of the one on top of the page.
    const known = meta?.og_image && meta.og_image !== post.feature_image ? undefined : meta;
    sync.createPost({
      ...about,
      lang: main,
      slug: SLUG.test(post.slug) ? post.slug : slugify(post.slug),
      featured: Boolean(post.featured),
      visibility: tags.some((tag) => tag.name.toLowerCase() === '#unlisted') ? 'unlisted' : 'public',
      tags: tags.filter((tag) => tag.visibility !== 'internal' && !tag.name.startsWith('#')).map(tagId),
      canonical: post.canonical_url ?? '',
      ...(/^https?:\/\//u.test(image) ? { shareImage: image, shareImageAlt: known?.feature_image_alt ?? '', shareImageBy: whose(known?.feature_image_caption) } : {}),
      publishedAt: post.published_at ? new Date(post.published_at).toISOString() : null,
    }, post.id);
    const { fields, credits } = await write(post.id, post.html ?? '');
    sync.update('post', post.id, { ...fields, ...(credits.length ? { credits } : {}) });
    if (credits.length) sync.set({ credits: true });
    taken.set(post.slug, post.id);
    result.posts += 1;
    if (post.status === 'published') result.live.push(post.id);
  }
  onStep(posts.length);
  return result;
}
