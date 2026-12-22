# For your site

What a site can ask of Inkstone, and what it gets. For a site made with Next.js,
Astro, Hugo or Hexo the [tutorials](../en/start.md) and the
[packages](../../packages) do all of this for you.

## Read the posts

Your site does three things:

1. **Reads the posts.** `GET /api/site/posts` lists what is published, and
   `GET /api/site/posts/{id or slug}` gives one, with
   `Authorization: Bearer <site key>`. A post carries its HTML and Markdown
   per language, tags, credits, and everything for the page's head. With
   `?parts` each text also comes in its order: `styles`, and `parts` with the
   `html` of each, its `markdown` where that says the same, and for a block
   its `module`: `{ "name": "eatery", "fields": { "score": 4 } }`.
2. **Says which version it shows.** Put the post's `release` in the page:
   `<meta name="inkstone-release" content="…">`. Inkstone looks for it to know
   that a version is live.
3. **Checks who calls**, if the hook is more than a deploy button: the
   `X-Inkstone-Signature` header is `sha256=` and the HMAC-SHA256 of the body
   under the site key.

A site that builds itself can report a failed build to
`POST /api/site/releases/{release}` with `{ "state": "failed", "error": "…" }`.

## Show a draft on your own page

Without this, the preview is the built-in reader. To see a post in your theme
before it is out, put the address of your page for drafts under Settings,
Connection, Draft page: `https://example.com/draft/{key}/{lang}`. For the first
site it can also be [set from outside](#set-it-up-from-outside).

That page asks `GET /api/site/drafts/{key}` with `Authorization: Bearer
<site key>`, gets `{ "post": … }` in the shape of a published post, and renders
it like one. A key opens one post for 12 hours. Keep the page out of caches and
search engines, and let it be framed by the address of your Inkstone.

To keep its place while you write, the page talks to the frame around it:

```js
const editor = 'https://your-inkstone';
addEventListener('message', (event) => {
  if (event.origin === editor && event.data === 'inkstone:changed') location.reload();
});
parent.postMessage('inkstone:ready', editor);
```

A page that never says `inkstone:ready` is loaded again from outside instead.

A page with a light and a dark look can take the editor's: the frame's
`window.name` is `inkstone:light` or `inkstone:dark` from the start, and the same
word comes as a message when it changes.

## What the HTML looks like

Blocks go out under the class names Ghost uses, which many themes style:
`kg-image-card`, `kg-gallery-card`, `kg-video-card`, `kg-audio-card`,
`kg-bookmark-card`, `kg-embed-card`, `kg-callout-card`, `kg-toggle-card` (a
`<details>`), `kg-button-card`, with `kg-width-wide` and `kg-width-full`. Lists
of things to do are `contains-task-list`, as on GitHub. The styles of the
built-in reader, `src/server/reader.ts`, are a short start to copy.

## Blocks on your site

They arrive finished: the styles of each kind once, then the block, with what
was filled in around it for whoever wants to do more with it.

```html
<style>.ink-block.ink-eatery .eatery-title{…}</style>
<div class="ink-block ink-eatery" data-block="eatery" data-fields="{&quot;name&quot;:&quot;Ah Po&quot;,&quot;score&quot;:4}">…</div>
```

A site that has a look of its own for some of them gets those as they were
written, `<p>[!eatery name="Ah Po" score=4]</p>`, and draws them itself. Name
them under Settings, Connection, or in what you ask for:

| Asked for | What comes |
| --- | --- |
| `GET /api/site/posts/{id}` | What the settings say; without any, all finished. |
| `?draws=eatery,poem` | These two as written, the others finished. |
| `?draws=cards` | Galleries, callouts and the like without their styles. |
| `?draws=*` | Everything as written. |
| `?plain` | For feeds and mail: no styles, no classes, only what every reader shows. |

A song is `music`: as written it is `[!music id=…]`, its Apple Music number.

When a look changes and the posts are brought up to date, the deploy hook is
called with `"event": "blocks"` and the posts it was about.

A widget is a frame that names its page here and has its height at any width, so
your site needs nothing for it but to allow frames from your Inkstone. One line
more, and it follows the light and dark of your page and grows when something in
it opens:

```html
<script src="https://your-inkstone/widgets.js" defer></script>
```

In feeds and mail, where nothing runs, it is a link with its title.

## Blocks in the colours of your theme

Blocks take the type and colour of the text around them, so they fit without
doing anything. To make them match, tell them more, in the site's own styles:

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

Set them where the theme sets its own colours, or further in. One that is made
of the theme's variables, as above, then changes with its dark mode. They do not
reach into frames. In a block of your own, write `var(--ink-accent)` and leave
the rest to this table.

## Pictures for shared links

A post without a cover still has a picture where its link is shared, drawn by
[OGIS](https://github.com/bunizao/ogis). Pick a look under Settings,
Connection. The service gets the title, description, author, first tag, date,
and your name, logo and accent colour, also of a draft while you look at its
share card. It is `https://og.tuuhub.com` until you put the address of your own
under Share images; empty the row to have none.

Further options of OGIS can stand in the address: `https://og.example.com/api/og?pixelFont=zpix`.

Any other service will do whose address says what goes where:
`https://img.example.com/{title}.png?by={author}`. The marks are `{title}`,
`{excerpt}`, `{site}`, `{author}`, `{avatar}`, `{tag}`, `{date}`, `{icon}`,
`{accent}`, `{lang}` and `{ts}`, which changes with every version.

For your page's `og:image`, use `seo.image` of the text: the cover, or else
this picture, or empty. `shareImage` stays the cover alone. In the files of a site it is
`{share_image}`, and `shareImage` in the package for Astro.

## The lines on top of a file

For a site made of Markdown files, Inkstone writes the lines on top from a
template, under Settings, Connection, Repository. A line with nothing to say is
left out.

```yaml
title: {title}
date: {date}
tags: {tags}
cover: { image: {cover}, alt: {cover_alt} }
layout: essay
```

Blanks: `{title}` `{slug}` `{lang}` `{date}` `{updated}` `{description}`
`{excerpt}` `{tags}` `{authors}` `{cover}` `{cover_alt}` `{cover_caption}`
`{share_image}` `{canonical}` `{featured}` `{noindex}` `{unlisted}` `{list}`
`{comments}` `{words}`.

Unlisted posts need a line with `{unlisted}` or `{list}` that the theme goes by.
Without one they are not sent.

## Set it up from outside

The first site can be set up without the app: `config.json` in the data folder,
mounted as `compose.yaml` shows, or `CONFIG` in `wrangler.jsonc` on Cloudflare.
All of it is optional, and what is set in the app goes before it.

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

The deploy hook and the site key are `SITE_HOOK` and `SITE_TOKEN` in the
environment.

## Marks your site already has

If your site understands marks that were never made in Inkstone, describe them
in `config.json` and they are checked while you write:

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

`code` is for code blocks that your site draws as something else. A `label` puts
a block in the insert menu; `about` and `start` tell agents how to write one.
`from` is a pattern for addresses: paste one, or bring in a post with it framed,
and the mark is written for you, its attributes taken from the named groups.
These always go out as they were written.

## See your blocks while you write

Blocks made in Inkstone are drawn where you write. For the ones only your site
can draw, give it an address that shows one:

```json
{ "preview": "https://example.com/api/preview" }
```

It is asked with `POST { "html": "<p>[!map id=…]</p>", "lang": "en" }`, the
same HTML a published post would have, with the first site's key as a bearer token. So
the answer is often one call to the code your site already renders posts with:

| Answer | What happens |
| --- | --- |
| `{ "html": "<link rel=\"stylesheet\" href=\"https://…\"><div>…</div>" }` | Shown with the styles it brings, and without scripts. Write addresses in full. In the dark theme the page around it is `<html class="dark" data-theme="dark">`. |
| `{ "frame": "https://…/embed?id=1&theme={theme}", "height": 320 }` | A page of its own, scripts and all. It can set its height by posting a message with a `height` to its parent. |
| `{ "problem": "There is no such walk." }` | Said under the source. Goes with either of the others too. |

Styles and fonts may come from the address of the preview and of your posts.
