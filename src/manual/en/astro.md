# Publish to Astro

From nothing to a post on your own Astro site. The posts take the place of the Markdown files in a content collection; the theme stays as it is.

You need an Inkstone at an address that your host can reach, so [one on a server](install.md) and not on your own computer, and Astro 6 or later. A site you already have can begin at [the package](#put-in-the-package).

## The quick way

Inkstone has [a theme of its own](https://github.com/TuuHub/inkstone/tree/main/packages/theme), which is connected already. It is a good choice if you have no site yet:

```sh
npm create astro@latest blog -- --template TuuHub/inkstone/packages/theme
```

It comes in three kinds: `blog`, `photos` for pictures first, and `essays` for long texts. The kind, name, picture and languages are in `src/blog.ts`. Copy `.env.example` to `.env`, fill in the two lines with the key from [Before you begin](#before-you-begin), and go on with [Put it online](#put-it-online). The rest is for any other theme.

## Before you begin

1. Publish a first post in Inkstone. It appears at `/read` for now.
2. Under **Settings, Sites**, beside **Access key**, press **Create** and copy the key. It is shown once.

## Make a site

```sh
npm create astro@latest blog -- --template blog
cd blog
```

## Put in the package

```sh
npm install @tuuhub/inkstone
```

## Say where Inkstone is

In `.env`, which is not committed:

```
INKSTONE_URL=https://write.example.com
INKSTONE_KEY=site_…
```

In `src/inkstone.ts`:

```ts
import { inkstone } from '@tuuhub/inkstone/astro';

export const ink = inkstone({
  url: import.meta.env.INKSTONE_URL,
  key: import.meta.env.INKSTONE_KEY,
});
```

## Take the posts from there

In `src/content.config.ts`, give the collection another `loader`. The `schema` stays:

```ts
import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { ink } from './inkstone';

const blog = defineCollection({
  loader: ink.posts(),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string(),
      pubDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      heroImage: z.optional(image()),
    }),
});

export const collections = { blog };
```

The Markdown files in `src/content/blog` are no longer read. To keep them, [bring them into Inkstone](transfer.md) first.

Now `npm run dev`, and your first post is at `http://localhost:4321/blog/`.

## Put it online

Any host that builds Astro will do, such as Cloudflare, Netlify or Vercel. Set `INKSTONE_URL` and `INKSTONE_KEY` there as well: `.env` is only on your computer.

In `public/.well-known/inkstone.json` the site says where its posts are, so that [you need not](sites.md#a-site-that-says-it-itself):

```json
{ "posts": "/blog/{slug}/" }
```

Make a deploy hook at the host. That is an address which builds the site anew when it is called. Once the site is online, tell Inkstone, under **Settings, Sites**:

| Row | What to put there |
| --- | --- |
| Post address | `example.com` |
| Deploy after publishing | The address your host gave you |

## Publish

Write a second post and press **Publish**. Inkstone calls the hook, the host builds the site, and when the page is really there, Inkstone says **Live**. How long that takes is up to the host, often a minute or two.

## Lead old addresses on

A post says in `former` which addresses it had before. Add `former: z.array(z.string()).optional()` to the `schema`, and in `src/pages/blog/[...slug].astro` make a page for each that leads to the post:

```astro
---
export async function getStaticPaths() {
  const posts = await getCollection('blog');
  return posts.flatMap((post) => [
    { params: { slug: post.id }, props: { post } },
    ...(post.data.former ?? []).map((slug) => ({ params: { slug }, props: { post, moved: true } })),
  ]);
}

const { post, moved } = Astro.props;
if (moved) return Astro.redirect(`/blog/${post.id}/`, 301);
const { Content } = await render(post);
---
```

## Posts for agents

This is optional. It gives [agents](sites.md#posts-for-agents) a post as Markdown, at its address with `.md` at the end. In `src/pages/blog/[...slug].md.ts`:

```ts
import { getCollection, type CollectionEntry } from 'astro:content';
import { markdownOf } from '@tuuhub/inkstone/astro';

export async function getStaticPaths() {
  const posts = await getCollection('blog');
  return posts.map((post) => ({ params: { slug: post.id }, props: { post } }));
}

export const GET = ({ props }: { props: { post: CollectionEntry<'blog'> } }) => markdownOf(props.post);
```

In the head of a post's page, a line tells agents of it, with the entry's `id`:

```astro
<link rel="alternate" type="text/markdown" href={`/blog/${id}.md`} />
```

## See drafts in your own design

This is optional, and needs a site with an [adapter](https://docs.astro.build/en/guides/on-demand-rendering/), as the page is made when it is asked for. How is in [the package](https://github.com/TuuHub/inkstone/tree/main/packages/astro#drafts-in-your-own-theme).

## When something is wrong

| You see | What it is |
| --- | --- |
| Inkstone does not know this site key | The key was replaced, or `INKSTONE_KEY` is not set where the site is built. |
| The posts are those of last time | While you work on the site, Inkstone could not be reached. A build for readers fails instead. |
| … is unlisted and left out | An unlisted post is on no page of the site. The option `unlisted` of the package changes that. |
| The page has not changed yet | The build did not go through, or the post address is not where the site has its posts. |

More under [If it did not go live](publish.md#if-it-did-not-go-live).
