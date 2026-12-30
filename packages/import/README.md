# @tuuhub/inkstone/import

Reads the posts out of what other places give you to leave with: an export of Ghost or
WordPress, a feed, or a folder of files from Hugo, Hexo, Jekyll, Docusaurus, Obsidian,
Notion or Medium. Whoever they came from, they all look alike afterwards. It needs
nothing else, and never writes or fetches anything.

```sh
npm install @tuuhub/inkstone
```

```ts
import { readShelf, settleHtml } from '@tuuhub/inkstone/import';

const { from, posts, files } = await readShelf([...input.files]);
// from: ['WordPress']

for (const post of posts) {
  post.title; // 'By the sea'
  post.slug; // 'by-the-sea'
  post.publishedAt; // '2024-05-01T08:00:00.000Z', or null for a draft
  post.tags; // [{ name: 'Rain', slug: 'rain' }]
  post.markdown ?? settleHtml(post.html); // the text
}
```

`readShelf` takes what somebody picked or dropped, zips too, and finds out what it is by
looking. `dropped(event.dataTransfer)` gives you the files of a folder that was dropped.
`files` holds the pictures that came along, by their path.

A post also has its authors, excerpt, cover, language, canonical address, what is there for
search engines, and in `more` whatever else it said of itself: all that stood on top of a
file, or WordPress's custom fields. One for members says so in `paywall`, `members` or `paid`,
and its `html` has the line `<!--members-only-->` where the free part ends: publish no more
than what is above it. One that was private or had a password is `closed`, so that you do not
publish it by accident.

## In Node

Node, Bun and Deno have no `DOMParser`, so lend it one, such as that of jsdom. Hand files over
in a map, by their path in the folder:

```ts
import { readFile, readdir } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { readShelf } from '@tuuhub/inkstone/import';

globalThis.DOMParser = new JSDOM('').window.DOMParser;

const paths = (await readdir('blog', { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`);
const { posts } = await readShelf(new Map(await Promise.all(
  paths.map(async (path) => [path, new Blob([await readFile(path)])]),
)));
```

Of the whole folder of a site only what somebody wrote is read. Themes, templates and the
pages the generator made are left out.

## The text

**HTML** comes as the old site had it. `settleHtml` brings it to one set of shapes: those of
[Ghost's cards](https://ghost.org/docs/themes/content/), which many themes can already draw.
A gallery is a `figure.kg-gallery-card` whether it came from a WordPress block, a shortcode
or a figure with two pictures. So it is for films and other embeds, files, buttons, folds,
lists with boxes to tick, code with its language, and footnotes, which become `[^1]`.

| Option | |
| --- | --- |
| `mark` | `(address) => string \| null`: writes an address of your own site as a line instead of an embed |
| `keep` | Marks what has no shape of its own, such as a form or a script, as `<div data-raw-html="…">` |

`settle(element)` does the same to a page that is open. It also reads what Word and Google
Docs put on the clipboard, and `takePasted(element, rtf, take)` gets the pictures out of it.

**Markdown** is brought to what GitHub reads. The shortcodes of Hugo, the tags of Hexo and
Jekyll and the boxes of Docusaurus, VuePress and MkDocs become pictures, addresses, code,
`> [!tip]` and `<details>`. One that is not known stays as it stands. If you write the last
two another way, pass `boxes: { fold, sign }`.

## Links between posts

A link that names a file and not an address, such as `[[Rain]]` or Hugo's `ref`, waits as
`[Rain](<named:Rain>)` until you know where every post will be:

```ts
import { fileFor, finderIn, relink } from '@tuuhub/inkstone/import';

const find = finderIn(posts);
relink(post.markdown, (name) => {
  const found = find(name, post.folder);
  return found && `/blog/${found.post.slug}`;
});

fileFor(files, '../img/sea.png', post.folder); // 'content/img/sea.png', the key in `files`
```

An address in a Ghost export begins with what is in `home`, for you to replace. `keeps` says
how the addresses of the old site's own files begin, which go when the old site does.

## One at a time

| | |
| --- | --- |
| `readGhost(text)`, `readWordPress(text)` | A whole export |
| `readFeed(text, home)` | RSS or Atom. `readOn` goes through its further pages, `patternOf` tells how the site makes addresses |
| `readMarkdown(path, text)`, `readPage(path, html)` | One file |
| `readFront(text)` | What stands on top of a file, and the rest |
| `layOut(posts)` | Folders as notes that lie under one another, as in Obsidian and Notion |
| `embedOf(address)` | What to frame for an address: YouTube, Bilibili, TikTok, Spotify, SoundCloud, NetEase and QQ Music, Apple Podcasts, CodePen, Figma and more |
| `unzip(blob)` | A zip, also one from a Windows that writes names in its own country's letters |

It comes from [Inkstone](https://github.com/TuuHub/inkstone), where it brings whole blogs
over, and is tried on exports that Ghost 6 and WordPress 7 made themselves.
