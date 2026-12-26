# Publish to Next.js

From nothing to a post on your own Next.js site. Your site reads the posts from Inkstone, and Inkstone tells it when one changes.

You need an Inkstone at an address your site can reach, so [one on a server](install.md) and not on your own computer, and Next.js 16 with the App Router. A site you already have can begin at [the package](#put-in-the-package).

## Before you begin

1. Publish a first post in Inkstone. It appears at `/read` for now. Next.js will not build a page for posts when there are none.
2. Under **Settings, Sites**, beside **Access key**, press **Create** and copy the key. It is shown once.

## Make a site

```sh
npx create-next-app@latest blog --yes
cd blog
```

## Put in the package

```sh
npm install @tuuhub/inkstone
```

## Say where Inkstone is

In `.env.local`, which is not committed:

```
INKSTONE_URL=https://write.example.com
INKSTONE_KEY=site_…
```

In `lib/inkstone.ts`:

```ts
import { cacheLife, cacheTag } from 'next/cache';
import { inkstone } from '@tuuhub/inkstone/site';

export const ink = inkstone({
  url: process.env.INKSTONE_URL!,
  key: process.env.INKSTONE_KEY!,
});

export async function getPosts() {
  'use cache';
  cacheTag('inkstone');
  cacheLife('max');
  return ink.posts();
}

export async function getPost(slug: string) {
  'use cache';
  cacheTag('inkstone');
  cacheLife('max');
  return ink.post(slug);
}
```

Posts are kept until Inkstone says that something changed. If Inkstone is down, your site goes on with what it has.

If your `next.config.ts` has no `cacheComponents`, see [below](#a-site-without-cache-components).

## The list

In `app/blog/page.tsx`:

```tsx
import Link from 'next/link';
import { getPosts } from '@/lib/inkstone';

export default async function Blog() {
  const posts = await getPosts();
  return (
    <main className="prose dark:prose-invert mx-auto w-full px-6 py-16">
      <h1>Blog</h1>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`}>{post.title}</Link>{' '}
            <time dateTime={post.date}>{post.date.slice(0, 10)}</time>
          </li>
        ))}
      </ul>
    </main>
  );
}
```

## A post

In `app/blog/[slug]/page.tsx`:

```tsx
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPost, getPosts } from '@/lib/inkstone';

type Props = { params: Promise<{ slug: string }> };

export const ensureStatic = 'navigation';

export async function generateStaticParams() {
  return (await getPosts()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPost((await params).slug);
  if (!post) return {};
  return {
    title: post.title,
    description: post.description,
    robots: post.noindex ? { index: false } : undefined,
    openGraph: { images: post.shareImage ? [post.shareImage] : [] },
  };
}

export default async function Post({ params }: Props) {
  const post = await getPost((await params).slug);
  if (!post) notFound();
  return (
    <article className="prose dark:prose-invert mx-auto w-full px-6 py-16">
      <h1>{post.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: post.html }} />
    </article>
  );
}
```

`ensureStatic` makes a post that does not exist answer 404. Without it Next.js answers 200, and Inkstone cannot tell that a post you took back is gone.

The class `prose` gives headings, lists and quotes their look. With Tailwind, as in a new site, it comes from a plugin:

```sh
npm install -D @tailwindcss/typography
```

and one line in `app/globals.css`, below `@import "tailwindcss";`:

```css
@plugin "@tailwindcss/typography";
```

## Hear of changes

In `app/api/inkstone/route.ts`:

```ts
import { revalidateTag } from 'next/cache';
import { ink } from '@/lib/inkstone';

export const POST = ink.hook(() => revalidateTag('inkstone', 'max'));
```

It checks that the call is from Inkstone, and turns away everybody else.

Now `npm run dev`, and your first post is at `http://localhost:3000/blog`.

## Put it online

Anywhere that runs Next.js: Vercel, or a server of your own with `npm run build` and `npm start`. Set `INKSTONE_URL` and `INKSTONE_KEY` there as well.

