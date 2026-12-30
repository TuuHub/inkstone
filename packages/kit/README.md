# @tuuhub/inkstone

The pieces [Inkstone](https://github.com/TuuHub/inkstone) is made of, for any other site, script or editor. One package, and you take the parts you want:

```sh
npm install @tuuhub/inkstone
```

```ts
import { createMerge } from '@tuuhub/inkstone/merge';
import { Button, Menu } from '@tuuhub/inkstone/ui';
```

Only what you import reaches your page: `@tuuhub/inkstone/client` is 1 kB there, and `@tuuhub/inkstone/merge` 2 kB.

The app itself is not in it. That is [installed on a server](https://inkstone.tuuhub.com/docs/install).

## Posts from Inkstone

| | |
| --- | --- |
| [`@tuuhub/inkstone/astro`](https://github.com/TuuHub/inkstone/tree/main/packages/astro#readme) | Your posts as a content collection of an Astro site |
| [`@tuuhub/inkstone/site`](https://github.com/TuuHub/inkstone/tree/main/packages/site#readme) | Your posts in Next.js, or anything else that runs JavaScript on a server |
| [`@tuuhub/inkstone/client`](https://github.com/TuuHub/inkstone/tree/main/packages/client#readme) | Everything an agent can do in Inkstone, from a script, with types |

## For anything else

None of these know of Inkstone or need it.

| | | It also needs |
| --- | --- | --- |
| [`@tuuhub/inkstone/ui`](https://github.com/TuuHub/inkstone/tree/main/packages/ui#readme) | A calm design system: measures and colours as CSS, and parts for React | `react` 19, `react-dom` |
| [`@tuuhub/inkstone/text`](https://github.com/TuuHub/inkstone/tree/main/packages/text#readme) | What a post is made of: its blocks, and the same as Markdown, HTML and JSON | Tiptap 3, [as below](#tiptap) |
| [`@tuuhub/inkstone/tiptap`](https://github.com/TuuHub/inkstone/tree/main/packages/tiptap#readme) | Extensions for any editor made with Tiptap, such as Markdown typed in Chinese | `@tiptap/core`, `@tiptap/pm` |
| [`@tuuhub/inkstone/markdown`](https://github.com/TuuHub/inkstone/tree/main/packages/markdown#readme) | A page of HTML as clean Markdown for agents, with what goes around it | |
| [`@tuuhub/inkstone/merge`](https://github.com/TuuHub/inkstone/tree/main/packages/merge#readme) | What two people wrote apart, brought together | `yjs` for `merge/yjs` alone |
| [`@tuuhub/inkstone/import`](https://github.com/TuuHub/inkstone/tree/main/packages/import#readme) | Posts out of an export of Ghost or WordPress, a feed, or a folder of Markdown | |
| [`@tuuhub/inkstone/typst`](https://github.com/TuuHub/inkstone/tree/main/packages/typst#readme) | A text on paper: HTML as Typst, a PDF made in the browser, and Typst read as Markdown | For the PDF [Typst and fonts](https://github.com/TuuHub/inkstone/tree/main/packages/typst#a-pdf-in-the-browser) |
| [`@tuuhub/inkstone/board`](https://github.com/TuuHub/inkstone/tree/main/packages/board#readme) | Shapes, cards, charts and the lines between them on one plane, as JSON that people and agents change at once | To draw one `@antv/x6`, `echarts`, `libavoid-js`, `react`, `react-dom`; `yjs` for `board/live` |
| [`@tuuhub/inkstone/widgets`](https://github.com/TuuHub/inkstone/tree/main/packages/widgets#readme) | The component a model wrote, as a page that runs by itself in a frame | |
| [`@tuuhub/inkstone/speech`](https://github.com/TuuHub/inkstone/tree/main/packages/speech#readme) | A long text read out by Gemini, OpenAI or a service of your own, as one MP3 | |
| [`@tuuhub/inkstone/translate`](https://github.com/TuuHub/inkstone/tree/main/packages/translate#readme) | A text in another language by a model, and what changed in the original since | |
| [`@tuuhub/inkstone/models`](https://github.com/TuuHub/inkstone/tree/main/packages/models#readme) | A model of any maker asked in one way, and what went wrong in one word | |

What a part also needs is not installed with this package, so that nobody gets React or an editor who asked for neither. Without it the import says what is missing.

### Tiptap

`@tuuhub/inkstone/text` needs these, all of one version:

```sh
npm install @tiptap/core @tiptap/pm @tiptap/starter-kit @tiptap/markdown @tiptap/static-renderer \
  @tiptap/extension-code-block @tiptap/extension-hard-break @tiptap/extension-heading \
  @tiptap/extension-list @tiptap/extension-paragraph @tiptap/extension-table
```

`text/yjs` wants `yjs` and `@tiptap/y-tiptap` besides.

## Licence

MIT. The work of others that is built in keeps its own licence: see `dist/licences.txt`. The [core](https://github.com/TuuHub/inkstone/tree/main/packages/core#readme), which is Inkstone without its interface, is a package of its own under another licence.
