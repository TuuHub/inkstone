# Sites

Until a site is connected, posts appear at `/read`, on Inkstone itself. How to connect yours, step by step:

- [Next.js](nextjs.md)
- [Astro](astro.md)
- [Hugo](hugo.md)
- [Hexo](hexo.md)
- [Ghost](ghost.md)

Anything else made of Markdown files is connected as Hugo and Hexo are. A site of your own making reads the posts [from the API](api.md).

## A site you have already

Under **Settings, Sites**, press the + and give its address. Inkstone reads its name, its icon and its feed, and can bring the posts in from there. They keep their addresses, and count as published.

A feed in several pages is read to the last one, which brings all the posts of a WordPress site. Many others only give the latest. To bring all of theirs, [import an export](transfer.md) of the old site. For a site made of files, give the address of its repository instead.

## A site that says it itself

When your site hands out a file at `/.well-known/inkstone.json`, its address is all you give Inkstone. Everything in the file can be left out:

```json
{
  "name": "Rain Check",
  "posts": "/blog/{slug}/",
  "translations": "/{lang}/blog/{slug}/",
  "pages": "/{slug}/",
  "drafts": "/draft/{key}/{lang}",
  "time_zone": "Asia/Shanghai",
  "draws": ["cards"],
  "fields": [{ "key": "rating", "label": "Rating", "type": "number" }]
}
```

- Put it where the site keeps what it hands out as it is: `public` in Astro and Next.js, `static` in Hugo. If it has to be elsewhere, say so in the head of the front page: `<link rel="inkstone" href="/inkstone.json">`.
- For a site that is here already, type its address into **Post address**, such as `example.com`.
- Empty rows then show in grey what the file says. What you put into a row goes before it.
- Everybody can read the file, so keep keys and deploy hooks out of it. Its addresses have to be at the same site.
- Inkstone reads it again when a post goes live and when you open the settings. While the file is missing or has a mistake, the last good one counts.

## What the rows are for

The addresses of translations, pages and drafts are under **Other addresses**. Most sites need none of them.

