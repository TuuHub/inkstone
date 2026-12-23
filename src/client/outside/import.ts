// Everything another place gives you to take your posts away with, made into
// posts here.

import { MarkdownManager } from '@tiptap/markdown';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { endingOf, nameAt, PAPERS, withName } from '#core/shared/attachments.ts';
import { api } from '../api.ts';
import type { World } from '../library.tsx';
import { asAnswer, fieldsOf, ownKey, whyNotAnswer } from '#core/shared/fields.ts';
import { bodyId, langField, newLangs, SLUG, slugify, type Post, type PostFields, type Space } from '#core/shared/model.ts';
import { builtIns } from '#core/shared/templates.ts';
import { settle, teachMarkdown } from '#core/shared/text/markdown.ts';
import { readHighlights } from '#core/shared/text/marks.ts';
import { bareNodes } from '#core/shared/text/nodes.ts';
import { linkTo } from '#core/shared/text/posts.ts';
import { keepPicture, plain } from '../sync/files.ts';
import { lastIn, notesIn } from '../spaces.tsx';
import { besidesCode, BY_NAME } from './pages.ts';
import type { Incoming, Shelf } from './shelf.ts';
import { readHtml, settleMarkdown, write, type Said } from './text.ts';
import { layOut, type Laid } from './tree.ts';

export { readShelf } from './look.ts';
export type { Shelf } from './shelf.ts';

const HEIC = 'image/heic';
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', heic: HEIC, heif: HEIC, hif: HEIC, svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mov: 'video/quicktime', ...PAPERS };

/** Whether the old site is where somebody says it is: one of its first files has to come. */
export async function answers(shelf: Shelf, home: string): Promise<boolean> {
  if (!shelf.home || [...shelf.files.keys()].some((path) => TYPES[path.split('.').at(-1)!.toLowerCase()])) return true;
  const its = new RegExp(`${shelf.home}/content/(?:images|media)/[^"'\\s?#)]+`, 'gu');
  const some = [...new Set(shelf.posts.flatMap((post) => [post.cover.src, ...(post.html ?? '').match(its) ?? []]).filter((address) => address.startsWith(`${shelf.home}/content/`)))].slice(0, 3);
  if (!some.length) return true;
  const came = await Promise.all(some.map((address) => api.takeMedia(address.replace(shelf.home!, home)).then(() => true, () => false)));
  return came.includes(true);
}

const visibilityOf = (post: Incoming): Post['visibility'] => (post.unlisted ? 'unlisted' : post.page ? 'page' : 'public');

/** What it said under the name of a field this site has, where that will do as an answer. */
export function answersIn({ more = {} }: Pick<Incoming, 'more'>, space: Pick<Space, 'kind' | 'fields'>): Partial<PostFields> {
  const said = new Map(Object.entries(more).map(([key, value]) => [key.toLowerCase().replaceAll('_', '-'), asAnswer(value).trim()]));
  return Object.fromEntries(fieldsOf(space).flatMap((field) => {
    const given = said.get(field.key) ?? '';
    // WordPress and many a file say yes and no in their own ways.
    const answer = field.type === 'switch' ? given.replace(/^(?:1|true|yes)$/iu, 'on').replace(/^(?:0|false|no)$/iu, 'off') : given;
    return answer && !whyNotAnswer(field, answer) ? [[ownKey(field.key), answer]] : [];
  }));
}

export interface Imported { /** Among them `pages`. */ posts: number; pages: number; translations: number; skipped: string[]; /** The addresses of those that could not keep theirs. */ numbered: string[]; live: string[]; /** Files that are still where they were. */ away: number; /** Not for everybody before, so a draft here. */ closed: number }

