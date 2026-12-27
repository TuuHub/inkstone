import { defineCollection } from 'astro:content';
import { glob, type Loader } from 'astro/loaders';
import { z } from 'astro/zod';
import { inkstone, type Post, type Text } from '@tuuhub/inkstone/astro';

import { blog } from './blog.ts';

const { INKSTONE_URL: url, INKSTONE_KEY: key } = import.meta.env;

/** What the theme wants to know of a post. */
const data = (post: Post, text: Text, lang: string) => ({
  title: text.title,
  summary: text.excerpt || text.seo.description,
  date: post.publishedAt,
  updated: post.updatedAt,
  lang,
  translated: lang !== post.lang,
  tags: post.tags.map(({ slug, name, names }) => ({ slug, name: names[lang] || name, names })),
  authors: post.authors.map(({ name, url: link }) => ({ name, link })),
  cover: post.shareImage,
  coverAlt: post.shareImageAlt,
  coverLine: post.shareImageCaption,
  coverBy: post.shareImageBy,
  image: text.seo.image,
  heading: text.seo.title,
  former: post.former,
  // Not said by the package that is out.
  access: (post as Post & { access?: 'public' | 'members' | 'paid' }).access ?? 'public',
  unlisted: post.visibility === 'unlisted',
  noindex: post.noindex,
  canonical: post.canonical,
  // For feeds: without styles and scripts.
  plain: (text as Text & { parts?: { plain: string }[] }).parts?.map(({ plain }) => plain).join(''),
});

const ink = url ? inkstone({ url, key: key ?? '', data, translations: true, unlisted: true }) : null;
/** Until there is an Inkstone, there is something to look at. */
const examples = (pattern: string[]): Loader => glob({ base: `./src/examples/${blog.kind}`, pattern, generateId: ({ entry }) => entry.replace(/\.md$/u, '') });

const schema = z.object({
  title: z.string(),
  summary: z.string().default(''),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  lang: z.string(),
  translated: z.boolean().default(false),
  tags: z.array(z.object({ slug: z.string(), name: z.string(), names: z.record(z.string(), z.string()).default({}) })).default([]),
  authors: z.array(z.object({ name: z.string(), link: z.string().default('') })).default([]),
  cover: z.string().optional(),
  coverAlt: z.string().default(''),
  coverLine: z.string().default(''),
  coverBy: z.object({ name: z.string(), url: z.string() }).nullish(),
  image: z.string().optional(),
  heading: z.string().optional(),
  former: z.array(z.string()).default([]),
  /** Who may read all of it. What is here is only the beginning where that is not everybody. */
  access: z.enum(['public', 'members', 'paid']).default('public'),
  unlisted: z.boolean().default(false),
  noindex: z.boolean().default(false),
  canonical: z.string().optional(),
  plain: z.string().optional(),
});

export const collections = {
  posts: defineCollection({ loader: ink?.posts() ?? examples(['**/*.md', '!**/about.md']), schema }),
  pages: defineCollection({ loader: ink?.pages() ?? examples(['**/about.md']), schema }),
};
