# @tuuhub/inkstone/markdown

A page of HTML as Markdown that anybody understands, an agent first of all. It works
with the HTML of any editor or CMS, needs neither a browser nor Tiptap, and runs
wherever JavaScript does.

```sh
npm install @tuuhub/inkstone
```

## The text

```ts
import { markdownOf } from '@tuuhub/inkstone/markdown';

markdownOf('<h2>Rain</h2><p>It <b>rained</b>.</p>'); // ## Rain\n\nIt **rained**.
```

It writes what GitHub reads. HTML is read and Markdown written by [unified](https://unifiedjs.com)'s
tools. What this part adds is what the blocks of a post come to in words:

| | |
| --- | --- |
| Pictures, galleries | The pictures, with what stands under them on the next line |
| Films, sound, files, frames, cards of links | A link with their title. A player leads to the page of the film |
| Boxes, things that fold | A quote. The title in bold, and all that was folded away |
| Formulas in MathML | TeX between `$` or `$$`, with their number |
| Tables | A row per line. A cell over several leaves the others empty |
| Footnotes of Inkstone | `[^1]` |
| Code | A fence, with its language and its title |
| Scripts, styles, links within the page | Nothing, or their words |

Cards are known by the class names of Ghost, which Inkstone writes as well. A paragraph
that is one mark such as `[!mood id=1]` is a block only your site knows, and stays as it is.

## The page

An agent reads a page by itself, so the page should say what it is, whose, and where
people read it. This half comes without what reads HTML:

```ts
import { documentOf, headersOf, wantsMarkdown } from '@tuuhub/inkstone/markdown/page';

if (wantsMarkdown(request.headers.get('accept'))) {
  const body = documentOf({ title: 'Rain', authors: [{ name: 'Ada' }], url: 'https://example.com/rain' }, markdown);
  return new Response(body, { headers: headersOf(body, { url: 'https://example.com/rain' }) });
}
```

`headersOf` names the original as canonical and says about how many tokens the page has.
`indexOf` writes a list of pages for [`/llms.txt`](https://llmstxt.org).