| Row | What it does |
| --- | --- |
| Post address | Where your site shows a post, with `{slug}` in the place of its name. Inkstone looks there to see whether a post is live. With the date in it: `{year}`, `{month}` and `{day}`. |
| Time zone | Only with the date in the address: where a day begins and ends. The same as on your site. |
| Translation address | The same for a translation, with `{lang}` as well. |
| Page address | Where your site has its [pages](publish.md#pages), such as `https://example.com/{slug}`. Empty when they are among the posts. |
| Also public on Inkstone | Whether anybody can also read your posts on Inkstone's own pages, under `/read`, with a feed. It is there once your site has an address of its own. |
| Markdown for agents | Whether agents get your published posts [as Markdown](#posts-for-agents). |
| Draft preview | A page of your site that shows drafts. Without one, the preview puts the draft into [a page you have published](#the-preview-in-your-own-design). |
| Share images | Draws the [picture for shared links](publish.md#the-picture-where-it-is-shared). |
| Repository or Ghost | Where Inkstone sends the posts: the repository of a site by Hugo, Hexo and the like, or your [Ghost](ghost.md). |
| Deploy after publishing | Calls an address, the deploy hook, when a post goes out or comes back. It builds the site anew. |
| Access key | Lets your site read the posts. Not needed with a repository or Ghost. |
| Drawn by the site | Blocks that your site has a look of its own for. |
| Fields | What your site asks of each post [besides](#fields-of-your-own). |
| Notifications | Who else is told [when a post is out](#tell-others). |

## The preview in your own design

Once your site has a published post, the preview borrows its page and puts the draft in its place. There is nothing to install.

Parts of the page may still speak of the other post, such as its tags and its number of words. The colours in code may differ a little, and scripts of your theme do not run. A site with a **Draft preview** of its own shows drafts exactly.

## When the preview is not like your site

Then Inkstone could not read your posts there, and shows the draft in its built-in look. The usual reasons:

- **Something keeps programs out**, such as bot protection. Let requests with the user agent `inkstone` through, in Cloudflare with a custom rule that skips the others. Inkstone also needs that to see whether a post is live, and for link cards of your own pages. Anybody can call themselves that. A site that has code of its own can [check that it is really your Inkstone](api.md#let-inkstone-in).
- **The page is only made in the browser**, by scripts. Inkstone does not run them.

Or give your site a page for drafts. It does without borrowing, shows every detail as readers will get it, and follows what you type. For [Astro](astro.md#see-drafts-in-your-own-design) and [Next.js](nextjs.md#see-drafts-in-your-own-design) the code is ready. For anything else that makes pages when they are asked for, hand this to a coding agent in your site's repository. The address in it has to be that of your Inkstone:

```text
I write my posts in Inkstone at https://write.example.com. Give this site a page
that shows a draft exactly like a published post.

- Read https://inkstone.tuuhub.com/docs/api first, "Show a draft on your own page".
- The page is /draft/{key}/{lang}, made anew for each request. It gets the draft
  from Inkstone with the site key in the variable INKSTONE_TOKEN, on the server
  only, and answers 404 when Inkstone does.
- Use the components of a published post, not a copy of them. Leave out
  comments, statistics and whatever counts visits.
- No cache, no search engines. Only my Inkstone may put it in a frame.
- Follow the editor: load again when the text changes, keep the place, and take
  its light or dark look.
- Say where it is in /.well-known/inkstone.json, under "drafts".
- Then open a published post and its draft page side by side, compare every kind
  of block, and mend what differs. Tell me what I have to set myself.
```

The site key is under **Access key**. Once the site is online again, open **Settings, Sites**, and the preview is your own page. A site that is only files, as by Hugo or Hexo, has nothing to make such a page with, and stays with the borrowed one.

## Posts for agents

An agent that reads a post for somebody, such as Claude Code or Cursor, gets it as Markdown: the text without the page around it, in standard Markdown. Numbers of figures and the works you cite are written out, a chat is who said what, and films and files are links. On top and at the end it says who wrote the post and where the original is.

On Inkstone's own pages this is there already:

- `/read/first-rain.md` is the post `first-rain`, and `/read/first-rain/zh.md` its Chinese translation. The page itself says so in its head.
- An agent that asks the usual address for Markdown gets it there. Browsers get the page as before.
- `/llms.txt` lists all posts and pages.

A site of your own does the same with a few lines, for [Next.js](nextjs.md#posts-for-agents), [Astro](astro.md#posts-for-agents) or anything that reads [the API](api.md).

Only published posts are given out, never drafts, notes or comments. Search engines are told that the page is the original. Agents without the link to an unlisted post do not hear of it. To give out none of this, turn off **Markdown for agents**.

## Fields of your own

A site of book reviews wants a rating, one about travel a place. **Add field** under **Fields** makes one: what it is called, and what it takes, such as words, a number, a choice or a picture. Every post of that site then asks for it, under **Fields** in the panel beside the text.

- **Name for the site** is what your site knows it by. Use a name such as `rating`, and leave it once your theme goes by it.
- **Required** keeps a post from going out while the field is empty.
- An answer holds for every language of the post.
- Readers get a new answer when the post is next published.
- A deleted field leaves its answers in the posts. Make it again under the same name, and they are back.

Your site shows them in its own way:

| Site | Where they are |
| --- | --- |
| Hugo, Hexo | Among the lines on top of each page, such as `rating: 4`. In Hugo that is `.Params.rating`. |
| Astro | In `post.data`, once `schema` names them: `rating: z.number().optional()`. |
| Next.js | `post.fields.rating`. |
| Your own | `fields` in [the API](api.md). |

The pages of Inkstone itself at `/read` do not show them.

## Tell others

Under **Notifications**, **Add address** takes the webhook of whoever is to hear of a post once readers have it:

- **Slack, Discord, Feishu, Lark:** the channel gets the title and the link of each new post. Changes to it are not announced. If the Feishu or Lark bot asks for a keyword, it has to be in every title, so choose another of its safety settings. Its signature is not supported.
- **Anything else**, such as Zapier, n8n or a program of your own: a [signed event](api.md#events) for each new, changed and unpublished post.

**Send test** in the menu of an address shows whether it works. Unlisted posts are never announced.

The **Deploy hook** is something else: it is called right away, so that the site is built.

## More than one site

The + opens another, with drafts, addresses and a key of its own. A key reads the posts of its own site only.
