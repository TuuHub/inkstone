// Posts of an Inkstone as a content collection. Their Markdown goes through the
// site's own renderer, so headings, code and pictures come out as in any other
// post there; blocks stand in between, finished.

import type { AstroGlobal } from 'astro';
import type { Loader } from 'astro/loaders';

import { bodyOf, withFootnotes, type Whole } from '../../../src/server/body.ts';

/** A post in one language. */
export interface Text {
  title: string;
  excerpt: string;
  /** For the page's head. `image` is the cover, or one that was drawn. */
  seo: { title: string; description: string; image?: string };
  html: string;
  markdown: string;
  words: number;
  /** Where readers find it, as set in Inkstone. */
  url: string | null;
}
export interface Post {
  release: string;
  id: string;
  slug: string;
  visibility: 'public' | 'unlisted';
  featured: boolean;
  authors: { name: string; url: string; avatar: string; bio: string }[];
  tags: { slug: string; name: string; names: Record<string, string> }[];
  shareImage: string;
  shareImageAlt: string;
  shareImageCaption: string;
  shareImageBy: { name: string; url: string } | null;
  canonical: string;
  noindex: boolean;
  comments: string;
  publishedAt: string;
  updatedAt: string;
  /** The language it was written in. */
  lang: string;
  texts: Record<string, Text>;
}

export interface Options {
  /** Where Inkstone is. */
  url: string;
  /** The site key, from Settings, Connection. */
  key: string;
  /** What a theme wants to know of a post, when `dataOf` does not have it under the right name. */
  data?: (post: Post, text: Text, lang: string) => Record<string, unknown>;
  /** Also translations, each as an entry of its own: `en/summer`. */
  translations?: boolean;
  /** Also posts that are to be in no list. For a site that looks at `unlisted` before it lists one. */
  unlisted?: boolean;
}

/** Under the names that most themes know. */
export function dataOf(post: Post, text: Text, lang: string): Record<string, unknown> {
  const [date, updated] = [new Date(post.publishedAt), new Date(post.updatedAt)];
  const cover = post.shareImage || undefined;
  const all = {
    title: text.title || text.seo.title, description: text.seo.description, excerpt: text.excerpt || undefined, lang, slug: post.slug,
    date, pubDate: date, updatedDate: updated,
    tags: post.tags.map(({ name, names }) => names[lang] || name), authors: post.authors.map(({ name }) => name), author: post.authors[0]?.name,
    cover, coverAlt: cover && post.shareImageAlt, heroImage: cover, shareImage: text.seo.image || undefined,
    featured: post.featured, unlisted: post.visibility === 'unlisted', noindex: post.noindex, canonical: post.canonical || undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));
}

export function inkstone({ url, key, data = dataOf, translations = false, unlisted = false }: Options) {
  const { href, origin } = new URL(url.endsWith('/') ? url : `${url}/`);
  const ask = async (path: string): Promise<Response> => {
    const response = await fetch(new URL(`api/site/${path}`, href), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
    if (response.status === 401) throw new Error('Inkstone does not know this site key');
    if (!response.ok && response.status !== 404) throw new Error(`Inkstone answered ${response.status}`);
    return response;
  };

  return {
    /** For `defineCollection({ loader })`. */
    posts: (): Loader => ({
      name: 'inkstone',
      async load({ store, parseData, renderMarkdown, generateDigest, logger, watcher }) {
        let posts: Post[];
        try {
          const response = await ask('posts?parts');
          if (!response.ok) throw new Error(`There is no Inkstone at ${origin}`);
          ({ posts } = await response.json() as { posts: Post[] });
        } catch (error) {
          // While somebody works on the site, what was there last time will do. A build without the posts must not go out.
          if (!watcher) throw error;
          logger.warn(`${(error as Error).message}. The posts are those of last time.`);
          return;
        }
        const gone = new Set(store.keys());
        for (const post of posts) {
          if (post.visibility === 'unlisted' && !unlisted) { logger.warn(`"${post.slug}" is unlisted and left out: see the option unlisted.`); continue; }
          for (const [lang, text] of Object.entries(post.texts)) {
            if (lang !== post.lang && !translations) continue;
            const id = lang === post.lang ? post.slug : `${lang}/${post.slug}`;
            gone.delete(id);
            const digest = generateDigest(JSON.stringify([post, text]));
            const parsed = await parseData({ id, data: data(post, text, lang) });
            if (store.get(id)?.digest === digest && JSON.stringify(store.get(id)!.data) === JSON.stringify(parsed)) continue;
            const { styles, parts } = text as Text & Whole;
            const body = bodyOf({ styles, parts, release: post.release }, { html: 'bare', footnotes: 'own' });
            // Two lines of nothing on top, so that a rule at the start of a text is not taken for them.
            store.set({ id, data: parsed, digest, body: text.markdown, rendered: await renderMarkdown(`---\n---\n\n${body}`) });
          }
        }
        for (const id of gone) store.delete(id);
      },
    }),

    /**
     * For a page at `/draft/[key]/[lang]`: the post as it stands, or an answer
     * to give instead. It keeps to the frame in Inkstone and out of searches.
     */
    async draft(astro: Pick<AstroGlobal, 'params' | 'response'>): Promise<{ post: Post; data: Record<string, unknown>; html: string } | Response> {
      const response = await ask(`drafts/${encodeURIComponent(astro.params.key ?? '')}`);
      if (!response.ok) return new Response('This draft is no longer open', { status: 404 });
      const { post } = await response.json() as { post: Post };
      const lang = astro.params.lang && post.texts[astro.params.lang] ? astro.params.lang : post.lang;
      const text = post.texts[lang]!;
      const { headers } = astro.response;
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Robots-Tag', 'noindex');
      headers.set('Referrer-Policy', 'no-referrer');
      headers.append('Content-Security-Policy', `frame-ancestors ${origin}`);
      const follow = `addEventListener('message',(event)=>{if(event.origin===${JSON.stringify(origin)}&&event.data==='inkstone:changed')location.reload()});parent.postMessage('inkstone:ready',${JSON.stringify(origin)})`;
      return { post, data: data(post, text, lang), html: `${withFootnotes(text.html)}<script>${follow}</script>` };
    },
  };
}
