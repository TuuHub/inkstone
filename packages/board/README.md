# @tuuhub/inkstone/board

Shapes, cards, charts and the lines between them on one plane, as a list in JSON. Whoever writes one says what is there and what leads to what. Where things go and how the lines get past them is worked out, so a model can write a board that a person would have drawn.

```sh
npm install @tuuhub/inkstone @antv/x6 echarts libavoid-js react react-dom
```

```ts
import { Graph } from '@antv/x6';
import { boardFrom } from '@tuuhub/inkstone/board';
import { BOARD_CSS, draw, shapes } from '@tuuhub/inkstone/board/draw';
import { placedCode } from '@tuuhub/inkstone/board/place';

const { code } = placedCode(`{"board":1,"items":[
  {"id":"draft","kind":"card","text":"Draft\\nBy Friday","tone":"blue"},
  {"id":"go","kind":"button","text":"Publish"},
  {"id":"l1","kind":"line","from":"draft","to":"go"}
]}`, null);

const board = boardFrom(code);
document.head.append(Object.assign(document.createElement('style'), { textContent: BOARD_CSS }));
shapes({ parts: board.parts });
draw(new Graph({ container }), board.items);
```

`container` has the class `inkboard`, and the page has `tokens.css` and `parts.css` of [`@tuuhub/inkstone/ui`](https://github.com/TuuHub/inkstone/tree/main/packages/ui#readme): a button on a board is the button of the page.

## The parts

| | |
| --- | --- |
| `board` | How a board is written: `boardFrom` reads one and says what is wrong with it, `patchBoard` takes a change that names only what is other, `mergeBoards` brings two together, `boardChanges` says what differs |
| `board/place` | Places and sizes for what says none, a flowchart of Mermaid or a picture in SVG taken apart into things that can be moved. Runs without a page |
| `board/draw` | Draws one with X6. Loads in a browser |
| `board/ways` | `loadWays(engine)` once, and lines go around what is in their way. `engine` is `libavoid.wasm` of `libavoid-js`. Without it X6 finds the ways |
| `board/live` | One that several change at once, in a map of Yjs |

## What can be on it

`GROUPS` has every kind there is, and `SIZES` how large each is by itself.

- **Shapes**: a box, whose corners are as round as its `radius` says, an oval, a diamond and the others of a flowchart, a path of your own.
- **Words**: text, a heading, a note, a card, a list whose lines may begin with a box, `[x]` or `[ ]`, a table, code, a formula, a class, a quote.
- **Charts**: one kind, `chart`, and its first line says which: `bars`, `line`, `pie`, `funnel` and five more.
- **What has an order**: steps, a timeline, a column of a kanban board, a matrix.
- **The interface**: a button, a field, a switch, segments, a tag, a callout, a person.

A board may bring components of its own as HTML in `parts`.

## What it is given

By itself a board colours no code, and of the HTML in `parts` it shows only the words: a board may come from a stranger, and it is drawn in the page itself. Say once how to clean HTML and how to colour code:

```ts
import { give } from '@tuuhub/inkstone/board/draw';

give({ html: clean, code: (said, language) => coloured(said, language) });
```

## Licence

MIT. The ways of the lines are found by libavoid, which is under the LGPL and stays a package of its own.
