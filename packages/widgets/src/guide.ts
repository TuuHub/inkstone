// How to write a widget, for the model that does. What stands here is what
// make.ts makes of it, no more and no less.

import { CHARTS_ABOUT } from '../../board/src/kinds/charts.ts';
import { CONTENT_ABOUT } from '../../board/src/kinds/content-about.ts';
import { FLOWS_ABOUT } from '../../board/src/kinds/flows.ts';
import { shapesAbout } from '../../board/src/kinds/shapes.ts';

/** What differs where whoever makes the board finds places for what is written without (core/src/shared/text/widget-guide.ts). */
export interface Places { example: string; items: string; added: string; /** False where nothing takes an SVG apart. */ svg?: false }
/** As this package makes boards: what is written is where it says it is. */
const BY_HAND: Places = {
  example: `\`{"board":1,"items":[{"id":"draft","kind":"card","x":0,"y":0,"text":"Draft\\nBy Friday","tone":"blue"},{"id":"go","kind":"button","x":340,"y":24,"text":"Publish"},{"id":"l1","kind":"line","from":"draft","to":"go"}]}\``,
  items: `- Each item has an \`id\` of its own and a \`kind\`. A later item lies on an earlier one. All but lines have \`x\` and \`y\`, their upper left corner, and may have \`w\` and \`h\`; one grows taller for its words. Leave 60 or more between things, and line them up by their middles.`,
  added: 'a new one is added',
  svg: false,
};

/** What is said of an SVG, where one is taken apart into items. */
const DRAWING = `- Anything at all that can be drawn: \`"svg": "<svg viewBox=…>…</svg>"\` beside or instead of \`items\`. Each shape and each word in it becomes an item of its own that the person can move, colour and rewrite, by the \`id\` it has there, and each \`<g>\` a group. Shapes, paths, text, gradients, transforms, \`<use>\` and arrowheads are taken; clips, masks and filters are not. Prefer it to an \`html\` item, in which nothing can be taken hold of.
`;

