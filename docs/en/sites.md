# Connection

Until a site is connected, posts appear at `/read`, on Inkstone itself. How to connect yours, step by step:

- [Next.js](nextjs.md)
- [Astro](astro.md)
- [Hugo](hugo.md)
- [Hexo](hexo.md)

Anything else made of Markdown files is connected as Hugo and Hexo are. A site of your own making reads the posts [from the API](https://github.com/TuuHub/inkstone/blob/main/docs/reference/site.md).

## What the rows are for

| Row | What it does |
| --- | --- |
| Post address | Where your site shows a post, with `{slug}` in the place of its name. Inkstone looks there to see whether a post is live. |
| Translation address | The same for a translation, with `{lang}` as well. |
| Draft page | A page of your site that shows drafts, so that the preview has your own design. |
| Share images | Draws the [picture for shared links](publish.md#the-picture-where-it-is-shared). |
| Repository | Where Inkstone writes the posts, for Hugo, Hexo and the like. |
| Deploy hook | An address that is called when a post goes out or comes back. It builds the site anew. |
| Site key | Lets your site read the posts. Not needed with a repository. |
| Drawn by the site | Blocks that your site has a look of its own for. |

## More than one site

**Add site** opens another, with drafts, addresses and a key of its own. A key reads the posts of its own site only.
