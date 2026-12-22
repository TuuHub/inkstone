# Inkstone

A writing app for a blog of your own: an editor that feels quiet, a server that
keeps every version, and a way out to the site that shows the posts.

- **Local first.** The library lives in your browser and on your server at once.
  The app opens and takes what you write without a network, and catches up
  when there is one. Two tabs, two devices: always the same text.
- **What you see is what goes out.** Songs, pictures, footnotes, link cards and
  AI credits appear as you write them. What will not work is said where it is
  written, and stops a post from going out.
- **From writing to live, watched.** Publishing tells your site, then reads the
  public page until the new version is really there, and says so.
- **Agents are writers too.** Each has a name, a key and a permission: read,
  write, or publish. What one changes is marked, and can be taken back in one
  go without touching what you wrote in between.
- **More than one language, where you want it.** Turn on another language for a
  single post, or for every new one, and write the two side by side.
- **Yours to dress.** Your name and logo in the corner, your accent colour, four
  faces to write in, light and dark.
- **Pictures from anywhere.** Drop them, paste them, give an address, or search
  Unsplash without leaving the page. The photographer is credited for you.
- Tags, covers, featured, unlisted, search title and description with a preview
  of the result, canonical address, version history, Ghost import.

The interface is in Chinese for now.

## Run it

You need Docker, and an address with HTTPS for passkeys.

```sh
# Set ORIGIN in compose.yaml to where your browser will reach it.
docker compose up -d
docker compose exec inkstone bun build/server/link.js
```

The last line prints a link that signs you in once. Add a passkey under
settings, and you will not need another.

Everything is in the `/data` volume: the database, the pictures in `media/`,
and a whole copy of the database per day in `backups/`, for two weeks. Copy the
folder somewhere else to be safe.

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

## Connect your site

Without a site, posts appear at `/read` on Inkstone itself. With one, write a
`config.json`, mount it as `compose.yaml` shows, and restart:

```json
{
  "site": {
    "post": "https://example.com/blog/{slug}",
    "translation": "https://example.com/{lang}/blog/{slug}"
  }
}
```

and set two variables in the environment:

| Variable | What it is for |
| --- | --- |
| `SITE_HOOK` | Called with `POST` when a post goes out or comes back in. A deploy hook will do. |
| `SITE_TOKEN` | Any long random text. Signs those calls, and lets your site read what is published. |

Your site then does three things:

1. **Reads the posts.** `GET /api/site/posts` lists what is published, and
   `GET /api/site/posts/{id or slug}` gives one, with
   `Authorization: Bearer $SITE_TOKEN`. A post carries its HTML and Markdown
   per language, tags, credits, and everything for the page's head.
2. **Says which version it shows.** Put the post's `release` in the page:
   `<meta name="inkstone-release" content="…">`. Inkstone looks for it to know
   that a version is live.
3. **Checks who calls**, if the hook is more than a deploy button: the
   `X-Inkstone-Signature` header is `sha256=` and the HMAC-SHA256 of the body
   under `SITE_TOKEN`.

A site that builds itself can report a failed build to
`POST /api/site/releases/{release}` with `{ "state": "failed", "error": "…" }`.

### Marks of your own

A song goes out as a paragraph with `[!music id=…]`, its Apple Music number. If
your site understands more marks, like `[!youtube id=…]`, describe them and
Inkstone checks them while you write:

```json
{
  "directives": {
    "youtube": {
      "kind": "block",
      "attributes": {
        "id": { "required": true, "pattern": "^[A-Za-z0-9_-]{11}$" },
        "start": { "pattern": "^\\d+$" }
      },
      "label": "YouTube",
      "about": "A video, by the id in its address."
    }
  },
  "code": {
    "chat": { "label": "Chat", "about": "One line per message.", "start": "me: hello" }
  }
}
```

`code` is for code blocks that your site draws as something else. A `label` puts
a block in the insert menu; `about` and `start` tell agents how to write one.

### See your blocks while you write

Give Inkstone an address that shows a block, and it takes the place of the
source in the text. The source comes back when the caret is in it.

```json
{ "preview": "https://example.com/api/preview" }
```

It is asked with `POST { "html": "<p>[!youtube id=…]</p>", "lang": "en" }`, the
same HTML a published post would have, with `SITE_TOKEN` as a bearer token. So
the answer is often one call to the code your site already renders posts with:

| Answer | What happens |
| --- | --- |
| `{ "html": "<link rel=\"stylesheet\" href=\"https://…\"><div>…</div>" }` | Shown with the styles it brings, and without scripts. Write addresses in full. In the dark theme the page around it is `<html class="dark" data-theme="dark">`. |
| `{ "frame": "https://…/embed?id=1&theme={theme}", "height": 320 }` | A page of its own, scripts and all. It can set its height by posting a message with a `height` to its parent. |
| `{ "problem": "There is no such video." }` | Said under the source. Goes with either of the others too. |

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

## Connect an agent

Settings, Agent, give it a name. Inkstone prints the command for Claude Code;
any other client that speaks MCP over HTTP uses the same address,
`https://your-inkstone/mcp`, with the key as a bearer token.

An agent works in Markdown. Its edits go into the open document live, and the
parts it did not touch stay exactly as they were. One without permission to
publish can ask you to.

## Work on it

```sh
bun install
bun run dev     # the app on :4681, the server on :4680
bun test
bun run check
```

`src/shared` is what both sides agree on, `src/server` the server,
`src/client` the app. Posts, tags and settings travel as small changes with a
number each; texts are [Yjs](https://yjs.dev) documents.

Colours, faces and spacing are custom properties at the top of
`src/client/styles.css`. To add a setting, give it a type, a default and a check
in `src/shared/model.ts`; it is then stored, synced and refused when wrong like
the others. A kind of block with a form of its own is a node view in
`src/client/editor`.