In `public/.well-known/inkstone.json` the site says where its posts are, so that [you need not](sites.md#a-site-that-says-it-itself):

```json
{ "posts": "/blog/{slug}" }
```

Once it is online, tell Inkstone where, under **Settings, Sites**:

| Row | What to put there |
| --- | --- |
| Post address | `example.com` |
| Deploy after publishing | `https://example.com/api/inkstone` |

## Publish

Write a second post and press **Publish**. When the page is really there, Inkstone says **Live**. That takes a few seconds, as nothing has to be built anew. The first visit to the list after that may still show the old one, the next shows the new.

## Lead old addresses on

A post asked for by an address it had before still comes, with the one it has now. In `app/blog/[slug]/page.tsx`, send the reader there: take `permanentRedirect` from `next/navigation` as well, and begin the page like this:

```tsx
const { slug } = await params;
const post = await getPost(slug);
if (!post) notFound();
if (post.slug !== slug) permanentRedirect(`/blog/${post.slug}`);
```

## Posts for agents

This is optional. It gives [agents](sites.md#posts-for-agents) a post as Markdown, at its address with `.md` at the end. In `app/blog/[slug]/md/route.ts`:

```ts
import { ink } from '@/lib/inkstone';

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  return ink.markdown((await params).slug);
}
```

In `next.config.ts`, two more entries say where it is, and send there whoever asks a post for Markdown:

```ts
rewrites: async () => [{ source: '/blog/:slug.md', destination: '/blog/:slug/md' }],
redirects: async () => [{
  source: '/blog/:slug([^.]+)',
  has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
  destination: '/blog/:slug.md',
  permanent: false,
}],
```

And in `generateMetadata` of `app/blog/[slug]/page.tsx`, one line tells agents of it:

```ts
alternates: { types: { 'text/markdown': `/blog/${post.slug}.md` } },
```

## See drafts in your own design

This is optional. In `app/draft/[key]/[lang]/page.tsx`:

```tsx
import { notFound } from 'next/navigation';
import { ink } from '@/lib/inkstone';

export const metadata = { robots: { index: false }, referrer: 'no-referrer' };
export const instant = false;

export default async function Draft({ params }: { params: Promise<{ key: string; lang: string }> }) {
  const { key, lang } = await params;
  const post = await ink.draft(key, lang);
  if (!post) notFound();
  return (
    <article className="prose dark:prose-invert mx-auto w-full px-6 py-16">
      <h1>{post.title}</h1>
      <div dangerouslySetInnerHTML={{ __html: post.html }} />
    </article>
  );
}
```

Add `"drafts": "/draft/{key}/{lang}"` to `inkstone.json`, put the site online again and open **Settings, Sites**. The preview is now your own page, and follows what you type.

## A site without Cache Components

Where `next.config.ts` does not have `cacheComponents: true`, `lib/inkstone.ts` ends like this instead:

```ts
import { unstable_cache } from 'next/cache';

export const getPosts = unstable_cache(() => ink.posts(), ['posts'], { tags: ['inkstone'] });
export const getPost = unstable_cache((slug: string) => ink.post(slug), ['post'], { tags: ['inkstone'] });
```

Leave out the lines with `ensureStatic` and `instant`. Everything else stays the same.

With `output: 'export'` the site is only files, so leave out the routes and the draft page too, and give Inkstone the deploy hook of your host.

## When something is wrong

| You see | What it is |
| --- | --- |
| `generateStaticParams` must return at least one result | Nothing is published yet, or the key is that of another site. |
| Inkstone does not know this site key | The key was replaced, or `INKSTONE_KEY` is not set where the site is built. |
| The site answered 401 | The site has another key than Inkstone. |
| The site answered 404 | The deploy hook is not where the route is. |

More under [If it did not go live](publish.md#if-it-did-not-go-live).
