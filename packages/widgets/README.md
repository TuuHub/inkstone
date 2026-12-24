# @tuuhub/inkstone/widgets

Takes the React component or the HTML a model wrote and gives back one page that runs by itself, for a frame that is shut in. The frame has its height before anything loads, goes light and dark with your page, and grows when somebody opens something in it.

```sh
npm install @tuuhub/inkstone
```

```ts
import { makeWidget } from '@tuuhub/inkstone/widgets';

const { page, title, notes } = await makeWidget(answer);
await writeFile('counter.html', page);
```

`answer` may be the code, or the whole answer it stands in. This runs in Node 22 and newer and in Bun.

- **A component** is compiled, with the Tailwind classes it names and no others, and the libraries it imports: `react`, `lucide-react`, `recharts`, `motion/react`, `d3`, `three`, `chart.js`, `mathjs`, `lodash`, `papaparse`, and `@/components/ui/…` in the names of shadcn/ui. They come with this package.
- **HTML** has the scripts it loads from jsDelivr, cdnjs, unpkg and a few others brought in once, and Google's fonts with only the letters it uses. Whoever reads the page asks nobody else for them. Tailwind's own script is taken out, and the rules for the classes in there take its place.
- **What it does without** is in `notes`: a script from a place that is not known, an icon that does not exist.
- **What is wrong** is thrown as a `WidgetError`, with `line` as a line of the code. Hand both back to the model, and it usually mends them.

`GUIDE` is what to tell the model beforehand: what it may import, how wide the frame is, which colours go with light and dark.

## Putting it in a page

```ts
import { holdAll, measure, roomFor, SANDBOX } from '@tuuhub/inkstone/widgets/host';

// Once, in any browser: how tall it is at eleven widths, or an empty list when it
// fills what it is given, which is 16:9. Keep the list.
const sizes = await measure('/widgets/counter.html');

frame.sandbox = SANDBOX;
frame.style = `display:block;width:100%;border:0;${roomFor(sizes)}`;
```

`roomFor` is CSS alone, so it works on a page without scripts, and nothing jumps when the widget loads. What stands around the frame needs `container-type: inline-size`.

With `holdAll('iframe[data-widget]')` every widget goes with the light behind it and grows with what is in it, those that come later too. `hold(frame, { light, onTrouble })` does the same for one, and says what goes wrong in it while it runs.

## Keeping it

By itself a page has its libraries inside: 300 KB with React, 2 MB with charts. Where many are kept, keep each library once:

```ts
import { policyFor, renew, widgetMaker } from '@tuuhub/inkstone/widgets';

const make = widgetMaker({
  // A script as bytes. Say where it can be loaded from: https://…/libraries/….js
  keep: async (script) => store(script),
});
```

| | |
| --- | --- |
| `keep(script)` | Keeps a library, and gives its address. |
| `read(file)` | Gives a file of `@tuuhub/inkstone/widgets/parts`. Needed where the package's own folder cannot be read, such as in a bundle or on Cloudflare |
| `fetch(address, { headers, signal })` | Asks for libraries and fonts out in the world |

Give a page out with `Content-Security-Policy: ${policyFor('https://…/libraries/')}`, so that it is as shut in when somebody opens it by itself. `renew(page)` puts the script of today into a page made with an older version, so that both sides go on understanding each other.

## What it does not do

A frame with `SANDBOX` has no origin: what runs in it reaches nothing of your site, no cookies and no storage. It can still use up time, open another tab and draw what it likes, so do not show the widgets of just anybody. Never add `allow-same-origin`.

## Licence

MIT. The libraries in `dist/parts` have their own, which are in `dist/parts/licences.txt`. The names and shapes of the controls are those of [shadcn/ui](https://github.com/shadcn-ui/ui), copyright (c) 2023 shadcn, MIT.
