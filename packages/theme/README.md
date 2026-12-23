# The Inkstone theme

A blog for what is written in [Inkstone](https://github.com/TuuHub/inkstone), in
one of three kinds. `kind` in `src/blog.ts` says which:

- `blog`: a line for each post, by year. Short pieces, pictures and sounds stand
  below them and are read right there. In a post, the contents stand on the left
  and notes on the right.
- `photos`: the pictures come first, uncut, in rows. A post with pictures and few
  words is a set: its words stand at the left while the pictures go by. Tags are
  the groups.
- `essays`: long texts, set like a book. The front page is a list of contents. An
  essay opens with its summary, its chapters are numbered, and notes stand in the
  margin.

All three have Chinese and English, light and dark, a search, a feed and tags.
They use the letters of the system, so that no font has to load and nothing moves
while a page opens. It is an [Astro](https://astro.build) site, and sends no
script that it does not need.

```sh
npm create astro@latest my-blog -- --template TuuHub/inkstone/packages/theme
cd my-blog
npm run dev
```

It opens with a few made-up posts.

## Make it yours

`src/blog.ts` has all there is to set: the kind, the name, the picture and the line
under it, the address, and the languages. The icon is
`public/favicon.svg`; colours and measures are at the top of
`src/styles/page.css`.

## Connect Inkstone

Copy `.env.example` to `.env`. Put in where your Inkstone is and the access key
from Settings, Sites. The examples give way to your posts, tags and pages; pages
stand in the menu in the order they have in Inkstone.

Then build it at any host that knows Astro, such as Cloudflare, Netlify or
Vercel, with the same two variables. In Inkstone, under Settings, Sites, put in
the address of the site and the deploy hook of the host. From then on, Publish
is all it takes. [The manual](https://inkstone.tuuhub.com/docs/astro) goes
through it step by step.

Once your posts are there, delete `src/examples` and `public/example`.

## Without Inkstone

Posts can also be Markdown files in the folder of the kind in
`src/examples`, with the front matter of
those that are there. A translation has the same name in a folder of its
language, such as `en/`.

## Drafts

The theme is all static files, and a draft has to be made when it is asked for.
With an [adapter](https://docs.astro.build/en/guides/on-demand-rendering/), a
page for drafts can be added: see
[the package](https://github.com/TuuHub/inkstone/tree/main/packages/astro#drafts-in-your-own-theme).

## Credits

The theme is [MIT](LICENSE). Pictures of the examples: Sebastian Herrmann, Bernd
Dittrich, Surya Krishna, Tobias Reich, 一只猫的橘, Martin Koloski, Artem, Hussan
Amir, Raelle Cameron, Vino Li, Gabriele Girelli, 五玄土 ORIENTO and Sean D'Auria on
Unsplash.
The rain is by joedeshon, CC0.
