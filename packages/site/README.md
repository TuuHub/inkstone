# inkstone-site

Posts written in [Inkstone](https://github.com/bunizao/inkstone), for a site made
with Next.js or anything else that runs JavaScript on a server or when it is
built. From nothing to a published post with Next.js:
[English](../../docs/en/nextjs.md), [中文](../../docs/zh/nextjs.md). For Astro
there is [a package of its own](../astro/README.md).

```ts
import { inkstone } from 'inkstone-site';

const ink = inkstone({ url: 'https://your-inkstone', key: process.env.INKSTONE_KEY });

await ink.posts();             // newest first, without their texts
await ink.post('summer');      // with `html`, or null
await ink.post('summer', 'en') // a translation, or null
```

| | |
| --- | --- |
| `posts({ lang, unlisted })` | Every post that is out. With `lang` only those that have the language, in it. Unlisted ones only with `unlisted: true`. |
| `post(slug, lang?)` | One post. `html` is finished, footnotes and all, and carries the version for Inkstone to see when it is live. |
| `draft(key, lang?)` | For the page set as Draft page in Inkstone. Null when the draft is no longer open. |
| `hook(changed)` | A handler, `Request` to `Response`, for the deploy hook. Checks the signature, then calls `changed`. |

A post has `slug` `lang` `langs` `title` `description` `excerpt` `date` `updated`
`tags` `authors` `cover` `coverAlt` `shareImage` `featured` `unlisted` `noindex`
`canonical` `words` `url`, all of them plain values that any cache can hold.
`shareImage` is for `og:image`: the cover, or the picture Inkstone has drawn.

Nothing is cached here, as every framework has its own way. When Inkstone cannot
be reached or does not know the key, the calls throw, so that no site is built
without its posts.
