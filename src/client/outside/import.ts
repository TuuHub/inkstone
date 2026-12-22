// Everything another place gives you to take your posts away with, made into
// posts here.

import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { api } from '../api.ts';
import type { World } from '../library.tsx';
import { bodyId, langField, newLangs, SLUG, slugify, type PostFields, type Space } from '../../shared/model.ts';
import { settle, teachMarkdown } from '../../shared/text/markdown.ts';
import { bareNodes } from '../../shared/text/nodes.ts';
import { listed } from '../../shared/words.ts';
import { lastIn, notesIn } from '../spaces.tsx';
import { readGhost } from './ghost.ts';
import { readMarkdown, readPage } from './pages.ts';
import type { Incoming, Shelf } from './shelf.ts';
import { readHtml, settleMarkdown, write, type Said } from './text.ts';
import { readWordPress } from './wordpress.ts';
import { layOut, type Laid } from './tree.ts';
import { unzip } from './zip.ts';

export type { Shelf } from './shelf.ts';
const TEXTS = /\.(?:md|markdown|mdx|txt)$/iu;
const PAGES = /\.html?$/iu;
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4' };

/** Finds out what it is by looking, not by its name. */
export async function readShelf(picked: File[]): Promise<Shelf> {
  const files = new Map<string, Blob>();
  for (const file of picked) {
    if (/\.zip$/iu.test(file.name)) for (const [path, blob] of await unzip(file)) files.set(path, blob);
    else files.set(file.webkitRelativePath || file.name, file);
  }
  const posts: Incoming[] = [];
  const from = new Set<string>();
  let home: string | null = null;
  const several: Shelf[] = [];
  for (const [path, blob] of files) {
    if (/\.json$/iu.test(path)) {
      const text = await blob.text();
      if (/"posts"\s*:/u.test(text)) several.push(readGhost(text));
    } else if (/\.xml$/iu.test(path)) {
      const text = await blob.text();
      if (/<rss\b/u.test(text)) several.push(readWordPress(text));
    } else if (TEXTS.test(path)) {
      posts.push(readMarkdown(path, await blob.text()));
      from.add('Markdown');
    } else if (PAGES.test(path)) {
      posts.push(readPage(path, await blob.text()));
      from.add('HTML');
    }
  }
  for (const shelf of several) {
    posts.push(...shelf.posts);
    from.add(shelf.from);
    home ??= shelf.home;
  }
  if (!posts.length) throw new Error('nothing to bring in');
  return { from: listed([...from]), posts, home, files };
}

export interface Imported { posts: number; translations: number; skipped: string[]; live: string[] }

