// The records every browser keeps a copy of. A post's text is not among them:
// each language of it is a Yjs document of its own, named by bodyId().
//
// Fields are flat, because the later write to a field wins and a field must be
// as small as what one person changes at a time. What differs by language is a
// field per language: `title` in the post's own, `title:en` in English.

export interface Credit {
  /** `provider/model`. */
  ai: string;
  /** What it helped with, in the writer's words. */
  note: string;
}

/** Whose picture it is, and where they are found. */
export interface PictureBy { name: string; url: string }

export interface Live {
  release: string;
  at: string;
  url: string | null;
  /** What was sent out, to tell whether anything changed since. */
  fields: Partial<PostFields>;
  bodies: Record<string, number>;
}

export interface PostFields {
  /** The last part of the address, one for every language. */
  slug: string;
  status: 'draft' | 'published';
  /** Unlisted: anyone with the address can read it, no list or search shows it. */
  visibility: 'public' | 'unlisted';
  featured: boolean;
  /** Tag ids, the main one first. */
  tags: string[];
  /** The language it is written in. */
  lang: string;
  credits: Credit[];
  /** The cover: in lists, on shared cards, and on top of the page where the site puts one. */
  shareImage: string;
  shareImageAlt: string;
  shareImageBy: PictureBy | null;
  /** Where this text first appeared, when that is elsewhere. */
  canonical: string;
  noindex: boolean;
  /** Who may answer it. The comments themselves live elsewhere. */
  comments: 'open' | 'verified' | 'closed';
  publishedAt: string | null;
  archivedAt: string | null;
  title: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  [byLanguage: `${ByLanguage}:${string}`]: string;
}

export const BY_LANGUAGE = ['title', 'excerpt', 'seoTitle', 'seoDescription'] as const;
export type ByLanguage = (typeof BY_LANGUAGE)[number];

export interface TagFields {
  slug: string;
  name: string;
  [byLanguage: `name:${string}`]: string;
}

export type ReleaseState =
  /** The site has been told. */
  | 'sent'
  /** The page a reader gets is this one. */
  | 'live'
  /** It should have been there by now. */
  | 'late'
  | 'failed'
  /** A later one took its place before it got there. */
  | 'replaced';

export interface ReleaseFields {
  post: string;
  kind: 'publish' | 'unpublish';
  state: ReleaseState;
  by: string;
  url: string | null;
  error: string | null;
  liveAt: string | null;
}

interface Dated { id: string; createdAt: string; updatedAt: string }
/** An agent that may not publish asks the owner to. */
export interface Asked { by: string; at: string; note: string }
/** What agents changed that the owner has not looked at yet. */
export interface Unread {
  by: string[];
  at: string;
  /** The texts and the fields they touched. */
  bodies: string[];
  fields: string[];
}
export type Post = PostFields & Dated & {
  live: Live | null;
  asked: Asked | null;
  unread: Unread | null;
  /** The agent that began it, or null when the owner did. */
  madeBy: string | null;
};
export type Tag = TagFields & Dated;
export type Release = ReleaseFields & Dated;

export interface Models { post: Post; tag: Tag; release: Release }
export type ModelName = keyof Models;

export const NEW_POST: PostFields = {
  slug: '', status: 'draft', visibility: 'public', featured: false, tags: [], lang: 'zh', credits: [],
  shareImage: '', shareImageAlt: '', shareImageBy: null, canonical: '', noindex: false, comments: 'open', publishedAt: null, archivedAt: null,
  title: '', excerpt: '', seoTitle: '', seoDescription: '',
};

export const ID = /^[A-Za-z0-9_-]{6,64}$/u;
export const LANG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/u;
export const SLUG = /^[\p{Ll}\p{Lo}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{N}]+)*$/u;

/** The document one language of a post is written in. */
export const bodyId = (post: Pick<Post, 'id' | 'lang'>, lang: string) => (lang === post.lang ? post.id : `${post.id}:${lang}`);
export const postOfBody = (body: string) => body.split(':', 1)[0]!;

/** A field in one language. Nothing falls back here; see `said`. */
export const inLang = (post: Post, field: ByLanguage, lang: string): string =>
  (lang === post.lang ? post[field] : post[`${field}:${lang}`]) ?? '';
