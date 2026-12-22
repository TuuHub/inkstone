// Posts of an Inkstone for a site of any make that runs JavaScript when it is
// built or asked: Next.js, SvelteKit, Nuxt, Eleventy. It knows nothing of them,
// so caching stays with the site, which has its own ways.

import { withFootnotes } from '../../../src/server/body.ts';
import { following, reach, type Post } from '../../reach.ts';

export type { Post, Text } from '../../reach.ts';

/** What a list and a page's head want to know. Plain values only, so any cache can hold it. */
export interface Entry {
  slug: string;
  lang: string;
  /** Every language it can be read in. */
  langs: string[];
  title: string;
  /** For search engines and shared links. */
  description: string;
  excerpt: string;
  /** ISO 8601. */
  date: string;
  updated: string;
  tags: { slug: string; name: string }[];
  authors: Post['authors'];
  cover: string;
  coverAlt: string;
  /** For `og:image`: the cover, or a picture that was drawn for it. */
  shareImage: string;
  featured: boolean;
  /** Open to whoever has the address, and in no list. */
  unlisted: boolean;
  /** Search engines are to leave it out, for whichever reason. */
  noindex: boolean;
  canonical: string;
  words: number;
  /** Where readers find it, as set in Inkstone. */
  url: string | null;
}
/** With its text, finished. Which version it is stands in it too, for Inkstone to see when it is live. */
export interface Whole extends Entry { html: string }

export interface Options {
  /** Where Inkstone is. */
  url: string;
  /** The site key, from Settings, Connection. */
  key: string;
}
/** What Inkstone calls about. */
export interface Call { event: 'publish' | 'unpublish' | 'blocks'; release?: string; post?: { id: string; slug: string; url: string | null }; posts?: { id: string; slug: string }[] }

function entryOf(post: Post, lang: string): Entry {
  const text = post.texts[lang]!;
  return {
    slug: post.slug, lang, langs: Object.keys(post.texts),
    title: text.title || text.seo.title, description: text.seo.description, excerpt: text.excerpt,
    date: post.publishedAt, updated: post.updatedAt,
    tags: post.tags.map(({ slug, name, names }) => ({ slug, name: names[lang] || name })), authors: post.authors,
    cover: post.shareImage, coverAlt: post.shareImageAlt, shareImage: text.seo.image ?? '',
    featured: post.featured, unlisted: post.visibility === 'unlisted', noindex: post.noindex || post.visibility === 'unlisted',
    canonical: post.canonical, words: text.words, url: text.url,
  };
}

const bytes = (text: string) => new TextEncoder().encode(text);
const unhex = (hex: string) => Uint8Array.from(hex.match(/../gu) ?? [], (pair) => parseInt(pair, 16));

export function inkstone({ url, key }: Options) {
  const { origin, ask } = reach(url, key);
  return {
    /** Newest first, without their texts. In one language: only those that have it. */
    async posts({ lang, unlisted = false }: { lang?: string; unlisted?: boolean } = {}): Promise<Entry[]> {
      const response = await ask('posts');
      if (!response.ok) throw new Error(`There is no Inkstone at ${origin}`);
      const { posts } = await response.json() as { posts: Post[] };
      return posts.filter((post) => (unlisted || post.visibility !== 'unlisted') && (!lang || post.texts[lang])).map((post) => entryOf(post, lang ?? post.lang));
    },

    /** One by its slug, in the language it was written in unless another is named. Null when there is none. */
    async post(slug: string, lang?: string): Promise<Whole | null> {
      const response = await ask(`posts/${encodeURIComponent(slug)}`);
      if (!response.ok) return null;
      const { post } = await response.json() as { post: Post };
      // The API also knows a post by its id: not an address for readers.
      const text = post.slug === slug ? post.texts[lang ?? post.lang] : undefined;
      return text ? { ...entryOf(post, lang ?? post.lang), html: `${withFootnotes(text.html)}<div hidden data-inkstone-release="${post.release}"></div>` } : null;
    },

    /** For the page set as Draft page in Inkstone: the post as it stands. Null when it is no longer open. */
    async draft(name: string, lang?: string): Promise<Whole | null> {
      const response = await ask(`drafts/${encodeURIComponent(name)}`, { cache: 'no-store' });
      if (!response.ok) return null;
      const { post } = await response.json() as { post: Post };
      const chosen = lang && post.texts[lang] ? lang : post.lang;
      return { ...entryOf(post, chosen), noindex: true, html: `${withFootnotes(post.texts[chosen]!.html)}${following(origin)}` };
    },

    /** Answers the deploy hook: does something when Inkstone says that posts changed, and nothing for anybody else. */
    hook: (changed: (call: Call) => unknown) => async (request: Request): Promise<Response> => {
      const body = await request.text();
      const said = /^sha256=([0-9a-f]{64})$/u.exec(request.headers.get('X-Inkstone-Signature') ?? '')?.[1];
      const known = await crypto.subtle.importKey('raw', bytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
      if (!said || !await crypto.subtle.verify('HMAC', known, unhex(said), bytes(body))) return new Response('Not from Inkstone', { status: 401 });
      await changed(JSON.parse(body) as Call);
      return new Response(null, { status: 204 });
    },
  };
}