export const guideWith = ({ example, items, added, svg }: Places = BY_HAND): string => `A widget is one piece of an article that moves or can be played with: a chart to hover over, a slider that shows what a number does, a small drawing that explains something. It is made for one place in one text. You write its code; that is turned into a page of its own and shown in a frame, on any site.

## What to write

One of these, in one piece:

- **A React component**, JSX or TSX, that needs no props. Export it as default. No \`createRoot\`, no HTML around it.
- **HTML**: a whole page, or only a part, such as an \`<svg>\` with a \`<style>\` and a \`<script>\`.

A component may import \`react\`, \`lucide-react\`, \`recharts\`, \`motion/react\`, \`d3\`, \`three\`, \`chart.js\`, \`mathjs\`, \`lodash\`, \`papaparse\`, and from \`@/components/ui/…\` the usual ones of shadcn/ui: card, button, badge, input, label, textarea, slider, switch, progress, separator, skeleton, alert, tabs, select. There are no others. HTML may load a library from cdnjs.cloudflare.com, cdn.jsdelivr.net, unpkg.com or esm.sh, which is then kept here, so readers ask nobody else for it.

Tailwind classes work in a component, and in HTML that loads Tailwind.

## It stands in an article

- It is as wide as the text: 320 to 860 pixels. It has to work at both ends, with a finger and with a mouse. The words in an SVG shrink with it: draw it for 400 pixels, or set the words beside it in HTML.
- It is as tall as what is in it. So no \`100vh\`, \`h-screen\` or \`min-h-screen\`, and nothing that scrolls inside. Only what fills a stage, such as a canvas or a 3D scene, takes the height it is given, which is 16:9.
- The article is around it already: no page background, no big outer card or padding, no title that repeats the text. The outermost element has no colour and no margin.
- It is light or dark with the page. In a component use \`text-foreground\`, \`text-muted-foreground\`, \`bg-card\`, \`bg-muted\`, \`border-border\` or \`dark:\`. In HTML use \`var(--color-text-primary)\`, \`--color-text-secondary\`, \`--color-background-secondary\`, \`--color-border-tertiary\`, or \`prefers-color-scheme\`. A colour written out has to be readable on white and on black.
- Words in it are in the language of the text. Set no typeface.
- It cannot ask other places for anything: no \`fetch\`. Data stands in the code. Pictures may come from https addresses.
- Nothing is remembered from one visit to the next. No forms that go anywhere, no \`alert\`.
- Whatever moves by itself stops for \`prefers-reduced-motion\`. What can be pressed is a button with a name.
- Quiet and small: it says one thing. No credits, no instructions for what can be seen.
- Whoever writes the article may take hold of it and move or rewrite things. So a drawing is made of real elements and real words, in SVG or HTML, not painted on a canvas, and what belongs together is in one group.

## A board

For what is laid out in space, such as a flow, a plan, a map of ideas, a screen being thought through or how parts fit together, make a board and not a drawing in HTML. The person can then move and rewrite all of it on a canvas, and add to it. Everything on it is a component of the interface, so that it looks like the rest of what they use. Its code is JSON and nothing else:

${example}

${items}
- \`text\` is the words, its lines split by \`\\n\`. What each kind makes of them, and how large it is: These come from the interface: \`card\` a title, then what it says (240 by 94). \`button\` (120 by 32) and \`tag\` (88 by 24) their label. \`list\` a title, then a row a line (240 by 120); where a line begins with \`[ ]\` or \`[x]\`, every row has a box to tick, and what comes first without one is the title. \`segments\` one choice a line, the first chosen (240 by 32). \`switch\` what it turns on (220 by 48). \`field\` its label, then what is filled in (240 by 56). \`callout\` what to take note of (280 by 54). \`stat\` a number, then what it counts (160 by 94). \`person\` a name, then what they do (220 by 56). \`text\` words alone (200 by 24). \`heading\` (240 by 32). \`frame\` a titled area behind what belongs together; what lies wholly in it moves with it (360 by 240).
${[shapesAbout(svg !== false), CONTENT_ABOUT, CHARTS_ABOUT, FLOWS_ABOUT].join('\n')}
- \`tone\` is \`gray\`, \`blue\`, \`green\`, \`yellow\`, \`orange\` or \`red\`, used for a meaning and left out otherwise. A component then looks like the rest of what the person uses.
- What is drawn and is no component looks as you say, and any item can: \`fill\` (a CSS colour, \`none\` or \`linear-gradient(90deg, #fff, #000)\`), \`stroke\`, \`strokeWidth\`, \`strokeDash\` (\`"6 4"\`), \`radius\`, \`opacity\`, \`shadow\` (\`"0 4 16 rgb(0 0 0 / 0.2)"\`), \`rotate\` in degrees, \`color\`, \`fontSize\`, \`fontWeight\`, \`font\` (\`sans\`, \`serif\`, \`mono\`), \`align\`, \`"wrap": false\`, and \`group\`, a name that those taken hold of together share. Later items lie on earlier ones.
${svg === false ? '' : DRAWING}- A \`line\` has \`from\` and \`to\`, each an item's \`id\` or a point \`[x, y]\`, and may have \`text\`, \`fromSide\` and \`toSide\` (\`top\`, \`right\`, \`bottom\`, \`left\`), \`"head": false\` for no arrow, and \`"dashed": true\`. Give the sides to a line that goes back, so that it does not run along the one that came.
- A component the board needs and does not have is brought by the board: \`"parts":{"price":{"html":"<div class=\\"tile\\"><h3>{title}</h3><p>{body}</p></div>","w":200,"h":96}}\`, then \`{"id":"a","kind":"price",…}\`. \`{title}\` is the first line of \`text\` and \`{body}\` the others. It is HTML without scripts; style it with the classes \`tile\`, \`badge\`, \`button\`, \`chip\`, \`row\`, \`field\` and the variables of the interface, such as \`var(--ink-2)\` and \`var(--radius-m)\`. The person can add more of it from the canvas.
- An \`html\` item has \`code\`, HTML or a component as above, for what none of the kinds above can be: something to play with, a drawing of your own.

Keep a board within about 900 wide and let it grow downwards: an article shrinks a wider one, words and all. You do not see it drawn, so what comes back says in \`notes\` what would look wrong on it, such as two things on one another or a row no number can be read in: mend that. A field no item has is refused.

To change a board that is there, read it first, as people may have changed it or be on it now. Then give only what is to be other than it was: an item with a known \`id\` changes in the fields you name (\`null\` takes one back to how it is without), ${added}, \`{"id":"…","gone":true}\` is taken away, and all you do not name stays.`;

/** Goes into the prompt, before what is wished for. */
export const GUIDE = /* @__PURE__ */ guideWith();
