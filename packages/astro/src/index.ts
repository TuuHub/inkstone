// Posts of an Inkstone as a content collection. Their Markdown goes through the
// site's own renderer, so headings, code and pictures come out as in any other
// post there; blocks stand in between, finished.

import type { AstroGlobal } from 'astro';
import type { Loader } from 'astro/loaders';

import { bodyOf, type Whole } from '../../core/src/server/body.ts';
import { withFootnotes } from '../../text/src/footnotes.ts';
import { following, forAgents, reach, type Post, type Text } from '../../reach.ts';
import { dataOf } from './data.ts';

export { dataOf } from './data.ts';
export type { Fields, Post, Text } from '../../reach.ts';

/**
 * An entry as Markdown, for agents: the answer to give at its address with `.md` at the end. It says whose the post
 * is and where the original stands. 404 when the site gives agents none.
 */
export function markdownOf(entry: { rendered?: { metadata?: Record<string, unknown> } }): Response {
  const page = entry.rendered?.metadata?.inkstone as ReturnType<typeof forAgents> | undefined;
  return page ? new Response(page.body, { headers: page.headers }) : new Response(null, { status: 404 });
}

export interface Options {
  /** Where Inkstone is. */
  url: string;
  /** The site key, from Settings, Sites. */
  key: string;
  /** What a theme wants to know of a post, when `dataOf` does not have it under the right name. */
  data?: (post: Post, text: Text, lang: string) => Record<string, unknown>;
  /** Also translations, each as an entry of its own: `en/summer`. */
  translations?: boolean;
  /** Also posts that are to be in no list. For a site that looks at `unlisted` before it lists one. */
  unlisted?: boolean;
}

export function inkstone({ url, key, data = dataOf, translations = false, unlisted = false }: Options) {
  const { origin, ask } = reach(url, key);

  const loader = (isPage: boolean): Loader => ({
    name: 'inkstone',
    async load({ store, parseData, renderMarkdown, generateDigest, logger, watcher }) {
      let posts: Post[];
      try {
        const response = await ask('posts?parts&clean');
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
        if ((post.visibility === 'page') !== isPage) continue;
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
          const rendered = await renderMarkdown(`---\n---\n\n${body}`);
          store.set({ id, data: parsed, digest, body: text.clean ?? text.markdown, rendered: { ...rendered, metadata: { ...rendered.metadata, inkstone: forAgents(post, lang) } } });
        }
      }
      for (const id of gone) store.delete(id);
    },
  });

  return {
    /** For `defineCollection({ loader })`. */
    posts: (): Loader => loader(false),
    /** Those that are no posts, such as an About, for a collection of their own. */
    pages: (): Loader => loader(true),

    /**
     * For a page at `/draft/[key]/[lang]`: the post as it stands, or an answer
     * to give instead. It keeps to the frame in Inkstone and out of searches.
     */
    async draft(astro: Pick<AstroGlobal, 'params' | 'response'>): Promise<{ post: Post; data: Record<string, unknown>; html: string } | Response> {
      const response = await ask(`drafts/${encodeURIComponent(astro.params.key ?? '')}?paid`);
      if (!response.ok) return new Response('This draft is no longer open', { status: 404 });
      const { post } = await response.json() as { post: Post };
      const lang = astro.params.lang && post.texts[astro.params.lang] ? astro.params.lang : post.lang;
      const text = post.texts[lang]!;
      const { headers } = astro.response;
      headers.set('Cache-Control', 'no-store');
      headers.set('X-Robots-Tag', 'noindex');
      headers.set('Referrer-Policy', 'no-referrer');
      headers.append('Content-Security-Policy', `frame-ancestors ${origin}`);
      return { post, data: data(post, text, lang), html: `${withFootnotes((text.paid ?? text).html)}${following(origin)}` };
    },
  };
}
