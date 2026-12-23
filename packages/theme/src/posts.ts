// Which posts there are, where they are, and in which order.

import { getCollection, type CollectionEntry } from 'astro:content';

import { blog } from './blog.ts';
import { tongue } from './words.ts';

export type Post = CollectionEntry<'posts'>;
export type Page = CollectionEntry<'pages'>;

const [FIRST] = blog.languages as [string];
export const at = (path: string): string => `${import.meta.env.BASE_URL.replace(/\/$/u, '')}${path}`;
export const homeOf = (lang: string): string => at(lang === FIRST ? '/' : `/${lang}/`);
/** What stands around a text is in its language, when the blog speaks it. */
export const around = (lang: string): string => (blog.languages.includes(lang) ? lang : FIRST);

export const slugOf = ({ id, data }: Post | Page): string => (data.translated ? id.slice(data.lang.length + 1) : id);
export const hrefOf = (post: Post): string => at(`${post.data.translated ? `/${post.data.lang}` : ''}/posts/${slugOf(post)}/`);
export const pageHref = (page: Page): string => at(`${page.data.translated ? `/${page.data.lang}` : ''}/${slugOf(page)}/`);
export const tagHref = (tag: string, lang: string): string => `${homeOf(lang)}tags/${encodeURIComponent(tag)}/`;
export const htmlOf = (post: Post | Page): string => post.rendered?.html ?? '';

export const all = async (): Promise<Post[]> => (await getCollection('posts')).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());

const pick = <One extends Post | Page>(entries: One[], lang: string): One[] => {
  const spoken = new Set(entries.filter(({ data }) => data.lang === lang).map(slugOf));
  // The first language lists every post, another only what can be read in it.
  return entries.filter((entry) => entry.data.lang === lang || (lang === FIRST && !entry.data.translated && !spoken.has(slugOf(entry))));
};
export const listed = async (lang: string): Promise<Post[]> => pick((await all()).filter(({ data }) => !data.unlisted), lang);
export const pagesIn = async (lang: string): Promise<Page[]> => pick((await getCollection('pages')).sort((a, b) => a.data.date.getTime() - b.data.date.getTime()), lang);
export const othersOf = <One extends Post | Page>(post: One, entries: One[]): One[] => entries.filter((other) => other.id !== post.id && slugOf(other) === slugOf(post));

export function tagsOf(posts: Post[], lang?: string) {
  const tags = new Map<string, { slug: string; name: string; posts: Post[] }>();
  for (const post of posts) for (const { slug, name, names } of post.data.tags) {
    const tag = tags.get(slug) ?? { slug, name: (lang && names[lang]) || name, posts: [] };
    tag.posts.push(post);
    tags.set(slug, tag);
  }
  return [...tags.values()].sort((a, b) => b.posts.length - a.posts.length);
}

const part = (date: Date, lang: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tongue(lang), { timeZone: blog.zone, ...options }).format(date);
export const yearOf = (date: Date): string => part(date, 'en', { year: 'numeric' });
export const dayOf = (date: Date, lang: string): string => part(date, lang, { month: 'short', day: 'numeric' });
export const monthOf = (date: Date, lang: string): string => part(date, lang, { year: 'numeric', month: 'long' });
export const dateOf = (date: Date, lang: string): string => part(date, lang, { year: 'numeric', month: 'long', day: 'numeric' });

export function byYear(posts: Post[]): [year: string, posts: Post[]][] {
  const years = new Map<string, Post[]>();
  for (const post of posts) years.set(yearOf(post.data.date), [...years.get(yearOf(post.data.date)) ?? [], post]);
  return [...years];
}
