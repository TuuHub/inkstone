# @tuuhub/inkstone/typst

Puts a text on paper with [Typst](https://typst.app). The HTML of a post becomes the source somebody would have written by hand, and the browser makes a PDF of it: real pages with footnotes, numbered figures and formulas, no server, and no more letters fetched than the text has, also in Chinese. What somebody wrote in Typst comes back as Markdown.

```sh
npm install @tuuhub/inkstone
```

```ts
import { toTypst } from '@tuuhub/inkstone/typst';

const { main, pictures } = toTypst({
  title: 'On Rain',
  authors: ['Ada Lovelace'],
  date: 'March 4, 2026',
  html: '<h2>Clouds</h2><p>It <strong>rained</strong>[^1].</p><p>[^1]: All day.</p>',
  setup: { look: 'academic', paper: 'a4', contents: true },
});
```

`main` is the source, and `pictures` says where the pictures it names are: `{ 'pictures/1.png': 'https://…' }`. Put them there, and `typst compile` takes it as it is. This much needs no browser.

It reads headings, lists, things to do, tables, quotes, code, pictures with captions, drawings in SVG, footnotes as `[^1]`, and the cards of Ghost. A film becomes its first picture, and an embedded page a link. Formulas are read from MathML, and said the short way where KaTeX or Temml wrote it: `$a/b + root(3, x)$`.

## A PDF in the browser

Typst and the fonts have to lie where your page can fetch them. Install what you want, and say in which folder:

```sh
npm install @myriaddreamin/typst-ts-web-compiler@0.7.0 @myriaddreamin/typst-ts-renderer@0.7.0
npm install @fontsource/inter @fontsource/stix-two-math @fontsource/noto-sans-sc
npx @tuuhub/inkstone typst public/typst
```

```ts
import { openTypst } from '@tuuhub/inkstone/typst/browser';

const typst = openTypst('/typst');
const { pdf } = await typst.pdf({ main, pictures });
```

Or show the pages before anybody asks for the PDF:

```ts
const { pages } = await typst.lay({ main, pictures });
const bitmap = await typst.draw(0, devicePixelRatio);
canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
```

`pages` has the size of each in points. Typst runs in a worker, so the page never waits for it. It is 11 MB, fetched the first time somebody asks, and it goes away three minutes after the last. Files are named by what is in them, so a server may tell browsers to keep all but `letters.json` and `worker.js` for good.

- **Fonts** come in slices of a few hundred letters. A page of English takes about 160 KB of them, a page of Chinese about 700 KB. Words drawn in an SVG picture are set with them too. `lacks` in the answer has the letters no font there knows.
- **A picture from another site** has to allow yours to read it (CORS). One that cannot be read is a grey box, and the reason is in the console.
- **A Content-Security-Policy** needs `'wasm-unsafe-eval'` in `script-src`, and `blob:` in `img-src` to show pages with an SVG on them.
- **`openTypst(folder, { worker, idle })`**: `worker` starts it another way, such as `() => new Worker(new URL('@tuuhub/inkstone/typst/worker', import.meta.url), { type: 'module' })` where your bundler should have it, and `idle` is how long it stays, in milliseconds.

| `font` | Packages |
| --- | --- |
| `sans` | `@fontsource/inter`, `@fontsource/noto-sans-sc` |
| `serif` | `@fontsource/source-serif-4`, `@fontsource/noto-serif-sc` |
| `kai` | `@fontsource/source-serif-4`, `lxgw-wenkai-webfont` |
| `mono` | `@fontsource/geist-mono`, `@fontsource/noto-sans-sc` |

Formulas need `@fontsource/stix-two-math`, and code looks best with `@fontsource/geist-mono`. Where a font is not installed, one that is takes its place.

## How the pages look

`setup` has only what differs from usual, so it can be kept with a text.

| | |
| --- | --- |
| `look` | `plain`, `academic`, `worksheet` for homework, or `book`. Each is a whole design, from the title to the quotes |
| `paper`, `margins` | `a4`, `a5`, `b5`, `letter`; `narrow`, `usual`, `wide` |
| `font`, `size`, `spacing` | A font from above, points, lines |
| `indent`, `columns` | First lines set in, and one column or two |
| `cover`, `contents` | A page for the title, and a list of what is in it |
| `header`, `footer` | Words with `{title}`, `{author}`, `{date}`, `{page}` and `{pages}` in them. `\|` parts left, middle and right |

`setUp(setup, { size: 12 })` changes some of it and leaves out what is as usual, `settled(setup)` fills in the rest, and `isSetup(value)` says whether something is one.

What a text says of itself goes under its title with `facts: [{ name: 'Course', value: 'Physics' }]`. With `numbering: 'sections'` headings count 1, 1.1, with `'questions'` Question 1 in the language of the text, and with `'Part {n}'` or `'第{一}章'` as you like.

## Typst as Markdown

```ts
import { fromTypst, texOf, typstOf } from '@tuuhub/inkstone/typst';

const [paper] = fromTypst({ 'main.typ': source, 'parts/one.typ': more, 'refs.bib': works });
// { path, title, authors, description, lang, markdown, setup, numbering, … }

texOf('sum_(i=1)^n x_i/2'); // \sum_{i = 1}^n \frac{x_i}{2}
typstOf('\\frac{a}{\\sqrt{b}}'); // a/sqrt(b), or null where Typst has no word for something
```

It is a reader and no compiler. It follows `#let`, `#include`, `#show` and functions of one's own as far as they put words around words. Of a function it does not know, the words stay. Drawings made by code are lost. What `toTypst` wrote reads back as the same text.

Citations, callouts and the like are written the way [@tuuhub/inkstone/text](https://github.com/TuuHub/inkstone/tree/main/packages/text#readme) reads them.

## License

MIT. `dist/worker.js` has [work by others](THIRD_PARTY.md) in it, and the fonts are under the SIL Open Font License.
