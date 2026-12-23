import rss from '@astrojs/rss';
import type { APIContext } from 'astro';

import { blog } from './blog.ts';
import { hrefOf, htmlOf, listed } from './posts.ts';
import { bodyOf, plainOf } from './text.ts';
import { tongue } from './words.ts';

export const feed = async ({ site }: APIContext, lang: string) => rss({
  title: blog.name,
  description: blog.line[lang] ?? blog.name,
  site: site!,
  customData: `<language>${tongue(lang)}</language>`,
  items: (await listed(lang)).slice(0, 50).map((post) => ({
    title: post.data.title,
    link: hrefOf(post),
    pubDate: post.data.date,
    description: post.data.summary,
    categories: post.data.tags.map(({ name }) => name),
    content: (post.data.plain || bodyOf(htmlOf(post))).replace(/(src|href)="\//gu, `$1="${site!.origin}/`),
  })),
});

/** What the search goes through: only asked for when somebody searches. */
export const words = async (lang: string) => Response.json((await listed(lang)).map((post) => ({
  href: hrefOf(post), title: post.data.title, lang: tongue(post.data.lang), date: post.data.date.toISOString().slice(0, 10),
  tags: post.data.tags.map(({ name }) => name), text: plainOf(bodyOf(htmlOf(post))),
})));
