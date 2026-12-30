# Connect by API

What a site can ask of Inkstone, and what it gets. For a site made with Next.js, Astro, Hugo or Hexo the [tutorials](start.md) and the [packages](https://github.com/TuuHub/inkstone/tree/main/packages) do all of this for you.

## Read the posts

Your site does three things:

1. **Reads the posts.** `GET /api/site/posts` lists what is published, and `GET /api/site/posts/{id or slug}` gives one, with `Authorization: Bearer <site key>`. A post carries its HTML and Markdown per language, tags, credits, and everything for the page's head. With `?parts` each text also comes in its order: `styles`, and `parts` with the `html` of each, its `markdown` where that says the same, and for a block its `module`: `{ "name": "eatery", "fields": { "score": 4 } }`. With `?clean` each text also has `clean`: the text as standard Markdown [for agents](sites.md#posts-for-agents), without Inkstone's own signs. It is missing when the site gives agents none. With `?brief` the list comes without the texts. Every list has an `ETag`: send it back as `If-None-Match`, and the answer is an empty 304 while nothing has changed. A post says in `former` which slugs it had before, and is also found by those: when its `slug` is not the one you asked for, send the reader there. `visibility` is `public`, or `page` and `unlisted` for what belongs in no list. `fields` holds the answers to [fields of your own](sites.md#fields-of-your-own): a number as a number, a switch as true or false, a list as a list, and nothing for one left empty.
2. **Says which version it shows.** Put the post's `release` in the page: `<meta name="inkstone-release" content="…">`. Inkstone looks for it to know that a version is live.
3. **Checks who calls**, if the hook is more than a deploy button: the `X-Inkstone-Signature` header is `sha256=` and the HMAC-SHA256 of the body under the site key.

The list comes with the latest first. In a space that is [in manual order](notes.md#manual-order) it comes in that order, and `under` is the `id` of the post one lies under. A new order alone does not call the hook: the site has it from its next build.

A site that builds itself can report a failed build to `POST /api/site/releases/{release}` with `{ "state": "failed", "error": "…" }`.

## Paid posts

A post says in `access` who may read all of it: `public`, `members` for whoever signed up, or `paid`. When it is not `public`, the `html`, `markdown`, `headings`, `parts` and `clean` of a text stop at its [paywall](publish.md#paid-posts), and `audio` is missing. A site that knows nothing of this shows only what is free.

With `?paid`, for one post or the list, such a text also has `paid`, with `html`, `markdown`, `headings` and the others for all of it. Ask for that on your server alone, once you know that the reader has access, and keep the answer out of caches others are served from.

`access` is what you need to tell search engines why there is less to see than they were promised, as [Google asks](https://developers.google.com/search/docs/appearance/structured-data/paywalled-content):

```json
{ "@type": "BlogPosting", "isAccessibleForFree": false,
  "hasPart": { "@type": "WebPageElement", "isAccessibleForFree": false, "cssSelector": ".paywall" } }
```

## Let Inkstone in

Inkstone also opens your public pages: to see whether a post is live, to put a draft into one, and for link cards. If your site turns programs away, it can know these requests by three headers:

- `User-Agent` is `inkstone`.
- `X-Inkstone-Time` is the time, in seconds since 1970.
- `X-Inkstone-Signature` is `sha256=` and the HMAC-SHA256, under the site key, of that time, a full stop and the whole address asked for, such as `1767225600.https://example.com/blog/rain?inkstone=…`.

Let the request through when the signature is right and the time is no more than five minutes off. Give it the page readers get, with a real 404 for what is not there, and do not keep the answer in a cache that others are served from.

## Show a draft on your own page

Without this, the preview puts the draft into the page of a post that is already out, as far as it finds the text there: an element with `data-inkstone-release` as the last in the text makes that certain. Before there is one, it is the built-in reader. For drafts exactly as your site shows them, put the address of your page for drafts under Settings, Sites, Draft preview: `https://example.com/draft/{key}/{lang}`. Your site can also [say so itself](sites.md#a-site-that-says-it-itself). For the first site it can also be [set from outside](#set-it-up-from-outside).

That page asks `GET /api/site/drafts/{key}` with `Authorization: Bearer <site key>`, gets `{ "post": … }` in the shape of a published post, and renders it like one. A key opens one post for 12 hours. Keep the page out of caches and search engines, and let it be framed by the address of your Inkstone.

To keep its place while you write, the page talks to the frame around it:

```js
const editor = 'https://write.example.com';
addEventListener('message', (event) => {
  if (event.origin === editor && event.data === 'inkstone:changed') location.reload();
});
parent.postMessage('inkstone:ready', editor);
```

A page that never says `inkstone:ready` is loaded again from outside instead.

A page with a light and a dark look can take the editor's: the frame's `window.name` is `inkstone:light` or `inkstone:dark` from the start, and the same word comes as a message when it changes. Put it into `window.name` then, and it is still known after the next load.

## What the HTML looks like

Blocks go out under the class names Ghost uses, which many themes style: `kg-image-card`, `kg-gallery-card`, `kg-video-card`, `kg-audio-card`, `kg-file-card`, `kg-bookmark-card`, `kg-embed-card`, `kg-callout-card`, `kg-toggle-card` (a `<details>`), `kg-button-card`, with `kg-width-wide` and `kg-width-full`. Lists of things to do are `contains-task-list`, as on GitHub. The styles of the built-in reader, `packages/core/src/server/reader.ts`, are a short start to copy.

A YouTube film whose title is known goes out as a card: its picture and title, in a frame that turns into the player when it is pressed. Until then the reader's browser asks YouTube for the picture alone. Inkstone's own server looks up the title when the post goes out. Feeds, and a site that `draws` `film`, get the player as before.

## Links between posts

A link to another post has that post's public address in `html` and `markdown`, in the language of the text when there is one. A post that is not published is not linked: the words stand there alone. When its address changes, ask again: the texts that lead to it are different, and so is their `ETag`.

## Pictures

A picture from `/media/` comes in smaller sizes. In `html` it has a `srcset` for them, so that a phone does not load more than it shows. For a cover you draw yourself, ask for them with `?w=480`, `?w=800` or `?w=1320`. None is wider than the picture was, and other widths give the whole one.

Each of a post's `tags` has the `image` that stands behind its name, or an empty one, and says in `imageBy` whose it is. It is the one the tag has now, also in posts that went out before. When it changes, the hook is called with `"event": "tags"` and the posts that have the tag.

At each of these addresses a browser that takes AVIF gets AVIF, and any other a WebP, or the file itself where no width is asked for. Nothing in your page has to change for that. The answers say `Vary: Accept`. A cache in front of Inkstone may give every browser the WebP. For AVIF it has to keep one answer for each `Accept`: on Cloudflare, with **Vary** in a Cache Rule for `/media/`.

Drawings and pictures that move come only as they are. So do those in a bucket with a public address, and all of them on Cloudflare.

## Contents

Every heading has an `id` made from its words, in any script, so a link can lead to it: `/blog/first-rain#in-the-cloud`. The same ones are in `headings` of each text, in order:

```json
[{ "id": "in-the-cloud", "level": 2, "text": "In the cloud" }]
```

That is all a list of contents needs. Hugo, Hexo and Astro make their own from the Markdown.

## Blocks on your site

They arrive finished: the styles of each kind once, then the block, with what was filled in around it for whoever wants to do more with it.

```html
<style>.ink-block.ink-eatery>.ink-in .eatery-title{…}</style>
<div class="ink-block ink-eatery" data-block="eatery" data-fields="{&quot;name&quot;:&quot;Ah Po&quot;,&quot;score&quot;:4}"><div class="ink-in">…</div></div>
```

A site that has a look of its own for some of them gets those as they were written, `<p>[!eatery name="Ah Po" score=4]</p>`, and draws them itself. Name them under Settings, Sites, or in what you ask for:

| Asked for | What comes |
| --- | --- |
| `GET /api/site/posts/{id}` | What the settings say; without any, all finished. |
| `?draws=eatery,poem` | These two as written, the others finished. |
| `?draws=cards` | Galleries, callouts and the like without their styles. |
| `?draws=*` | Everything as written. |
| `?plain` | For feeds and mail: no styles, no classes, only what every reader shows. |

A song is `music`: as written it is `[!music id=…]`, its Apple Music number.

When a look changes and the posts are brought up to date, the deploy hook is called with `"event": "blocks"` and the posts it was about. The same goes for posts that link to one which goes out, comes back or gets another address.

A widget is a frame that names its page here and has its height at any width, so your site needs nothing for it but to allow frames from your Inkstone. One line more, and it follows the light and dark of your page and grows when something in it opens:

```html
<script src="https://write.example.com/widgets.js" defer></script>
```

In feeds and mail, where nothing runs, it is a link with its title.

## Events

An address under [Notifications](sites.md#tell-others) gets a `POST` once readers have a post:

```json
{
  "type": "post.published",
  "timestamp": "2026-05-01T09:00:12.000Z",
  "data": {
    "site": "Rain",
    "post": {
      "id": "…", "slug": "first-rain", "title": "First rain", "excerpt": "…",
      "url": "https://example.com/blog/first-rain", "lang": "en",
      "translations": [{ "lang": "zh", "title": "初雨", "url": "…" }],
      "tags": ["Weather"], "authors": ["Ada"], "cover": "",
      "published_at": "…", "updated_at": "…", "fields": { "rating": 4 }
    }
  }
}
```

`type` is `post.published`, `post.updated`, `post.unpublished` or, from the settings, `test`. A post that becomes unlisted or a page counts as unpublished. An unpublished one comes with `id`, `slug`, `title` and `url` alone.

They are signed as [Standard Webhooks](https://www.standardwebhooks.com) has it, so its libraries can check them: `webhook-signature` is `v1,` and the Base64 HMAC-SHA256 of `{webhook-id}.{webhook-timestamp}.{body}`. The key is what stands after `whsec_` in the one you were shown, decoded from Base64.

Answer with any 2xx within ten seconds. Otherwise it is tried four more times over about ten minutes, with the same `webhook-id`: take that to tell one you had already.

### Reminders

An address under [Reminders](remind.md) is told what waits for one person, signed and tried again in the same way:

```json
{
  "type": "reminder",
  "timestamp": "2026-05-01T01:00:03.000Z",
  "data": { "kind": "comment", "title": "“First rain”", "body": "New comment from Ada", "url": "https://write.example.com/p/…" }
}
```

`kind` is `due`, `comment`, `agent`, `person` for a request to join, `late` for a scheduled post that did not go out, or `test`. `title` and `body` are in the language that person uses Inkstone in.

## Speech

A post that can be listened to has `audio` in each text that is read out:

```json
{ "url": "https://write.example.com/media/….mp3", "seconds": 252.4,
  "parts": [{ "from": 0, "to": 1.6, "begins": "Therainscomeback" }] }
```

`parts` are the paragraphs in order. `begins` is how the text of each starts, without its spaces and at most 24 letters long, to find it on the page.

Unless Settings, Speech leaves the player to your site, the HTML also begins with `<figure class="ink-speech">`, which holds an `<audio controls>`. `?draws=speech` leaves it out. One line more, and it becomes a player that stays in sight and marks the paragraph being read with `data-being-read`:

```html
<script src="https://write.example.com/speech.js" defer></script>
```

It takes its colours from the text around it, `--ink-paper` for what is behind, and `--ink-font`. A site that draws its own player has to say that the voice is AI: the services ask for it.

A reading can be ready after its post went out. The hook is then called with `"event": "speech"`.

## Blocks in the colours of your theme

Blocks take the type and colour of the text around them, so they fit without doing anything. To make them match, tell them more, in the site's own styles:

```css
body {
  --ink-accent: var(--brand);
  --ink-radius: 4px;
}
```

| Variable | What it is | Without it |
| --- | --- | --- |
| `--ink-accent` | What stands out, such as your side of a chat | the text colour |
| `--ink-on-accent` | Words on that | black or white, whichever reads |
| `--ink-fill` | Behind a card | a breath of the text colour |
| `--ink-line` | Lines around and between | a little of the text colour |
| `--ink-soft` | Quieter words | the text colour, paler |
| `--ink-radius` | Corners | `12px` |
| `--ink-font` | Type | as around it |
| `--ink-serif` | Type for verse | Songti, Noto Serif, Georgia |
| `--ink-space` | Room above and below | `1.5em` to `2em` |

Set them where the theme sets its own colours, or further in. One that is made of the theme's variables, as above, then changes with its dark mode. They do not reach into frames. In a block of your own, write `var(--ink-accent)` and leave the rest to this table.

## Pictures for shared links

A post without a cover still has a picture where its link is shared, drawn by [OGIS](https://github.com/bunizao/ogis). Pick a look under Settings, Sites. With **Title on cover** on, it also draws on the cover of a post that has one. The service gets the title, description, author, first tag, date, the cover it draws on, and your name, logo and accent colour, also of a draft while you look at its share card. It is `https://og.tuuhub.com` until you put the address of your own under All looks, Drawn by; turn Share images off to have none.

What is switched off under **On the image** is not sent. All of it stands in the address, as can any other option of OGIS: `https://og.example.com/api/og?pixelFont=zpix&date=` sets the font and leaves the date off.

Any other service will do whose address says what goes where: `https://img.example.com/{title}.png?by={author}`. The marks are `{title}`, `{excerpt}`, `{site}`, `{author}`, `{avatar}`, `{tag}`, `{date}`, `{icon}`, `{accent}`, `{lang}`, `{image}` for the cover, and `{ts}`, which changes with every version.

For your page's `og:image`, use `seo.image` of the text: the cover, or this picture, or empty. When the look of these pictures or what is on them is changed for the site, the deploy hook is called some 20 seconds later with `"event": "cards"` and its posts. A picture you make from `shareImage` yourself is not the one the share card in the properties shows. `shareImage` stays the cover alone. In the files of a site it is `{share_image}`, and `shareImage` in the package for Astro.

## The day in an address

A post address may have the day a post was published in it, as many a WordPress and every new Hexo has: `https://example.com/{year}/{month}/{day}/{slug}/`. A row for the time zone then appears below it, as the same moment is another day elsewhere.

## The lines on top of a file

For a site made of Markdown files, Inkstone writes the lines on top from a template, under Settings, Sites, Repository. A line with nothing to say is left out.

```yaml
title: {title}
date: {date}
tags: {tags}
cover: { image: {cover}, alt: {cover_alt} }
layout: essay
```

Blanks: `{title}` `{slug}` `{lang}` `{date}` `{updated}` `{description}` `{excerpt}` `{tags}` `{authors}` `{cover}` `{cover_alt}` `{cover_caption}` `{share_image}` `{canonical}` `{featured}` `{noindex}` `{unlisted}` `{access}` `{list}` `{comments}` `{words}` `{former}`, which is a list of the slugs it had before. [A field of your own](sites.md#fields-of-your-own) goes in under its name by itself. To put it elsewhere, write `{fields.rating}` there.

Unlisted posts, and pages without a **Page address**, need a line with `{unlisted}` or `{list}` that the theme goes by. Without one they are not sent.

## Set it up from outside

The first site can be set up without the app: `config.json` in the data folder, mounted as `compose.yaml` shows, or `CONFIG` in `wrangler.jsonc` on Cloudflare. All of it is optional, and what is set in the app goes before it.

```json
{
  "site": {
    "post": "https://example.com/blog/{slug}",
    "translation": "https://example.com/{lang}/blog/{slug}"
  },
  "draft": "https://example.com/draft/{key}/{lang}",
  "preview": "https://example.com/api/preview"
}
```

The deploy hook and the site key are `SITE_HOOK` and `SITE_TOKEN` in the environment.

## Marks your site already has

If your site understands marks that were never made in Inkstone, describe them in `config.json` and they are checked while you write:

```json
{
  "directives": {
    "map": {
      "kind": "block",
      "attributes": {
        "id": { "required": true, "pattern": "^[a-z0-9-]+$" },
        "zoom": { "pattern": "^\\d+$" }
      },
      "label": "Map",
      "about": "A walk, by the id in its address.",
      "from": "^https://example\\.com/walks/(?<id>[a-z0-9-]+)"
    }
  },
  "code": {
    "chart": { "label": "Chart", "about": "One bar per line.", "start": "Monday: 3" }
  }
}
```

`code` is for code blocks that your site draws as something else. A `label` puts a block in the insert menu; `about` and `start` tell agents how to write one. `from` is a pattern for addresses: paste one, or bring in a post with it framed, and the mark is written for you, its attributes taken from the named groups. These always go out as they were written.

## See your blocks while you write

Blocks made in Inkstone are drawn where you write. For the ones only your site can draw, give it an address that shows one:

```json
{ "preview": "https://example.com/api/preview" }
```

It is asked with `POST { "html": "<p>[!map id=…]</p>", "lang": "en" }`, the same HTML a published post would have, with the first site's key as a bearer token. So the answer is often one call to the code your site already renders posts with:

| Answer | What happens |
| --- | --- |
| `{ "html": "<link rel=\"stylesheet\" href=\"https://…\"><div>…</div>" }` | Shown with the styles it brings, and without scripts. Write addresses in full. In the dark theme the page around it is `<html class="dark" data-theme="dark">`. |
| `{ "frame": "https://…/embed?id=1&theme={theme}", "height": 320 }` | A page of its own, scripts and all. It can set its height by posting a message with a `height` to its parent. |
| `{ "problem": "There is no such walk." }` | Said under the source. Goes with either of the others too. |

Styles and fonts may come from the address of the preview and of your posts.
