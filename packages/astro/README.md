# @tuuhub/inkstone/astro

Posts written in [Inkstone](https://github.com/TuuHub/inkstone), as a content
collection of an Astro site. For Astro 6 and later.

```sh
npm install @tuuhub/inkstone
```

Put the site key, from Settings, Sites in Inkstone, into `.env` as
`INKSTONE_KEY`, and where the site is built. Then say where Inkstone is:

```ts
// src/inkstone.ts
import { inkstone } from '@tuuhub/inkstone/astro';

export const ink = inkstone({
  url: 'https://your-inkstone',
  key: import.meta.env.INKSTONE_KEY,
});
```

and let the collection come from there:

```ts
// src/content.config.ts
import { defineCollection } from 'astro:content';
import { ink } from './inkstone';

const blog = defineCollection({ loader: ink.posts(), schema: /* as it was */ });
export const collections = { blog };
```

That is all. An entry's id is the post's slug. Its text goes through the site's
own Markdown, so headings, code and pictures look like those of any other post;
blocks stand in between, finished. Give the deploy hook of your host to Inkstone,
and it builds the site when a post goes out and watches until it is live.

A build that cannot reach Inkstone fails, so that no site goes out without its
posts. While you work on the site, it goes on with those of last time.

## What a theme gets

`title` `description` `excerpt` `date` `pubDate` `updatedDate` `tags` `author`
`authors` `cover` `coverAlt` `heroImage` `shareImage` `lang` `slug` `former` `featured` `unlisted`
`noindex` `canonical` `access`. A post with a paywall says in `access` who may read on, `members`
or `paid`, and comes with what is above it. `shareImage` is for `og:image`: the cover, or the picture
Inkstone has drawn for a post without one. The fields your site has in Inkstone are
there by their names too, such as `rating`. The collection's `schema` picks from them. Where a theme
has other names, say so:

```ts
import { dataOf, inkstone } from '@tuuhub/inkstone/astro';

inkstone({
  …,
  data: (post, text, lang) => ({ ...dataOf(post, text, lang), category: post.tags[0]?.name }),
});
```

| Option | |
| --- | --- |
| `translations: true` | Translations too, each an entry of its own: `en/summer`. |
| `unlisted: true` | Unlisted posts too. Only for a site that looks at `unlisted` before it lists one. |

`posts()` leaves out what is a page in Inkstone, such as an About. `pages()` is a
loader for those, for a collection of their own.

## Posts for agents

Each entry also holds its post as standard Markdown, for agents that read it: `body` is the text, and
`markdownOf(entry)` the whole answer, with whose it is and where the original stands. A page for each, at the post's
address with `.md` at the end:

```ts
// src/pages/blog/[...slug].md.ts
import { getCollection } from 'astro:content';
import { markdownOf } from '@tuuhub/inkstone/astro';

export const getStaticPaths = async () =>
  (await getCollection('blog')).map((post) => ({ params: { slug: post.id }, props: { post } }));
export const GET = ({ props }) => markdownOf(props.post);
```

Tell agents of it in the head of the post: `<link rel="alternate" type="text/markdown" href="/blog/summer.md">`.

## Drafts in your own theme

One page shows a post in your theme while you write it. It is made when it is
asked for, so the site needs an
[adapter](https://docs.astro.build/en/guides/on-demand-rendering/); leave it out
if the site has none.

```astro
---
// src/pages/draft/[key]/[lang].astro
import Post from '../../../layouts/BlogPost.astro';
import { ink } from '../../../inkstone';

export const prerender = false;
const draft = await ink.draft(Astro);
if (draft instanceof Response) return draft;
---
<Post {...draft.data}><Fragment set:html={draft.html} /></Post>
```

Say so in `public/.well-known/inkstone.json`, which Inkstone reads:

```json
{ "posts": "/blog/{slug}/", "drafts": "/draft/{key}/{lang}" }
```

The page keeps to Inkstone's frame and
out of caches and searches. Code in it has no colours yet; it gets them when the
post goes out.
