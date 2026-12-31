// What every package for a site begins with: the shape of a post as Inkstone
// gives it, and how to ask for one. Bundled into each of them,
// and like them under the MIT licence in their folders.

import { documentOf, headersOf } from './markdown/src/page.ts';

/** Words as they are, a number as a number, a switch as yes or no, a list as a list. */
export type Fields = Record<string, string | number | boolean | string[]>;

export interface Heading { id: string; level: number; text: string }

/** A post in one language. Where it has a paywall, these words are only those before it. */
export interface Text {
  title: string;
  excerpt: string;
  /** For the page's head. `image` is the cover, or one that was drawn. */
  seo: { title: string; description: string; image?: string };
  html: string;
  /** Those in the text, in order, for its contents: `#id` leads to one. */
  headings?: Heading[];
  /** As it is written in Inkstone, with its own signs for blocks. */
  markdown: string;
  /** Markdown that needs nothing else to be understood, for agents. Only when asked for, and unless the site wants none. */
  clean?: string;
  words: number;
  /** The text read out by a machine, which readers have to be told. */
  audio?: { url: string; seconds: number; parts: { from: number; to: number; begins: string }[] };
  /** Where readers find it, as set in Inkstone. */
  url: string | null;
  /** All of it, for whoever may read that. Only when asked for, and where there is a paywall. */
  paid?: Pick<Text, 'html' | 'headings' | 'markdown' | 'clean' | 'audio'>;
}
export interface Post {
  release: string;
  id: string;
  slug: string;
  /** The addresses it had before. They are to lead to this one. */
  former?: string[];
  /** `page`: for everybody, but no post, such as an About. */
  visibility: 'public' | 'page' | 'unlisted';
  /** Who may read all of it. `members`: whoever signed up, `paid`: whoever pays. An Inkstone from before there were paywalls does not say. */
  access?: 'public' | 'members' | 'paid';
  featured: boolean;
  authors: { name: string; url: string; avatar: string; bio: string }[];
  tags: { slug: string; name: string; names: Record<string, string>; /** The picture behind its name, whole, or empty. */ image?: string; imageBy?: { name: string; url: string } | null }[];
  shareImage: string;
  shareImageAlt: string;
  shareImageCaption: string;
  /** The same with its links, as HTML. */
  shareImageCaptionHtml?: string;
  shareImageBy: { name: string; url: string } | null;
  canonical: string;
  noindex: boolean;
  comments: string;
  publishedAt: string;
  updatedAt: string;
  /** The language it was written in. */
  lang: string;
  texts: Record<string, Text>;
  /** What the site asks of its posts, by the names given in Inkstone. */
  fields?: Fields;
}

/** What the page of a post for agents needs to know. */
type Told = Pick<Post, 'authors' | 'tags' | 'publishedAt' | 'updatedAt' | 'visibility' | 'access' | 'noindex' | 'canonical' | 'shareImage' | 'shareImageAlt' | 'shareImageCaption' | 'shareImageBy' | 'lang'> & { texts: Record<string, Pick<Text, 'title' | 'excerpt' | 'seo' | 'url' | 'clean'>> };

/** A post as one page of Markdown, with whose it is and where from, and the headers that go with it. Null when there is none for agents. */
export function forAgents(post: Told, lang = post.lang): { body: string; headers: Record<string, string> } | null {
  const text = Object.hasOwn(post.texts, lang) ? post.texts[lang]! : null;
  if (text?.clean === undefined) return null;
  const isPage = post.visibility === 'page';
  const url = post.canonical || text.url;
  const body = documentOf({
    title: text.title || text.seo.title, description: text.excerpt || undefined, lang, url, access: post.access,
    // Who wrote an About and when is no news.
    ...(isPage ? {} : { authors: post.authors, published: post.publishedAt, updated: post.updatedAt }),
    others: Object.entries(post.texts).flatMap(([other, { url: at }]) => (other !== lang && at ? [{ lang: other, url: at }] : [])),
    tags: post.tags.map(({ name, names }) => names[lang] || name),
    cover: post.shareImage ? { src: post.shareImage, alt: post.shareImageAlt, caption: [post.shareImageCaption, post.shareImageBy?.name].filter(Boolean).join(' · ') } : null,
  }, text.clean);
  return { body, headers: headersOf(body, { url, isHidden: post.noindex || post.visibility === 'unlisted' }) };
}

/** Asks the site API. Not being there is an answer, anything else that went wrong is not. */
export function reach(url: string, key: string) {
  const { href, origin } = new URL(url.endsWith('/') ? url : `${url}/`);
  return {
    origin,
    ask: async (path: string, init?: RequestInit): Promise<Response> => {
      const response = await fetch(new URL(`api/site/${path}`, href), { ...init, headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
      if (response.status === 401) throw new Error('Inkstone does not know this site key');
      if (!response.ok && response.status !== 404) throw new Error(`Inkstone answered ${response.status}`);
      return response;
    },
  };
}

/** Keeps a draft in Inkstone's frame up with what is being written. */
export const following = (origin: string): string =>
  `<script data-origin="${encodeURIComponent(origin)}">((origin)=>{addEventListener('message',(event)=>{if(event.origin===origin&&event.data==='inkstone:changed')location.reload()});parent.postMessage('inkstone:ready',origin)})(decodeURIComponent(document.currentScript.dataset.origin))</script>`;