export const langField = (post: Pick<Post, 'lang'>, field: ByLanguage, lang: string): keyof PostFields =>
  (lang === post.lang ? field : `${field}:${lang}`);

type Check = (value: unknown) => boolean;
const text = (max: number): Check => (value) => typeof value === 'string' && value.length <= max;
const date: Check = (value) => value === null || (typeof value === 'string' && value.length < 40 && !Number.isNaN(Date.parse(value)));
const flag: Check = (value) => typeof value === 'boolean';
const oneOf = (...all: string[]): Check => (value) => all.includes(value as string);
const slug: Check = (value) => value === '' || (text(190)(value) && SLUG.test(value as string));
/** An address on the web or on this server, or nothing. Never `javascript:`. */
const address: Check = (value) => value === '' || (text(2000)(value) && /^(?:https?:\/\/|\/(?!\/))\S+$/iu.test(value as string));

const CHECKS: { post: Record<string, Check>; tag: Record<string, Check> } = {
  post: {
    slug,
    status: oneOf('draft', 'published'),
    visibility: oneOf('public', 'unlisted'),
    featured: flag,
    tags: (value) => Array.isArray(value) && value.length <= 30 && value.every((id) => typeof id === 'string' && ID.test(id)),
    lang: (value) => typeof value === 'string' && LANG.test(value),
    credits: (value) => Array.isArray(value) && value.length <= 20 && value.every((credit) =>
      typeof credit === 'object' && credit !== null && text(200)((credit as Credit).ai) && text(500)((credit as Credit).note)),
    shareImage: address,
    shareImageAlt: text(1000),
    shareImageBy: (value) => value === null || (typeof value === 'object' && text(200)((value as PictureBy).name) && address((value as PictureBy).url)),
    canonical: address,
    noindex: flag,
    comments: oneOf('open', 'verified', 'closed'),
    publishedAt: date,
    archivedAt: date,
    title: text(500),
    excerpt: text(2000),
    seoTitle: text(500),
    seoDescription: text(2000),
  },
  tag: { slug, name: text(80) },
};
const SPLIT = { post: BY_LANGUAGE as readonly string[], tag: ['name'] };

/** What of `input` the record may take, or the name of the first field it may not. */
export function readFields(model: 'post' | 'tag', input: unknown): { fields: Record<string, unknown> } | { bad: string } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { bad: 'fields' };
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const [name, lang] = key.split(':', 2) as [string, string | undefined];
    const known = Object.hasOwn(CHECKS[model], name) && (lang === undefined || (SPLIT[model].includes(name) && LANG.test(lang)));
    if (!known || !CHECKS[model][name]!(value)) return { bad: key };
    fields[key] = value;
  }
  return { fields };
}

/** An address made from a title: the words that can stand in one, joined. */
export const slugify = (title: string) =>
  (title.toLowerCase().normalize('NFKC').match(/[\p{Ll}\p{Lo}\p{N}]+/gu) ?? []).join('-').slice(0, 120).replace(/-+$/u, '');

/** What readers and search engines are told, with the usual stand-ins. */
export function said(post: Post, lang: string, opening = '') {
  const title = inLang(post, 'title', lang) || post.title;
  const excerpt = inLang(post, 'excerpt', lang);
  return {
    title: inLang(post, 'seoTitle', lang) || title,
    description: inLang(post, 'seoDescription', lang) || excerpt || opening,
  };
}

/** The fields a reader can notice. */
export function outward(post: Post): Partial<PostFields> {
  const { id: _i, createdAt: _c, updatedAt: _u, live: _l, asked: _q, unread: _r, madeBy: _m, status: _s, archivedAt: _a, ...fields } = post;
  return fields;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** Whether what is out there is still what is here. */
export function hasNews(post: Post, revisions: Record<string, number>): boolean {
  if (!post.live) return false;
  const now = outward(post) as Record<string, unknown>;
  const then = post.live.fields as Record<string, unknown>;
  if ([...new Set([...Object.keys(now), ...Object.keys(then)])].some((key) => !same(now[key], then[key]))) return true;
  return Object.entries(revisions).some(([body, rev]) => postOfBody(body) === post.id && rev !== (post.live!.bodies[body] ?? 0));
}
