# Inkstone

A writing app for a blog of your own: an editor that feels quiet, a server that
keeps every version, and a way out to the site that shows the posts.

- **Local first.** The library lives in your browser and on your server at once.
  The app opens and takes what you write without a network, and catches up
  when there is one. Two tabs, two devices: always the same text.
- **What you see is what goes out.** Galleries, films, sound, tables, callouts,
  link cards, songs and footnotes appear, and are changed, where you write. What will not work is said where it is
  written, and stops a post from going out.
- **Blocks of your own.** Say what one is called, what goes in it and how it
  looks. It then has a form to fill in and is drawn where you write, on your
  site, in the feed and in mail, with nothing to install at the other end.
- **For the site you have.** A package for Astro and one for Next.js, Markdown files in the
  repository of a Hugo or Hexo site, plain JSON for anything else. Blocks take
  on the colours, corners and type of the theme, light and dark.
- **From writing to live, watched.** Publishing tells your site, then reads the
  public page until the new version is really there, and says so.
- **Agents are writers too.** Give Claude or ChatGPT the address and let it in,
  with a name and a permission: read, suggest, write, or publish. What one
  changes is marked, and can be taken back in one go without touching what you
  wrote in between.
- **A margin to talk in.** Mark some words and say what is wrong with them; an
  agent reads it, answers, or proposes a change. You see each change in place
  and take it or leave it. Readers see none of this.
- **More than one language, where you want it.** Turn on another language for a
  single post, or for every new one, and write the two side by side.
- **Yours to dress.** Your name and logo in the corner, your accent colour, four
  faces to write in, light and dark.
- **Pictures from anywhere.** Drop them, paste them, give an address, or search
  Unsplash without leaving the page. The photographer is credited for you.
- **Bring what you have.** WordPress, Ghost, Markdown and HTML come in as the
  same blocks you would have made here, not as markup you cannot touch.
- **Notes that stay in.** Next to the site, open spaces of your own for a
  knowledge base or a diary: name them, nest their pages, drag them about. A
  note never goes out; move it into the site's space and it becomes a draft.
- **Hand one note to somebody.** A link opens it without an account, and lets
  them comment in the margin under a name they give. Take the link back and it
  leads nowhere.
- **Write with others.** Let somebody in with a link, for all of it or for some
  spaces. You see each other's carets in the text and type at the same time.
- **As many sites as you have.** Each has its own drafts, address, deploy hook
  and key.
- **See it in your own theme.** The preview is your site's real page, at full
  width, on a phone or beside the text, and follows what you type.
- **Files where you want them.** On your disk, in Cloudflare R2, or in any bucket
  that speaks S3. Change your mind later and no address in a text changes.
- **Take it with you.** One post as Markdown, or everything as a zip that can be
  brought in again.
- Tags, covers, authors, featured, unlisted, search title and description with a preview
  of the result, canonical address, version history.

The interface is in English and Chinese, and follows your browser until you
choose one, there on the page where you sign in or later in the settings.

How to use it is in the manual: [English](docs/en/start.md), [中文](docs/zh/start.md).
The app shows the same pages at `/docs`, and beside a page where you press its
question mark. This README is for running Inkstone and connecting things to it.

## Run it

[Installing Inkstone](docs/en/install.md) goes through it step by step, also on
your own computer to try it. In short:

On a machine of your own, as below, or [at the edge](#at-the-edge) on Cloudflare.

You need Docker, and an address with HTTPS for passkeys.

```sh
# Set ORIGIN in compose.yaml to where your browser will reach it.
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

The last line prints a link that signs you in once. It asks what the site is
called, your name and your email, and how you want to come back: with a passkey,
or with the email and a password. Inkstone sends no mail, so there is nothing to
set up for that; the email is only what you sign in as. Should you ever be locked
out, the same command prints another link.

Settings, Sign-in, is where you change any of it. It also shows the devices you
are signed in on, signs any of them out, and makes a link or a code to scan for
the next one. A device you do not use for 90 days is signed out.

With the server down, a browser that has been here opens the app all the same.
What you write is sent when the server is back.

Everything is in the `/data` volume: the database, the pictures in `media/`
(unless they go to [a bucket](#keep-files-in-a-bucket)),
and a whole copy of the database per day in `backups/`, for two weeks. Copy the
folder somewhere else to be safe.

Moving to another address is a matter of changing `ORIGIN`: pictures in texts and
settings are given the new one when it starts. Passkeys belong to an address, so
add a new one there, by a link; a password goes on working.

## Keep files in a bucket

Settings, Storage takes R2 or any bucket that speaks S3; [Storage](docs/en/storage.md)
says how, and what to look at when it does not work.

It can be set from outside too, with `S3_ENDPOINT`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and if you like `S3_REGION`,
`S3_PREFIX` (a folder) and `S3_PUBLIC_URL`. A bucket connected in the app goes
before that, and its key is in the database, and so in its backups. The backups
themselves are never put in the bucket, which may be open to anybody.

## What happens to your writing

Every letter goes into the browser's own database first and to the server after.
Without a network, or with the server down, you go on writing, close the page,
open it again. When there is a line again the two sides compare what they have.

- People, tabs and devices may write in one text at once, on the line or off it.
  What was put into the same paragraph from two sides is all there.
- When one threw out a paragraph in which another was writing unseen, the text
  can only be one way. The other way is among its versions, and a note says so.
- A post deleted elsewhere comes back if you wrote in it without knowing.
- If you may no longer write somewhere, what had not been sent is handed to you
  as a file.
- If the server is put back to a backup, browsers give it what it has lost and
  they still have.

What nothing here can help with:

- Writing that never left the browser goes with it: when its data is cleared, a
  private window is closed, or the device breaks before there was a line. The
  sidebar says "Offline" for as long as that may be. Safari clears sites after
  seven days of use without a visit to them; an app on the home screen counts
  its own days.
- When the power goes, so may the last second or so of typing.
- Of a title, a tag or a setting changed in two places, the later one stays.

`bun tests/storm.ts 1 100` lets lines drop, pages die and the server stop at
random while several people write, and looks for every word afterwards.

## At the edge

The same Inkstone runs on Cloudflare without a server: the database and the
sockets in a Durable Object, files in R2, the app's pages on their network.

```sh
bun install
# Set ORIGIN in wrangler.jsonc to where your browser will reach it.
bunx wrangler r2 bucket create inkstone-media
bunx wrangler secret put LINK_KEY      # 24 letters or more, that you make up
bun run deploy
curl -X POST https://write.example.com/link -H 'Authorization: Bearer <LINK_KEY>'
```

The last line answers with the link that signs you in, and does so again whenever
you need one. Put `?minutes=` behind it for one that is good for longer, up to a day. What this page calls environment variables are vars and secrets
there, and `config.json` is `CONFIG` in `wrangler.jsonc`.

What is different:

- One upload can be 100 MB at most, or 200 MB on a Business plan. That is
  Cloudflare's limit for a request.
- There is no folder of daily backups. Cloudflare can take the database back to
  any moment of the last 30 days, and Settings, Import and export gives you all of it.
- A bucket other than the R2 one can be connected as well.

To try it on your own machine: `bun run build`, then `bunx wrangler dev --var
ORIGIN:http://localhost:8787`.

## Write with others

Settings, People, Invite: give their email, what they may do and which spaces
they see, and send them the link you get, in whatever way you talk. It works once,
within seven days. They say what they go by, pick a face and choose a passkey or a password.
Faces are drawn, with shapes from [boring-avatars](https://github.com/boringdesigners/boring-avatars)
and colours from [Nice Color Palettes](https://github.com/Jam3/nice-color-palettes), both MIT.

| They may | |
| --- | --- |
| Read | Posts, comments and versions. |
| Comment | Also say something in the margin. |
| Edit | Also write, begin posts, and ask an agent for something. |
| Everything | Also put posts before readers and delete; and, let into every space, change spaces, connections, storage and settings. |

Each can be switched by itself, as for agents. The server sends a page only what is in the
spaces of whoever is signed in there, so what they do not see never reaches their
browser. Who gets in stays with you: only the first person, who set it up, invites
people and connects agents.

Change what somebody may do and it holds at once. Remove them and they are signed out
everywhere; what they wrote stays, under their name. If they cannot get in, make
them a new link.

## Make it yours

Under settings, and the same on every device:

| Setting | What it does |
| --- | --- |
| Logo, name | Top left, on the sign-in page, in the browser tab, and as the installed app. A logo in a single grey on nothing turns light in the dark theme. |
| Accent | Ink by default, so nothing is coloured. A colour of your own is made lighter or darker where it would be hard to read. |
| Writing face | Sans, serif, kai or mono, each with a Chinese and a Latin part. The ones for Chinese load only when chosen. |
| Languages | The one you write in, the others a post may have, and whether new posts start with them. |
| Features | Apple Music songs, AI credits and comments. Your site has to show them, so they start off, and what is off is nowhere in the app. |

The theme is the one setting that stays on the device.

What the code of your site decides is in `config.json` in the data folder: where
posts live, the marks it understands, how to preview them. The rest of this
page is about those. All of it is optional.

## Make your own blocks

Settings, Blocks. Say what you would like, "a book with its cover, author and a
line on it", and give it to an agent:

- **Any chat.** Copy for an agent puts your wish and all there is to know about
  blocks on the clipboard. Paste its answer back on the same page: you see the
  block before you take it, and what is wrong is said with its line.
- **An agent that is connected** at `/mcp` reads the same from
  `how_to_make_a_block`, saves with `save_block`, and the block is there.
- **A coding agent** can keep it as a skill: Skill downloads one.
- **In Inkstone itself**, when it has a model to ask (see `ASK_URL` below).

The page of a block has the same box for changes, a form, and the code. That is
one file, and all of the block:

```html
---
block: eatery
label: Restaurant
icon: 🍜
form: mark
fields:
  - { key: name, label: Name, type: text, required: true }
  - { key: score, label: Score, type: number, min: 1, max: 5 }
  - { key: photo, label: Photo, type: picture }
example: '[!eatery name="Ah Po" score=4]'
---

{{#if photo}}<img src="{{photo}}" alt="{{name}}">{{/if}}
<h3>{{name}}</h3>
{{#if score}}<p>{{stars score}}</p>{{/if}}

<style>
h3 { margin: 0; }
</style>
```

`frame: https://maps.example.com/embed/{id}` instead of HTML puts a page there,
for what needs scripts. `from: [https://maps.example.com/at/{id}]` turns such an
address into the block when it is pasted. The rest is in
[guide.ts](src/shared/blocks/guide.ts), which is what agents are given.

There are three ways to write one: a line, `[!eatery …]`; a code block in its
language, for one thing per line; and a quote that begins with `[!poem] Title`,
for text with everything text can have.

A block cannot bring a script, reach outside its own box, or style anything but
itself, so one from a stranger is safe to take in. Export, in the menu of a
block, gives its file; Import takes one, and so does pasting it on the list.

A published post keeps the look it went out with. After a change, the page of
the block offers to bring the posts that have it up to date.

## Put in what Claude made

A chart to hover over, a small simulation, a drawing that moves: what Claude
makes as an artifact or shows in a chat goes into a text as it is. It is made
for that one place, so it is in no list; a block is for what comes back.

- **Paste its code** into the text, or drop the `.jsx` or `.html` file there. A
  React component or HTML, either will do. Undo gives you the code instead.
- **Say what you want**: type `/`, Widget. What you write there goes to an agent,
  with what stands around it, and its answer is pasted back in the same place.
- **An agent that is connected** has `make_widget` and puts it in by itself.

What is wrong is said with its line. The code stays with the text: open it, change
it, or say what should be different.

React, recharts, lucide-react, motion, d3, three, chart.js, mathjs, lodash,
papaparse, Tailwind and the usual parts of shadcn/ui are there. HTML that loads a
library or a Google font has it brought in once, and is given it from here after
that. It runs in a frame of its own, so it cannot see or change the page around
it, whoever wrote it. It cannot ask for data either: `fetch` and `window.claude`
do not work. Pictures from https addresses do.

## Bring your posts

WordPress, Ghost, Markdown and HTML, under Settings, Import and export. What to
take from each, and what does not come along, is in
[Import and export](docs/en/transfer.md).

`tests/exports` holds an export of each, made by Ghost 6.85 and WordPress 7.2
from posts with everything their editors have.

## Connect your site

Without a site, posts appear at `/read` on Inkstone itself. To have them on a
site of your own, open Settings, Connection:

| Row | What to put there |
| --- | --- |
| Post address | Where a post ends up, such as `https://example.com/blog/{slug}`. |
| Translation address | The same for a translation: `https://example.com/{lang}/blog/{slug}`. |
| Deploy hook | Called with `POST` when a post goes out or comes back in. |
| Share images | Draws the picture shared links show for a post without a cover. See below. |
| Site key | Lets your site read what is published, and signs those calls. |

New space, Site opens another one, with its own drafts, address, hook and key.
Each key reads only the posts of its own site.

The first site can be set up from outside instead: `site.post` and
`site.translation` in `config.json`, mounted as `compose.yaml` shows, with
`SITE_HOOK` and `SITE_TOKEN` in the environment. What is set in the app goes
before that. Hooks and keys set in the app are in the database, and so in its
backups: keep the folder to yourself.

How the posts get there depends on what your site is made with:

| Made with | What to do |
| --- | --- |
| Astro | Put in [the package](#astro). |
| Hugo, Hexo, or anything else that reads Markdown files | Connect [its repository](#hugo-hexo-and-other-sites-made-of-files). |
| Next.js, or anything else that runs JavaScript | Put in [the package for it](packages/site/README.md). |
| Something of your own | Read them from [the API](#from-the-api). |

From nothing to a published post, step by step, for [Next.js](docs/en/nextjs.md),
[Astro](docs/en/astro.md), [Hugo](docs/en/hugo.md) and [Hexo](docs/en/hexo.md).
Neither package is on npm yet; those pages say how to make them from here.

### Astro

```sh
npm install inkstone-astro
```

```ts
// src/inkstone.ts
import { inkstone } from 'inkstone-astro';

export const ink = inkstone({ url: 'https://your-inkstone', key: import.meta.env.INKSTONE_KEY });
```

```ts
// src/content.config.ts
const blog = defineCollection({ loader: ink.posts(), schema: … });
```

The collection stays what it was to the rest of the site: `getCollection`,
`render` and the theme's pages need no change. More in
[the package](packages/astro/README.md), also on drafts.

### Hugo, Hexo and other sites made of files

Under Settings, Connection, Repository, give the address of the site's
repository at GitHub, Gitea or Forgejo, and an access token that may write to
its contents (on GitHub a fine-grained one, Contents: Read and write, for that
repository alone). Inkstone tries both, sees what the site is made with, and
finds the folder its posts are in.

From then on each post that goes out is one commit, and so is one that comes
back in. Whatever builds the site when somebody pushes builds it now too. Only
files that Inkstone wrote are ever changed or taken away. One that somebody has
changed there since, or that was there before, stays as it is and the post says
so: delete the file to have it written again. "Send all posts" writes
what is already out.

- **The text is Markdown** as far as Markdown can say it, so headings, code and
  pictures are the theme's own. Blocks stand in it as finished HTML.
- **For Hugo** a small shortcode, `layouts/shortcodes/inkstone.html`, comes along
  and lets that HTML through. Nothing in the site's settings has to change.
- **The file and the lines on top** can be changed, as themes differ:
  `content/posts/{slug}.{lang}.md`, and YAML with blanks to fill in. A line with
  nothing to say is left out.

  ```yaml
  title: {title}
  date: {date}
  tags: {tags}
  cover: { image: {cover}, alt: {cover_alt} }
  layout: essay
  ```

  Blanks: `{title}` `{slug}` `{lang}` `{date}` `{updated}` `{description}`
  `{excerpt}` `{tags}` `{authors}` `{cover}` `{cover_alt}` `{cover_caption}`
  `{share_image}` `{canonical}` `{featured}` `{noindex}` `{unlisted}` `{list}` `{comments}`
  `{words}`.
- **Unlisted posts** need a line with `{unlisted}` or `{list}` that the theme
  goes by, as Hugo does. Without one, as in Hexo, they are not sent: better no
  page than one in every list.
- **The usual language** of your settings has no `{lang}` in its file's name;
  translations do. To Hexo they are posts of their own.
- **Pictures** stay with Inkstone, or in [a bucket](#keep-files-in-a-bucket) with
  a public address. Your readers need to reach one of them.

Set the post address too, as the site makes it. Every page carries its version,
so Inkstone sees when it is live.

### From the API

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

### Pictures for shared links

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

### Show a draft on your own page

Without this, the preview is the built-in reader. To see a post in your theme
before it is out, put the address of your page for drafts under Settings,
Connection, Draft page: `https://example.com/draft/{key}/{lang}`. For the first
site it can also be `draft` in `config.json`.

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

### What the HTML looks like

Blocks go out under the class names Ghost uses, which many themes style:
`kg-image-card`, `kg-gallery-card`, `kg-video-card`, `kg-audio-card`,
`kg-bookmark-card`, `kg-embed-card`, `kg-callout-card`, `kg-toggle-card` (a
`<details>`), `kg-button-card`, with `kg-width-wide` and `kg-width-full`. Lists
of things to do are `contains-task-list`, as on GitHub. The styles of the
built-in reader, `src/server/reader.ts`, are a short start to copy.

### Blocks in the colours of your theme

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

### Blocks on your site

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

### Marks your site already has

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

### See your blocks while you write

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

## Pictures from Unsplash

Make an application at [unsplash.com/oauth/applications](https://unsplash.com/oauth/applications)
(it is free) and give its Access Key to the server as `UNSPLASH_ACCESS_KEY`. A
new application may ask 50 times an hour, 1,000 once Unsplash has approved it.

Inkstone keeps to [their rules](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines):
the key never reaches a browser, pictures come from Unsplash's own addresses,
the caption names the photographer, and Unsplash hears which ones you use. A
cover's photographer is in the published post as `shareImageBy`, for your site
to show.

## Ask while you write

Writing help lists what the editor understands. With a model behind it, it also
answers questions. Any service with an OpenAI-style chat address will do:

| Variable | |
| --- | --- |
| `ASK_URL` | The address of its chat completions. |
| `ASK_KEY` | The key, sent as a bearer token. |
| `ASK_MODEL` | The model's name there. |

## Connect an agent

Give it the address `https://your-inkstone/mcp`:

- **Claude** and **ChatGPT**: add it as a custom connector.
- **Claude Code**: `claude mcp add --transport http inkstone https://your-inkstone/mcp`,
  then `/mcp` to sign in.
- **Anything else** that speaks MCP over HTTP works the same way.

A page of yours opens, says who asks and where it goes back to, and you choose
what it may do. Change that or disconnect it under Settings, MCP.

A client that cannot open a browser takes a key instead: Settings, MCP,
Connect with a key. It goes in the `Authorization` header as a bearer token.

| It may | |
| --- | --- |
| Read | Posts, and what is said beside them. |
| Suggest | Also comment, and propose changes. The text only changes when you take one. |
| Edit | Also change texts and fields at once, and begin posts. |
| Everything | Also put posts before readers, delete, and change spaces, connections, storage and settings. |

Each of these can also be switched by itself: one that may edit and publish, say,
but not delete.

An agent works in Markdown, with `:::gallery`, `:::callout`, `:::widget` and the
like for what Markdown has no signs for. Its edits go into the open document live, and the
parts it did not touch stay exactly as they were. What you wrote while it worked
stays too, even when it sends the whole text back. Where you both changed the
same paragraph yours stands, and what the agent wanted waits beside it as a
suggestion. One without permission to publish can ask you to.

### Ask it something

A comment in the margin is put to one agent, or to none. Under it you see
whether the agent has it, is looking, or is not listening. To have one listen,
tell it to in your own words, such as "listen for my comments in Inkstone and
answer each as it comes". It then does one of these:

- It subscribes to the event `comment.created` of
  [MCP Events](https://modelcontextprotocol.io/extensions/events/overview), and
  a comment starts a turn of its own. Poll, stream and webhook are all there.
  Which clients can do this is still changing; Claude Code from 2.1.345 wants
  `CLAUDE_CODE_EXPERIMENTAL_MCP_EVENTS=1` and the server added with
  `claude mcp add`. A webhook needs your server to reach the open web.
- It calls the tool `wait_for_comments`, which comes back when there is one.
  Any client can, for as long as its turn lasts.

What was said while nobody listened waits, and `list_comments` with `for_me`
shows it.

## Work on it

```sh
bun install
bun run dev     # the app on :4681, the server on :4680
bun run demo    # the same, with something in it
bun test
bun run check
```

### The demo

`bun run demo` fills a folder of its own, `data/demo`, the first time, and says
how to sign in. What you write in `data` stays as it is. `bun run demo --fresh`
throws the demo away and makes it again; it comes out the same for everybody.

- **雨季总会再来 / The Rains Come Back** is one article in two languages with a
  bit of everything in its place: five widgets, film, sound, a chat, a poem.
- **One of Everything** has each kind of content in every form it can take. Look
  here after a change to how something is drawn.
- **样样都坏了一点** is a draft in which something is wrong with every block.
- The others are long, titled at length, in many scripts, unlisted, put away,
  changed since they went out, or waiting for a yes to an agent. There are notes
  under notes, one of them shared, and a second site.

It is all in `demo/`, as Markdown that names its pictures and widgets by path.
**A new kind of content, or a new form of one, goes into
`demo/posts/one-of-everything.md`**: `tests/demo.test.ts` fails until each is
there. Nothing in the demo is about anybody. Pictures and sounds are free to pass
on, and `demo/media/credits.ts` says whose they are.

The same demo can stand open to everybody. `docker build --target demo` makes a
server where whoever says what to call them at the door has a copy of their own,
which is deleted when they have been away for a day; the sidebar has a button to
start over. Give it `ORIGIN`, a volume at `/data`, and something in front that
speaks https. Its address brings `demo/share.png` when it is passed on; other
installs have no card. Nobody sees what another writes: without the cookie of a
copy there is only the demo itself, to be read. The pictures, sounds and film
are there once for all of them, and nobody can put in files of their own: a
picture somebody adds stays in their browser. A visitor can write 8 MB, an
address gets 20 copies an hour, and there are 300 at most; the server asks no
address that a visitor names, so buckets, repositories and hooks do not connect
there. Behind a proxy, name the header it puts a visitor's address in as
`ADDRESS_HEADER`, such as `CF-Connecting-IP`, or all of them count as one. All
of it is in `demo/visitors.ts`. `demo/compose.yaml` runs it with limits on
memory and processor, for Dokploy and the like.

`src/shared` is what both sides agree on, `src/server` the server,
`src/client` the app. In the server, `machine.ts` is what is only true with Bun
and a disk, `edge.ts` what is only true on Cloudflare; the rest runs on both, so it
uses neither `Bun` nor `node:fs`, and starts nothing when a module loads.
`tests/whole.ts` walks through a running one from outside, whichever it is. Posts, tags and settings travel as small changes with a
number each; texts are [Yjs](https://yjs.dev) documents.

Requests come in through [Hono](https://hono.dev), a file per subject in
`src/server/doors`. A route names who may use it before it says what it does. In
the app, `route.ts` has every address, and links are made with `to` from there;
`answers.ts` has what the server is asked while somebody looks at it.

The manual is Markdown in `docs/`, a file per page and language. Name a new page
in `SHELF` in `src/client/Docs.tsx`; one called like a page of settings (`sites`,
`agents`, `blocks`) gives that page its question mark. A change to what somebody
sees or does belongs in the same commit as the change to its page.

Colours, faces and spacing are custom properties at the top of
`src/client/styles.css`. To add a setting, give it a type, a default and a check
in `src/shared/model.ts`; it is then stored, synced and refused when wrong like
the others. A kind of block with a form of its own is a node view in
`src/client/editor`; what somebody defines is read, checked and drawn by
`src/shared/blocks`, the same on both sides.
