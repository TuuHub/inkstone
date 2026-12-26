# @tuuhub/inkstone/text

What a blog post is made of, for [Tiptap 3](https://tiptap.dev): the blocks, Markdown in
and out, and the HTML of it. Made for [Inkstone](https://github.com/TuuHub/inkstone), and
of use wherever posts are kept as documents and not as strings. It needs no browser.

```sh
npm install @tuuhub/inkstone @tiptap/core @tiptap/pm @tiptap/starter-kit @tiptap/markdown @tiptap/static-renderer \
  @tiptap/extension-code-block @tiptap/extension-hard-break @tiptap/extension-heading \
  @tiptap/extension-list @tiptap/extension-paragraph @tiptap/extension-table
```

```ts
import { cardStyles, Texts } from '@tuuhub/inkstone/text';

const texts = new Texts();
const doc = texts.fromMarkdown('## Rain\n\nIt **rained**[^1], and $e^{i\\pi} = -1$.\n\n[^1]: All day.');

const html = texts.html(doc);
const css = cardStyles(html); // only for what is in there
const markdown = texts.toMarkdown(doc);
```

`doc` is a ProseMirror node. `doc.toJSON()` is what to keep, and `texts.fromJSON(json)`
reads it again. `texts.words(doc)` counts Chinese by the character and everything else by
the word, and `texts.opening(doc)` is the first lines, for a list of posts.

## What a text can hold

| | In Markdown |
| --- | --- |
| Paragraphs, headings, lists, tables, quotes, code | As GitHub reads them |
| Things to do, footnotes | `- [ ] umbrella`, `[^1]` and `[^1]: All day.` |
| Pictures with a caption | `![alt](sea.jpg "A caption {wide}")` |
| Formulas | `$x^2$`, `$$ … $$ {#eq:one}`, also `\(…\)` and `\[…\]` |
| Citations | `[@knuth1984]`, with a block of code called `bibtex references` for the list |
| References to a place | `[@fig:sea]`, `[@tbl:rain]`, `[@eq:one]`, `[@sec:rain]` |
| Galleries, films, sound, files | `:::gallery`, `:::video`, `:::audio`, `:::file` |
| Link cards, frames | `:::bookmark`, `:::embed` |
| Callouts, toggles, buttons | `:::callout 💡 {color="blue"}`, `:::toggle More`, `:::button` |
| Lines in the middle or on the right | `:::center`, `:::right` |
| Songs from Apple Music | `[!music id=1440857781]`, which the HTML has as it is written, for your site to draw |
| Anything else | <code>```html raw</code> |

`> [!tip]` from GitHub and Obsidian becomes a callout. HTML in Markdown stays as it is.

Markdown closes `**bold：**` only before a space, which Chinese never has. Here the stars mean bold next to a
Chinese character too, `3~5 days, 7~9 dollars` strikes nothing out, and wide spaces at the start of a
paragraph stay.

The classes in the HTML are Ghost's (`kg-gallery-card` and so on), which many themes know. For a page that
does not, `cardStyles(html)` has styles in the colours of the text around them. Formulas are MathML, so a
page needs no script for them.

## Editing Markdown without losing anything

Markdown cannot say everything a document can. Give the text as it was, and each block that reads the same
in Markdown is taken from there whole:

```ts
const next = texts.fromMarkdown(edited, doc);
```

## Markdown for agents

`toMarkdown` is how a text is written, with signs of its own. For an agent, or anybody else who only reads it,
`toCleanMarkdown` writes what GitHub reads, and nothing is left to look up: numbers, captions and works cited stand
where they are meant, and galleries, films and files are pictures and links. There is no way back from it.

```ts
const markdown = texts.toCleanMarkdown(doc, {
  lang: 'en',
  // What stands for a block of your own. Null for all others.
  instead: (block) => (block.type === 'map' ? [{ type: 'paragraph', content: [{ type: 'text', text: 'A map' }] }] : null),
});
```

`documentOf(said, markdown)` makes a page of it, with title, author and the address of the original, `headersOf` gives
the headers for it, and `wantsMarkdown(request.headers.get('accept'))` says whether to send it instead of a page.

## Numbers

Figures, tables, formulas and headings with a name are counted where the HTML is made, in the language of the text:

```ts
texts.html(doc, { lang: 'zh', numbering: 'sections' }); // 1, 1.1, 图 1, 表 1
texts.html(doc, { numbering: 'Question {n}' });
```

## What is wrong with a text

```ts
import { findProblems, songRule, told } from '@tuuhub/inkstone/text';

for (const { from, to, note } of findProblems(doc)) console.log(from, to, told(note));
// 1 15 [^2] has no note
```

It finds footnotes without a note, formulas that are no TeX, references that lead nowhere, and `[!marks]` that
cannot be read. `note` is a sentence and what to fill it with, so that you can say it in another language.

A `[!mark]` of your own gets a rule:

```ts
findProblems(doc, {
  ...songRule(),
  mood: { kind: 'block', attributes: { id: { required: true, pattern: '^\\d+$' } } },
});
```

## In an editor

`@tuuhub/inkstone/text/extensions` has the same blocks for Tiptap. `postNodes()` is all of them, `textNodes()` only
prose, and each is there by its name, to give it a view of your own:

```ts
import { Editor } from '@tiptap/core';
import { bringMaths, postNodes } from '@tuuhub/inkstone/text/extensions';

new Editor({ element, extensions: postNodes() });

// What draws formulas is large, so it comes when you ask for it.
bringMaths((await import('@tuuhub/inkstone/text/temml')).byTemml);
```

Both take the same options as `new Texts()`:

| | |
| --- | --- |
| `more` | Blocks of your own |
| `songs` | Where songs come from, beside Apple Music |
| `files` | `link` and `source`: the address a file is taken from, and its own out of that |
| `code: false` | Leaves out the block of code, if your editor has one |
| `isAddress` | Which words become a link by themselves |
| `todo` | What a screen reader calls a thing to do without words |
| `starter` | Options for Tiptap's StarterKit |

## In a Yjs document

With `yjs` and `@tiptap/y-tiptap` installed, `@tuuhub/inkstone/text/yjs` reads and writes the text that Tiptap's
collaboration shares:

```ts
import { readShared, textIn, writeShared } from '@tuuhub/inkstone/text/yjs';

const shared = textIn(ydoc);
const before = readShared(shared, texts.schema);
const update = writeShared(shared, texts.fromMarkdown(edited, before));
```

`writeShared` touches only the letters that differ, so whoever is writing in the same paragraph keeps their
place. `update` is the change it took, or null if there was none.

`makePlace(shared, doc, { from, to })` holds on to some words, for a comment about them, and
`findPlace(shared, doc, place)` says where they are by now, or null when they are gone.

## License

MIT. The styles for formulas are [Temml's](THIRD_PARTY.md).