export async function bringIn(world: World, shelf: Shelf, home: string, space: Space, { fetchFiles, onStep }: { fetchFiles: boolean; onStep: (done: number) => void }): Promise<Imported> {
  const { sync, schema } = world;
  // Before the texts, which are read with the addresses the blocks know. What
  // is here under the same name is somebody's work, and stays.
  for (const block of shelf.blocks ?? []) if (!sync.blocks.some(({ name }) => name === block.name)) sync.createBlock(block);
  const host = world.hostOf(sync.blocks);
  const result: Imported = { posts: 0, pages: 0, translations: 0, skipped: [], numbered: [], live: [], away: 0, closed: 0 };
  const taken = new Set(sync.posts.filter((post) => post.space === space.id).map((post) => post.slug).filter(Boolean));
  const cleanSlug = (post: Incoming) => (SLUG.test(post.slug) ? post.slug : slugify(post.slug || post.title));
  // Pages in different folders can be called the same, and here all lie side by
  // side. The later ones get a number, the same each time the file is brought in,
  // so that they are known again.
  const slugs = new Map<Incoming, string>();
  const own = new Set(shelf.posts.map(cleanSlug));
  const given = new Map<string, Incoming>();
  for (const post of shelf.posts) {
    if (post.translates) continue;
    const slug = cleanSlug(post);
    let free = slug;
    const first = given.get(slug);
    // One that also was at the same address is the same post twice.
    if (slug && first && !(post.address && post.address === first.address)) for (let n = 2; given.has(free) || own.has(free); n += 1) free = `${slug.slice(0, 180).replace(/-+$/u, '')}-${n}`;
    slugs.set(post, free);
    if (free && !given.has(free)) given.set(free, post);
  }
  const settled = (text: string) => (shelf.home ? text.replaceAll(shelf.home, home) : text);
  // Links between posts name the one they lead to, which may be here already.
  const bare = (address: string) => settled(address).replace(/^https?:/u, '').replace(/[?#].*$/u, '').replace(/\/$/u, '');
  const { origin } = world.library;
  const moved = new Map<string, string>();
  const ids = new Map<Incoming, string>();
  const bySlug = new Map<string, string>();
  const named = new Map<string, string>();
  const files: { path: string; id: string }[] = [];
  /** By the id it had where it was. */
  const renamed = new Map<string, string>();
  for (const post of shelf.posts) {
    if (post.translates) continue;
    const slug = space.kind === 'site' ? slugs.get(post)! : cleanSlug(post);
    const same = sync.posts.find((other) => other.id === post.id) ?? sync.posts.find((other) => other.space === space.id && (space.kind === 'site' ? slug && other.slug === slug : other.title === post.title));
    const id = same?.id ?? (slug && space.kind === 'site' ? bySlug.get(slug) : undefined) ?? post.id ?? crypto.randomUUID();
    ids.set(post, id);
    if (slug && !bySlug.has(slug)) bySlug.set(slug, id);
    if (post.file) files.push({ path: [post.folder, post.file].filter(Boolean).join('/').toLowerCase(), id });
    if (post.title && !named.has(post.title.toLowerCase())) named.set(post.title.toLowerCase(), id);
    if (post.id) renamed.set(post.id, id);
    if (post.address && !post.address.includes('?')) moved.set(bare(post.address), linkTo(origin, id));
  }
  /** The post in a file that a link in another file names. */
  const inFile = (name: string, folder = ''): string | undefined => {
    const [to = '', part = ''] = name.split(/#(.*)/su);
    let path = to;
    try { path = decodeURIComponent(to); } catch { /* As it is then. */ }
    const steps: string[] = [];
    for (const step of (path.startsWith('/') ? path : `${folder}/${path}`).split('/')) {
      if (step === '..') steps.pop();
      else if (step && step !== '.') steps.push(step);
    }
    const plain = (text: string) => text.toLowerCase().replace(/\/$/u, '').replace(/\.(?:mdx?|markdown|html?)$/u, '');
    const near = plain(steps.join('/'));
    const far = plain(path).replace(/^(?:\.*\/)+/u, '');
    const last = far.split('/').at(-1)!;
    const ends = (whole: string, end: string) => whole === end || whole.endsWith(`/${end}`);
    const id = far && (files.find((file) => file.path === near || file.path === `${near}/index`)
      ?? files.find((file) => ends(file.path, far) || ends(file.path, `${far}/index`)) ?? files.find((file) => ends(file.path, last)))?.id;
    const found = id || named.get(far) || bySlug.get(last);
    return found && linkTo(origin, found) + (part && !part.startsWith('^') ? `#${slugify(part)}` : '');
  };
  const byName = (text: string, folder?: string) => besidesCode(text, (part) => part.replace(/(?<!!)\[((?:[^\[\]\\\n]|\\.)*)\]\((?:<([^>\n]+)>|([^\s)<]+))\)/gu, (all, said: string, held?: string, plain?: string) => {
    const to = (held ?? plain)!;
    if (to.startsWith(BY_NAME)) { const found = inFile(to.slice(BY_NAME.length), folder); return found ? `[${said}](${found})` : said; }
    if (/^[a-z][\w+.-]*:|^[/#]/iu.test(to) || !/\.(?:mdx?|markdown)(?:#|$)/iu.test(to)) return all;
    const found = inFile(to, folder);
    return found ? `[${said}](${found})` : all;
  }));
  const whole = (text: string) => settled(text)
    .replace(/https?:\/\/[^\s/"'<>()]+\/p\/([\w-]{6,64})/gu, (all, id: string) => (renamed.has(id) ? linkTo(origin, renamed.get(id)!) : all))
    .replace(/(\shref=")([^"]+)"/gu, (all, before: string, address: string) => {
      const to = /^https?:/u.test(address) && moved.get(bare(address));
      return to ? `${before}${to}${address.match(/#.*$/u)?.[0] ?? ''}"` : all;
    });
  const keeps = (shelf.keeps ?? []).map((address) => settled(address).replace(/^https?:/u, ''));
  /** The path of one of the old site's own files, or null for anything else in the world. */
  const ownPath = (address: string) => {
    const at = address.replace(/^https?:/u, '');
    return keeps.some((start) => at.startsWith(start)) ? URL.parse(`https:${at}`)?.pathname ?? null : null;
  };
  let markdown: MarkdownManager | null = null;

  /** A file that came along, put where the text can show it. */
  const kept = new Map<string, Promise<string | null>>();
  // A few at a time: the old site has readers too.
  const lanes = Array.from({ length: 4 }, () => Promise.resolve());
  const bringOver = (address: string): Promise<string | null> => {
    const known = kept.get(address);
    if (known) return known;
    const lane = kept.size % lanes.length;
    const taken = lanes[lane]!.then(() => api.takeMedia(address)).catch(() => { result.away += 1; return null; });
    lanes[lane] = taken.then(() => undefined);
    kept.set(address, taken);
    return taken;
  };
  const place = (address: string, folder = ''): Promise<string | null> => {
    const own = ownPath(address);
    if (own === null && (!shelf.files.size || /^(?:[a-z][\w+.-]*:|\/\/)/iu.test(address))) return Promise.resolve(null);
    let path = own ?? address.split(/[?#]/u)[0]!;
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
    const found = own !== null ? [...shelf.files.keys()].find((key) => near === key || near.endsWith(`/${key}`) || key.endsWith(`/${near}`)) : [near, ...[...shelf.files.keys()].filter((key) => key.endsWith(`/${near}`)), ...[...shelf.files.keys()].filter((key) => key.split('/').at(-1) === name)].find((key) => shelf.files.has(key));
    const type = TYPES[found?.split('.').at(-1)?.toLowerCase() ?? ''];
    if (own !== null && (!found || !type)) return fetchFiles ? bringOver(address) : Promise.resolve(null);
    if (!found || !type) return Promise.resolve(null);
    if (!kept.has(found)) kept.set(found, (type === HEIC ? keepPicture(new File([shelf.files.get(found)!], found, { type })) : plain(new Blob([shelf.files.get(found)!], { type })).then((file) => api.keepMedia(file))).catch(() => null));
    return kept.get(found)!;
  };

  const placed = async (node: ProseMirrorNode, folder?: string): Promise<ProseMirrorNode> => {
    const addresses = new Set<string>();
    const each = (attrs: Record<string, unknown>, change?: Map<string, string>): Record<string, unknown> => Object.fromEntries(Object.entries(attrs).map(([key, value]) => {
      if (key === 'pictures') return [key, (value as Record<string, unknown>[]).map((picture) => each(picture, change))];
      if (!['src', 'poster', 'cover', 'url', 'href', 'icon', 'image'].includes(key) || typeof value !== 'string' || !value) return [key, value];
      addresses.add(value);
      return [key, change?.get(value) ?? value];
    }));
    /** A link in a line leads to a file of theirs, or to a page, which stays where it is. */
    const linked = (marks: readonly { type: string; attrs?: Record<string, unknown> }[], to?: Map<string, string>) => marks.map((mark) => {
      const href = mark.type === 'link' ? String(mark.attrs?.href ?? '') : '';
      if (!PAPERS[endingOf(nameAt(href))]) return mark;
      addresses.add(href);
      return to?.has(href) ? { ...mark, attrs: { ...mark.attrs, href: withName(to.get(href)!, nameAt(href)) } } : mark;
    });
    node.descendants((child) => { each(child.attrs); linked(child.marks.map((mark) => mark.toJSON() as { type: string })); });
    const change = new Map<string, string>();
    await Promise.all([...addresses].map(async (address) => { const to = await place(address, folder); if (to) change.set(address, to); }));
    if (!change.size) return node;
    const walk = (json: Record<string, unknown>): Record<string, unknown> => ({
      ...json,
      ...(json.attrs ? { attrs: each(json.attrs as Record<string, unknown>, change) } : {}),
      ...(json.marks ? { marks: linked(json.marks as { type: string }[], change) } : {}),
      ...(json.content ? { content: (json.content as Record<string, unknown>[]).map(walk) } : {}),
    });
    return ProseMirrorNode.fromJSON(schema, walk(node.toJSON() as Record<string, unknown>));
  };

  const read = (post: Incoming): Said & { node: ProseMirrorNode } => {
    if (post.markdown === undefined) return readHtml(whole(post.html ?? ''), schema, host.grammar);
    if (!markdown) {
      markdown = new MarkdownManager({ extensions: bareNodes(host.songSources), markedOptions: { gfm: true, breaks: true } });
      teachMarkdown(markdown.instance);
      readHighlights(markdown.instance);
    }
    const content = settleMarkdown(settle(markdown.parse(byName(whole(post.markdown), post.folder)).content ?? [], host.songSources), schema, host.grammar);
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
    if (song && !sync.settings.music) sync.set({ music: true }, true);
    return said;
  };

  const tagId = (tag: { name: string; slug: string }) => sync.tags.find((known) => (tag.slug && known.slug === tag.slug) || known.name === tag.name)?.id
    ?? sync.createTag({ name: tag.name.slice(0, 80), slug: SLUG.test(tag.slug) ? tag.slug : slugify(tag.name) });
  const authorIds = (names: string[]) => names.map((name) => {
    const known = sync.settings.authors.find((author) => author.name === name);
    if (known) return known.id;
    const id = crypto.randomUUID();
    const { url = '', avatar = '', bio = '' } = shelf.people?.find((person) => person.name === name) ?? {};
    sync.set({ authors: [...sync.settings.authors, { id, name: name.slice(0, 80), url: /^https?:/iu.test(url) ? url : '', avatar: faces.get(name) ?? settled(avatar), bio: bio.slice(0, 500) }] }, true);
    return id;
  });
  const tagIds = (post: Incoming) => [...new Set(post.tags.filter((tag) => tag.name).map(tagId))].slice(0, 30);

  /** One that began as a template that did not come along follows nothing. */
  const rules = ({ sheet, numbering, facts, template }: Incoming): Partial<PostFields> => ({
    ...(sheet ? { sheet } : {}), ...(numbering ? { numbering } : {}), ...(facts ? { facts } : {}),
    ...(template && (builtIns('en').some(({ id }) => id === template) || sync.posts.some(({ id, keptAs }) => id === template && keptAs === 'template')) ? { follows: template } : {}),
  });

  const faces = new Map<string, string>();
  if (space.kind === 'site') for (const { name, avatar } of shelf.people ?? []) {
    const kept = avatar && !sync.settings.authors.some((author) => author.name === name) ? await place(settled(avatar)) : null;
    if (kept) faces.set(name, kept);
  }

  // What was kept to be used again is so here too, in the same space and in no list of it.
  for (const post of shelf.posts) {
    if (!post.keptAs || post.translates) continue;
    if (sync.posts.some(({ id }) => id === post.id)) { result.skipped.push(post.title); continue; }
    const id = sync.createPost({ keptAs: post.keptAs, space: space.id, title: post.title.slice(0, 500), excerpt: post.excerpt.slice(0, 2000), lang: post.lang ?? sync.settings.languages[0]!, langs: [], tags: tagIds(post), ...rules(post) }, ids.get(post));
    await put(id, post);
    result.posts += 1;
  }

  if (space.kind === 'notes') {
    const laidAt = new Map<Laid, string>();
    // Brought in twice, a note stays one. Two of the same name in one go are two.
    const old = new Set(sync.posts.map(({ id }) => id));
    const laid = layOut(shelf.posts.filter((post) => !post.translates && !post.keptAs));
    for (const [index, entry] of laid.entries()) {
      onStep(Math.min(index, shelf.posts.length));
      const { post, title } = entry;
      const under = entry.under ? laidAt.get(entry.under)! : '';
      const there = sync.posts.find((other) => other.id === post?.id && other.space === space.id) ?? notesIn(sync.posts, space.id, under).find((other) => old.has(other.id) && other.title === title);
      if (there) {
        laidAt.set(entry, there.id);
        if (post) result.skipped.push(title);
        continue;
      }
      const lang = post?.lang ?? sync.settings.languages[0]!;
      const id = sync.createPost({
        space: space.id, under, order: lastIn(world, space.id, under), title: title.slice(0, 500), lang, langs: [],
        ...(post ? { excerpt: post.excerpt.slice(0, 2000), tags: tagIds(post), ...rules(post), ...(post.archived ? { archivedAt: new Date().toISOString() } : {}) } : {}),
      }, !post || sync.posts.some((other) => other.id === ids.get(post)) ? undefined : ids.get(post));
      laidAt.set(entry, id);
      if (!post) continue;
      await put(id, post);
      result.posts += 1;
    }
    onStep(shelf.posts.length);
    return result;
  }

  // The originals first, so that a translation finds the post it belongs to.
  const posts = shelf.posts.filter((post) => !post.keptAs).sort((a, b) => Number(Boolean(a.translates)) - Number(Boolean(b.translates)));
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
      }, true);
      if (!sync.settings.languages.includes(code)) sync.set({ languages: [...sync.settings.languages, code] }, true);
      result.translations += 1;
      continue;
    }

    const slug = slugs.get(post)!;
    if ((post.id && sync.posts.some((entry) => entry.id === post.id)) || (slug && taken.has(slug))) {
      result.skipped.push(post.title);
      continue;
    }
    const src = await place(settled(post.cover.src), post.folder) ?? settled(post.cover.src);
    const lang = post.lang ?? sync.settings.languages[0]!;
    const id = sync.createPost({
      ...about,
      space: space.id,
      ...newLangs({ ...sync.settings, translate: false }, lang),
      slug,
      featured: post.featured,
      visibility: visibilityOf(post),
      ...answersIn(post, space),
      tags: tagIds(post),
      canonical: /^https?:\/\/\S+$/iu.test(post.canonical) ? post.canonical : '',
      ...(/^https?:\/\/\S+$/iu.test(src) ? { shareImage: src, shareImageAlt: post.cover.alt.slice(0, 1000), shareImageCaption: post.cover.caption.slice(0, 1000), shareImageBy: post.cover.by } : {}),
      publishedAt: post.publishedAt,
      authors: authorIds([...new Set(post.authors ?? [])].filter(Boolean).slice(0, 20)),
      ...(post.archived ? { archivedAt: new Date().toISOString() } : {}),
      ...rules(post),
      ...(post.stage ? { stage: post.stage } : {}), ...(post.deferred ? { deferred: post.deferred } : {}),
    }, ids.get(post));
    if (!sync.settings.languages.includes(lang)) sync.set({ languages: [...sync.settings.languages, lang] }, true);
    const { fields, credits } = await put(id, post);
    sync.update('post', id, { ...fields, ...(credits.length ? { credits } : {}) }, true);
    if (credits.length) sync.set({ credits: true }, true);
    taken.add(slug);
    if (slug !== cleanSlug(post)) result.numbered.push(slug);
    result.posts += 1;
    if (post.page) result.pages += 1;
    if (post.live && post.publishedAt) result.live.push(id);
    if (post.closed) result.closed += 1;
  }
  onStep(posts.length);
  return result;
}
