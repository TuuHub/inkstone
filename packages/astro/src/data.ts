// What a theme is told of a post. It needs nothing of Astro's.

import type { Post, Text } from '../../reach.ts';

/** Under the names that most themes know. */
export function dataOf(post: Post, text: Text, lang: string): Record<string, unknown> {
  const [date, updated] = [new Date(post.publishedAt), new Date(post.updatedAt)];
  const cover = post.shareImage || undefined;
  const all = {
    // The site's own go by their names, except where one of these has it.
    ...post.fields,
    title: text.title || text.seo.title, description: text.seo.description, excerpt: text.excerpt || undefined, lang, slug: post.slug, former: post.former?.length ? post.former : undefined,
    date, pubDate: date, updatedDate: updated,
    tags: post.tags.map(({ name, names }) => names[lang] || name), authors: post.authors.map(({ name }) => name), author: post.authors[0]?.name,
    cover, coverAlt: cover && post.shareImageAlt, heroImage: cover, shareImage: text.seo.image || undefined,
    featured: post.featured, access: post.access === 'public' ? undefined : post.access, unlisted: post.visibility === 'unlisted', noindex: post.noindex, canonical: post.canonical || undefined,
  };
  return Object.fromEntries(Object.entries(all).filter(([, value]) => value !== undefined));
}
