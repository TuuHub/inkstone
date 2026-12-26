# 发布到 Next.js

从零开始，到文章出现在你自己的 Next.js 网站上。网站从 Inkstone 读文章，文章有变化时，Inkstone 会通知网站。

需要一个网站访问得到的 Inkstone，所以要[放在服务器上](install.md)，不能只在自己电脑上；还要 Next.js 16，用 App Router。已经有网站的，直接从[装上这个包](#装上这个包)开始。

## 开始之前

1. 先在 Inkstone 里发布一篇文章，它会暂时出现在 `/read`。一篇都没有的话，Next.js 构建不了文章页。
2. 在**设置 › 网站**里，点**访问密钥**旁边的**新建**，把密钥复制下来。它只显示一次。

## 新建网站

```sh
npx create-next-app@latest blog --yes
cd blog
```

## 装上这个包

```sh
npm install @tuuhub/inkstone
```

## 告诉它 Inkstone 在哪

写在 `.env.local` 里，这个文件不会被提交：

```
INKSTONE_URL=https://write.example.com
INKSTONE_KEY=site_…
```

新建 `lib/inkstone.ts`：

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

文章会一直缓存着，直到 Inkstone 说有变化。就算 Inkstone 停了，网站也照常显示已有的文章。

如果你的 `next.config.ts` 里没有 `cacheComponents`，看[下面](#没有开启-cache-components-的网站)。

## 文章列表

新建 `app/blog/page.tsx`：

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

## 文章页

新建 `app/blog/[slug]/page.tsx`：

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

`ensureStatic` 让不存在的文章返回 404。少了它，Next.js 会返回 200，取消发布以后，Inkstone 就看不出文章已经撤下。

标题、列表和引用的样式来自 `prose` 这个类。新建的网站用的是 Tailwind，要装一个插件：

```sh
npm install -D @tailwindcss/typography
```

再到 `app/globals.css` 里，在 `@import "tailwindcss";` 下面加一行：

```css
@plugin "@tailwindcss/typography";
```

## 接收更新通知

新建 `app/api/inkstone/route.ts`：

```ts
import { revalidateTag } from 'next/cache';
import { ink } from '@/lib/inkstone';

export const POST = ink.hook(() => revalidateTag('inkstone', 'max'));
```

它会检查通知是不是 Inkstone 发来的，别人发的一律拒绝。

现在运行 `npm run dev`，第一篇文章就在 `http://localhost:3000/blog`。

## 放到网上

能运行 Next.js 的地方都行：Vercel，或者自己的服务器，用 `npm run build` 和 `npm start`。那边也要设置 `INKSTONE_URL` 和 `INKSTONE_KEY`。

在 `public/.well-known/inkstone.json` 里写明文章在哪，[就不用在 Inkstone 里填了](sites.md#让网站自己说明)：

```json
{ "posts": "/blog/{slug}" }
```

上线以后，在**设置 › 网站**里告诉 Inkstone 网站在哪：

| 哪一行 | 填什么 |
| --- | --- |
| 文章地址 | `example.com` |
| 发布后自动部署 | `https://example.com/api/inkstone` |

## 发布

再写一篇，点**发布**。网页真的出现以后，Inkstone 会显示**已上线**。网站不用重新构建，几秒就好。之后第一次打开列表页，看到的可能还是旧的，再开就是新的。

## 旧网址跳转

用旧网址也能读到文章，返回的 `slug` 是现在的网址。在 `app/blog/[slug]/page.tsx` 里让读者跳过去：从 `next/navigation` 多引入一个 `permanentRedirect`，页面开头改成这样：

```tsx
const { slug } = await params;
const post = await getPost(slug);
if (!post) notFound();
if (post.slug !== slug) permanentRedirect(`/blog/${post.slug}`);
```

## 给 Agent 的文章

这一步可以不做。做了以后，文章网址后面加上 `.md`，就是[给 Agent](sites.md#给-agent-的文章) 的 Markdown。新建 `app/blog/[slug]/md/route.ts`：

```ts
import { ink } from '@/lib/inkstone';

export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  return ink.markdown((await params).slug);
}
```

在 `next.config.ts` 里加两项，一项说明 `.md` 网址在哪，一项把想要 Markdown 的请求带过去：

```ts
rewrites: async () => [{ source: '/blog/:slug.md', destination: '/blog/:slug/md' }],
redirects: async () => [{
  source: '/blog/:slug([^.]+)',
  has: [{ type: 'header', key: 'accept', value: '.*text/markdown.*' }],
  destination: '/blog/:slug.md',
  permanent: false,
}],
```

再在 `app/blog/[slug]/page.tsx` 的 `generateMetadata` 里加一行，让 Agent 知道有这个网址：

```ts
alternates: { types: { 'text/markdown': `/blog/${post.slug}.md` } },
```

## 用自己的样式预览草稿

这一步可以不做。新建 `app/draft/[key]/[lang]/page.tsx`：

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

在 `inkstone.json` 里加上 `"drafts": "/draft/{key}/{lang}"`，重新部署网站，再打开**设置 › 网站**。以后预览看到的就是你自己的网页，边写边更新。

## 没有开启 Cache Components 的网站

`next.config.ts` 里没有 `cacheComponents: true` 的话，`lib/inkstone.ts` 的后半段换成：

```ts
import { unstable_cache } from 'next/cache';

export const getPosts = unstable_cache(() => ink.posts(), ['posts'], { tags: ['inkstone'] });
export const getPost = unstable_cache((slug: string) => ink.post(slug), ['post'], { tags: ['inkstone'] });
```

`ensureStatic` 和 `instant` 那两行删掉，其他都一样。

如果用了 `output: 'export'`，网站就只是一堆文件，接收通知的接口、给 Agent 的那几处和草稿页也不要，部署钩子填托管平台给的那个。

## 出了问题

| 看到什么 | 怎么回事 |
| --- | --- |
| `generateStaticParams` must return at least one result | 还没有发布过文章，或者用了另一个网站的密钥。 |
| Inkstone does not know this site key | 密钥换过了，或者构建网站的地方没有设置 `INKSTONE_KEY`。 |
| 网站返回 401 | 网站上的密钥和 Inkstone 里的不一样。 |
| 网站返回 404 | 部署钩子的地址和接口的位置对不上。 |

其他情况见[上线失败](publish.md#上线失败)。
