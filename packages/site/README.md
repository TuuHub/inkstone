# @tuuhub/inkstone/site

Posts written in [Inkstone](https://github.com/TuuHub/inkstone), for a site made
with Next.js or anything else that runs JavaScript on a server or when it is
built. From nothing to a published post with Next.js:
[English](https://inkstone.tuuhub.com/docs/nextjs), [中文](https://inkstone.tuuhub.com/docs/zh/nextjs). For Astro
there is [`@tuuhub/inkstone/astro`](https://github.com/TuuHub/inkstone/tree/main/packages/astro).

```sh
npm install @tuuhub/inkstone
```

```ts
import { inkstone } from '@tuuhub/inkstone/site';

const ink = inkstone({ url: 'https://your-inkstone', key: process.env.INKSTONE_KEY });

await ink.posts();             // newest first, without their texts
await ink.post('summer');      // with `html`, or null
await ink.post('summer', 'en') // a translation, or null
await ink.post('summer', 'en', { paid: true }) // all of it, past its paywall
```

| | |
| --- | --- |
| `posts({ lang, unlisted })` | Every post that is out. With `lang` only those that have the language, in it. Unlisted ones only with `unlisted: true`. |
| `pages({ lang })` | What is a page in Inkstone and no post, such as an About. |
| `post(slug, lang?, { paid })` | One post, up to its paywall if it has one. `paid` gives all of it: only for a reader you know to have access. `html` is finished, footnotes and all, `headings` lists what its contents need, and carries the version for Inkstone to see when it is live. Asked for by a slug it had before, it comes with the one it has now: send the reader there. |
| `markdown(slug, lang?)` | The answer to give at the post's address with `.md` at the end: the text as standard Markdown for agents, with whose it is and where the original stands. 404 when there is none. [How to](https://inkstone.tuuhub.com/docs/nextjs) set it up in Next.js. |
| `draft(key, lang?)` | For the page set as Draft page in Inkstone. Null when the draft is no longer open. |
| `hook(changed)` | A handler, `Request` to `Response`, for the deploy hook. Checks the signature, then calls `changed`. |

A post has `slug` `former` `lang` `langs` `title` `description` `excerpt` `date` `updated`
`tags` `authors` `cover` `coverAlt` `shareImage` `featured` `access` `unlisted` `page`
`noindex` `canonical` `words` `url` `fields`, all of them plain values that any cache can hold.
`fields` holds the fields your site has in Inkstone, by their names: `post.fields.rating`.
`access` says who may read all of it: `public`, `members` or `paid`.
`shareImage` is for `og:image`: the cover, or the picture Inkstone has drawn.
Each of the `tags` has `slug` `name` `image` `imageBy`: the picture behind its name, or empty.

Nothing is cached here, as every framework has its own way. When Inkstone cannot
be reached or does not know the key, the calls throw, so that no site is built
without its posts.
