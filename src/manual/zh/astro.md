# 发布到 Astro

从零开始，到文章出现在你自己的 Astro 网站上。Inkstone 的文章会代替内容集合里的 Markdown 文件，主题不用改。

需要一个托管平台访问得到的 Inkstone，所以要[放在服务器上](install.md)，不能只在自己电脑上；还要 Astro 6 或更新的版本。已经有网站的，直接从[装上这个包](#装上这个包)开始。

## 用现成的主题

Inkstone 自带[一个主题](https://github.com/TuuHub/inkstone/tree/main/packages/theme)，已经接好了。还没有网站的话，从它开始最省事：

```sh
npm create astro@latest blog -- --template TuuHub/inkstone/packages/theme
```

它有三种样式：`blog` 是博客，`photos` 以照片为主，`essays` 适合长文章。样式、名字、头像和语言都在 `src/blog.ts` 里改。把 `.env.example` 复制成 `.env`，按[开始之前](#开始之前)拿到密钥，填好那两行，就可以直接[放到网上](#放到网上)。其余部分写给用别的主题的人。

## 开始之前

1. 先在 Inkstone 里发布一篇文章，它会暂时出现在 `/read`。
2. 在**设置 › 网站**里，点**访问密钥**旁边的**新建**，把密钥复制下来。它只显示一次。

## 新建网站

```sh
npm create astro@latest blog -- --template blog
cd blog
```

## 装上这个包

```sh
npm install @tuuhub/inkstone
```

## 告诉它 Inkstone 在哪

写在 `.env` 里，这个文件不会被提交：

```
INKSTONE_URL=https://write.example.com
INKSTONE_KEY=site_…
```

新建 `src/inkstone.ts`：

```ts
import { inkstone } from '@tuuhub/inkstone/astro';

export const ink = inkstone({
  url: import.meta.env.INKSTONE_URL,
  key: import.meta.env.INKSTONE_KEY,
});
```

## 从那里取文章

在 `src/content.config.ts` 里，把集合的 `loader` 换掉，`schema` 不变：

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

`src/content/blog` 里的 Markdown 文件不会再读了。想留着，先[导入到 Inkstone](transfer.md)。

现在运行 `npm run dev`，第一篇文章就在 `http://localhost:4321/blog/`。

## 放到网上

能构建 Astro 的平台都行，比如 Cloudflare、Netlify、Vercel。那边也要设置 `INKSTONE_URL` 和 `INKSTONE_KEY`，因为 `.env` 只在你的电脑上。

在 `public/.well-known/inkstone.json` 里写明文章在哪，[就不用在 Inkstone 里填了](sites.md#让网站自己说明)：

```json
{ "posts": "/blog/{slug}/" }
```

在托管平台上建一个部署钩子，也就是一个网址，被访问时就会重新构建网站。网站上线以后，在**设置 › 网站**里告诉 Inkstone：

| 哪一行 | 填什么 |
| --- | --- |
| 文章地址 | `example.com` |
| 发布后自动部署 | 托管平台给你的网址 |

## 发布

再写一篇，点**发布**。Inkstone 会访问部署钩子，托管平台重新构建网站，等网页真的出现以后，Inkstone 显示**已上线**。要多久看托管平台，通常一两分钟。

## 旧网址跳转

文章的 `former` 里是它用过的旧网址。在 `schema` 里加上 `former: z.array(z.string()).optional()`，再到 `src/pages/blog/[...slug].astro` 里给每个旧网址生成一个跳转页：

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

## 给 Agent 的文章

这一步可以不做。做了以后，文章网址后面加上 `.md`，就是[给 Agent](sites.md#给-agent-的文章) 的 Markdown。新建 `src/pages/blog/[...slug].md.ts`：

```ts
import { getCollection, type CollectionEntry } from 'astro:content';
import { markdownOf } from '@tuuhub/inkstone/astro';

export async function getStaticPaths() {
  const posts = await getCollection('blog');
  return posts.map((post) => ({ params: { slug: post.id }, props: { post } }));
}

export const GET = ({ props }: { props: { post: CollectionEntry<'blog'> } }) => markdownOf(props.post);
```

在文章页的 `<head>` 里加一行，让 Agent 知道有这个网址，`id` 是这篇文章在集合里的 `id`：

```astro
<link rel="alternate" type="text/markdown" href={`/blog/${id}.md`} />
```

## 用自己的样式预览草稿

这一步可以不做。草稿页是打开时才生成的，所以网站要装了[适配器](https://docs.astro.build/zh-cn/guides/on-demand-rendering/)才行。做法写在[这个包的说明](https://github.com/TuuHub/inkstone/tree/main/packages/astro#drafts-in-your-own-theme)里。

## 出了问题

| 看到什么 | 怎么回事 |
| --- | --- |
| Inkstone does not know this site key | 密钥换过了，或者构建网站的地方没有设置 `INKSTONE_KEY`。 |
| The posts are those of last time | 本地开发时连不上 Inkstone，先用上次的文章。正式构建会直接失败。 |
| … is unlisted and left out | 不公开的文章不会出现在网站上，可以用这个包的 `unlisted` 选项改变。 |
| 页面尚未更新 | 构建没有成功，或者文章地址和网站上的位置对不上。 |

其他情况见[上线失败](publish.md#上线失败)。
