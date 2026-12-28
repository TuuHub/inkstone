// Posts of an Inkstone for a site of any make that runs JavaScript when it is
// built or asked: Next.js, SvelteKit, Nuxt, Eleventy. It knows nothing of them,
// so caching stays with the site, which has its own ways.

import { withFootnotes } from '../../text/src/footnotes.ts';
import { following, forAgents, reach, type Fields, type Heading, type Post } from '../../reach.ts';

export type { Fields, Heading, Post, Text } from '../../reach.ts';

/** What a list and a page's head want to know. Plain values only, so any cache can hold it. */
export interface Entry {
  slug: string;
  /** The slugs it had before. They are to lead to this one. */
  former: string[];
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
  /** `image`: the picture behind its name, or empty. */
  tags: { slug: string; name: string; image: string; imageBy: Post['shareImageBy'] }[];
  authors: Post['authors'];
  cover: string;
  coverAlt: string;
  /** For `og:image`: the cover, or a picture that was drawn for it. */
  shareImage: string;
  featured: boolean;
  /** Who may read all of it: everybody, whoever signed up, or whoever pays. */
  access: 'public' | 'members' | 'paid';
  /** Open to whoever has the address, and in no list. */
  unlisted: boolean;
  /** No post but a page, such as an About. */
  page: boolean;
  /** Search engines are to leave it out, for whichever reason. */
  noindex: boolean;
  canonical: string;
  words: number;
  /** The text read out by a machine, which readers have to be told. Null when there is no reading, or when it is only for those with access. */
  audio: { url: string; seconds: number; parts: { from: number; to: number; begins: string }[] } | null;
  /** Where readers find it, as set in Inkstone. */
  url: string | null;
  /** What your site asks of its posts: the fields set in Inkstone, by their names. */
  fields: Fields;
}
/** With its text, finished: up to the paywall, if it has one. Which version it is stands in it too, for Inkstone to see when it is live. */
export interface Whole extends Entry {
  html: string;
  /** Those in the text, in order, for its contents: `#id` leads to one. */
  headings: Heading[];
}

export interface Options {
  /** Where Inkstone is. */
  url: string;
  /** The site key, from Settings, Sites. */
  key: string;
}
/** What Inkstone calls about. */
export interface Call { event: 'publish' | 'unpublish' | 'blocks' | 'speech' | 'tags'; release?: string; post?: { id: string; slug: string; url: string | null }; posts?: { id: string; slug: string }[] }

function entryOf(post: Post, lang: string): Entry {
  const text = post.texts[lang]!;
  return {
    slug: post.slug, former: post.former ?? [], lang, langs: Object.keys(post.texts),
    title: text.title || text.seo.title, description: text.seo.description, excerpt: text.excerpt,
    date: post.publishedAt, updated: post.updatedAt,
    tags: post.tags.map(({ slug, name, names, image = '', imageBy = null }) => ({ slug, name: names[lang] || name, image, imageBy })), authors: post.authors,
    cover: post.shareImage, coverAlt: post.shareImageAlt, shareImage: text.seo.image ?? '',
    featured: post.featured, access: post.access ?? 'public', unlisted: post.visibility === 'unlisted', page: post.visibility === 'page', noindex: post.noindex || post.visibility === 'unlisted',
    canonical: post.canonical, words: text.words, audio: text.audio ?? null, url: text.url, fields: post.fields ?? {},
  };
}

const bytes = (text: string) => new TextEncoder().encode(text);
const unhex = (hex: string) => Uint8Array.from(hex.match(/../gu) ?? [], (pair) => parseInt(pair, 16));

export function inkstone({ url, key }: Options) {
  const { origin, ask } = reach(url, key);
  const all = async (lang: string | undefined, ...kinds: Post['visibility'][]): Promise<Entry[]> => {
    const response = await ask('posts');
    if (!response.ok) throw new Error(`There is no Inkstone at ${origin}`);
    const { posts } = await response.json() as { posts: Post[] };
    return posts.filter((post) => kinds.includes(post.visibility) && (!lang || post.texts[lang])).map((post) => entryOf(post, lang ?? post.lang));
  };
  return {
    /** Newest first, without their texts. In one language: only those that have it. */
    posts: ({ lang, unlisted = false }: { lang?: string; unlisted?: boolean } = {}): Promise<Entry[]> => (unlisted ? all(lang, 'public', 'unlisted') : all(lang, 'public')),

    /** Those that are no posts, such as an About. */
    pages: ({ lang }: { lang?: string } = {}): Promise<Entry[]> => all(lang, 'page'),

    /**
     * One by its slug, in the language it was written in unless another is named. Null when there is none.
     * Asked for by a slug it had before, it comes with the one it has now: send the reader there.
     * `paid`: all of it, also what is behind a paywall. Only for a reader you know to have access.
     */
    async post(slug: string, lang?: string, { paid = false }: { paid?: boolean } = {}): Promise<Whole | null> {
      const response = await ask(`posts/${encodeURIComponent(slug)}${paid ? '?paid' : ''}`);
      if (!response.ok) return null;
      const { post } = await response.json() as { post: Post };
      // The API also knows a post by its id: not an address for readers.
      const text = post.slug === slug || post.former?.includes(slug) ? post.texts[lang ?? post.lang] : undefined;
      const words = text?.paid ?? text;
      return words ? { ...entryOf(post, lang ?? post.lang), audio: words.audio ?? null, headings: words.headings ?? [], html: `${withFootnotes(words.html)}<div hidden data-inkstone-release="${post.release}"></div>` } : null;
    },

    /**
     * One as Markdown, for agents: the answer to give at its address with `.md` at the end. It says whose the post
     * is and where the original stands. 404 when there is none, or when the site gives agents none.
     */
    async markdown(slug: string, lang?: string): Promise<Response> {
      const response = await ask(`posts/${encodeURIComponent(slug)}?clean`);
      const { post = null } = response.ok ? await response.json() as { post: Post } : {};
      const page = post && (post.slug === slug || post.former?.includes(slug)) ? forAgents(post, lang) : null;
      return page ? new Response(page.body, { headers: page.headers }) : new Response(null, { status: 404 });
    },

    /** For the page set as Draft page in Inkstone: the post as it stands. Null when it is no longer open. */
    async draft(name: string, lang?: string): Promise<Whole | null> {
      const response = await ask(`drafts/${encodeURIComponent(name)}?paid`, { cache: 'no-store' });
      if (!response.ok) return null;
      const { post } = await response.json() as { post: Post };
      const chosen = lang && post.texts[lang] ? lang : post.lang;
      const words = post.texts[chosen]!.paid ?? post.texts[chosen]!;
      return { ...entryOf(post, chosen), noindex: true, headings: words.headings ?? [], html: `${withFootnotes(words.html)}${following(origin)}` };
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
