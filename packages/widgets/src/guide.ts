// How to write a widget, for the model that does. What stands here is what
// make.ts makes of it, no more and no less.

/** Goes into the prompt, before what is wished for. */
export const GUIDE = `A widget is one piece of an article that moves or can be played with: a chart to hover over, a slider that shows what a number does, a small drawing that explains something. It is made for one place in one text. You write its code; that is turned into a page of its own and shown in a frame, on any site.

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
- Whoever writes the article may take hold of it and move or rewrite things. So a drawing is made of real elements and real words, in SVG or HTML, not painted on a canvas, and what belongs together is in one group.`;