export async function bringIn(world: World, shelf: Shelf, home: string, space: Space, onStep: (done: number) => void): Promise<Imported> {
  const { sync, host, schema } = world;
  const result: Imported = { posts: 0, translations: 0, skipped: [], live: [] };
  const taken = new Set(sync.posts.filter((post) => post.space === space.id).map((post) => post.slug).filter(Boolean));
  const whole = (text: string) => (shelf.home ? text.replaceAll(shelf.home, home) : text);
  let markdown: MarkdownManager | null = null;

  /** A file that came along, put where the text can show it. */
  const kept = new Map<string, Promise<string | null>>();
  const place = (address: string, folder = ''): Promise<string | null> => {
    if (!shelf.files.size || /^(?:[a-z][\w+.-]*:|\/\/)/iu.test(address)) return Promise.resolve(null);
    let path = address.split(/[?#]/u)[0]!;
    try { path = decodeURIComponent(path); } catch { /* As it is then. */ }
    path = path.normalize('NFC');
    const steps: string[] = [];
    for (const step of (path.startsWith('/') ? path : `${folder}/${path}`).split('/')) {
      if (step === '..') steps.pop();
      else if (step && step !== '.') steps.push(step);
    }
    // Named from the post, from a public folder, or by its name alone.
    const near = steps.join('/');
    const name = near.split('/').at(-1)!;
    const found = [near, ...[...shelf.files.keys()].filter((key) => key.endsWith(`/${near}`)), ...[...shelf.files.keys()].filter((key) => key.split('/').at(-1) === name)].find((key) => shelf.files.has(key));
    const type = TYPES[found?.split('.').at(-1)?.toLowerCase() ?? ''];
    if (!found || !type) return Promise.resolve(null);
    if (!kept.has(found)) kept.set(found, api.keepMedia(new Blob([shelf.files.get(found)!], { type })).catch(() => null));
    return kept.get(found)!;
  };

  const placed = async (node: ProseMirrorNode, folder?: string): Promise<ProseMirrorNode> => {
    const addresses = new Set<string>();
    const each = (attrs: Record<string, unknown>, change?: Map<string, string>): Record<string, unknown> => Object.fromEntries(Object.entries(attrs).map(([key, value]) => {
      if (key === 'pictures') return [key, (value as Record<string, unknown>[]).map((picture) => each(picture, change))];
      if (!['src', 'poster', 'cover', 'url', 'href'].includes(key) || typeof value !== 'string' || !value) return [key, value];
      addresses.add(value);
      return [key, change?.get(value) ?? value];
    }));
    node.descendants((child) => { each(child.attrs); });
    const change = new Map<string, string>();
    await Promise.all([...addresses].map(async (address) => { const to = await place(address, folder); if (to) change.set(address, to); }));
    if (!change.size) return node;
    const walk = (json: Record<string, unknown>): Record<string, unknown> => ({
      ...json,
      ...(json.attrs ? { attrs: each(json.attrs as Record<string, unknown>, change) } : {}),
      ...(json.content ? { content: (json.content as Record<string, unknown>[]).map(walk) } : {}),
    });
    return ProseMirrorNode.fromJSON(schema, walk(node.toJSON() as Record<string, unknown>));
  };

  const read = (post: Incoming): Said & { node: ProseMirrorNode } => {
    if (post.markdown === undefined) return readHtml(whole(post.html ?? ''), schema, host.grammar);
    if (!markdown) {
      markdown = new MarkdownManager({ extensions: bareNodes(host.songSources), markedOptions: { gfm: true, breaks: true } });
      teachMarkdown(markdown.instance);
    }
    const content = settleMarkdown(settle(markdown.parse(whole(post.markdown)).content ?? [], host.songSources), schema, host.grammar);
    return { fields: {}, credits: [], node: ProseMirrorNode.fromJSON(schema, { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }) };
  };

  const put = async (body: string, post: Incoming): Promise<Said> => {
    const { node, ...said } = read(post);
    const text = await placed(node, post.folder);
    const held = sync.open(body);
    await held.ready;
    write(held.doc, text);
    held.release();
    let song = false;
    text.descendants((child) => { song ||= child.type.name === 'music'; });
    if (song && !sync.settings.music) sync.set({ music: true });
    return said;
  };

  const tagId = (tag: { name: string; slug: string }) => sync.tags.find((known) => (tag.slug && known.slug === tag.slug) || known.name === tag.name)?.id
    ?? sync.createTag({ name: tag.name.slice(0, 80), slug: SLUG.test(tag.slug) ? tag.slug : slugify(tag.name) });
  const authorIds = (names: string[]) => names.map((name) => {
    const known = sync.settings.authors.find((author) => author.name === name);
    if (known) return known.id;
    const id = crypto.randomUUID();
    sync.set({ authors: [...sync.settings.authors, { id, name: name.slice(0, 80), url: '', avatar: '', bio: '' }] });
    return id;
  });
  const tagIds = (post: Incoming) => [...new Set(post.tags.filter((tag) => tag.name).map(tagId))].slice(0, 30);
  const cleanSlug = (post: Incoming) => (SLUG.test(post.slug) ? post.slug : slugify(post.slug || post.title));

  if (space.kind === 'notes') {
    const ids = new Map<Laid, string>();
    // Brought in twice, a note stays one. Two of the same name in one go are two.
    const old = new Set(sync.posts.map(({ id }) => id));
    const laid = layOut(shelf.posts.filter((post) => !post.translates));
    for (const [index, entry] of laid.entries()) {
      onStep(Math.min(index, shelf.posts.length));
      const { post, title } = entry;
      const under = entry.under ? ids.get(entry.under)! : '';
      const there = sync.posts.find((other) => other.id === post?.id && other.space === space.id) ?? notesIn(sync.posts, space.id, under).find((other) => old.has(other.id) && other.title === title);
      if (there) {
        ids.set(entry, there.id);
        if (post) result.skipped.push(title);
        continue;
      }
      const lang = post?.lang ?? sync.settings.languages[0]!;
      const id = sync.createPost({
        space: space.id, under, order: lastIn(world, space.id, under), title: title.slice(0, 500), lang, langs: [],
        ...(post ? { excerpt: post.excerpt.slice(0, 2000), tags: tagIds(post), ...(post.archived ? { archivedAt: new Date().toISOString() } : {}) } : {}),
      }, sync.posts.some((other) => other.id === post?.id) ? undefined : post?.id);
      ids.set(entry, id);
      if (!post) continue;
      await put(id, post);
      result.posts += 1;
    }
    onStep(shelf.posts.length);
    return result;
  }

  // The originals first, so that a translation finds the post it belongs to.
  const posts = [...shelf.posts].sort((a, b) => Number(Boolean(a.translates)) - Number(Boolean(b.translates)));
  for (const [index, post] of posts.entries()) {
    onStep(index);
    const about = { title: post.title.slice(0, 500), excerpt: post.excerpt.slice(0, 2000), seoTitle: post.seoTitle.slice(0, 500), seoDescription: post.seoDescription.slice(0, 2000) };

    if (post.translates) {
      const { lang: code, slug } = post.translates;
      const original = sync.posts.find((entry) => entry.slug === slug || entry.id === slug);
      if (!original || original.live) {
        result.skipped.push(post.title);
        continue;
      }
      const { fields } = await put(bodyId(original, code), post);
      const theirs = Object.entries({ ...about, ...fields }).filter(([key, value]) => key in about && value);
      sync.update('post', original.id, {
        ...Object.fromEntries(theirs.map(([key, value]) => [langField(original, key as keyof typeof about, code), value])) as Partial<PostFields>,
        langs: [...new Set([...original.langs, code])],
      });
      if (!sync.settings.languages.includes(code)) sync.set({ languages: [...sync.settings.languages, code] });
      result.translations += 1;
      continue;
    }

    const slug = cleanSlug(post);
    if ((post.id && sync.posts.some((entry) => entry.id === post.id)) || (slug && taken.has(slug))) {
      result.skipped.push(post.title);
      continue;
    }
    const src = await place(post.cover.src, post.folder) ?? whole(post.cover.src);
    const lang = post.lang ?? sync.settings.languages[0]!;
    const id = sync.createPost({
      ...about,
      space: space.id,
      ...newLangs({ ...sync.settings, translate: false }, lang),
      slug,
      featured: post.featured,
      visibility: post.unlisted ? 'unlisted' : 'public',
      tags: tagIds(post),
      canonical: /^https?:\/\/\S+$/iu.test(post.canonical) ? post.canonical : '',
      ...(/^https?:\/\/\S+$/iu.test(src) ? { shareImage: src, shareImageAlt: post.cover.alt.slice(0, 1000), shareImageCaption: post.cover.caption.slice(0, 1000), shareImageBy: post.cover.by } : {}),
      publishedAt: post.publishedAt,
      authors: authorIds([...new Set(post.authors ?? [])].filter(Boolean).slice(0, 20)),
      ...(post.archived ? { archivedAt: new Date().toISOString() } : {}),
    }, post.id);
    if (!sync.settings.languages.includes(lang)) sync.set({ languages: [...sync.settings.languages, lang] });
    const { fields, credits } = await put(id, post);
    sync.update('post', id, { ...fields, ...(credits.length ? { credits } : {}) });
    if (credits.length) sync.set({ credits: true });
    taken.add(slug);
    result.posts += 1;
    if (post.live && post.publishedAt) result.live.push(id);
  }
  onStep(posts.length);
  return result;
}
