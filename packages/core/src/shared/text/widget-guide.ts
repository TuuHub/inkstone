// How to write a widget, for the agents that do. What stands here is what
// server/widgets makes of it, no more and no less.

const GUIDE = `A widget is one piece of an article that moves or can be played with: a chart to hover over, a slider that shows what a number does, a small drawing that explains something. It is made for one place in one text. You write its code; Inkstone turns that into a page of its own and shows it in a frame, on any site.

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
- Quiet and small: it says one thing. No credits, no instructions for what can be seen.`;

const HAND_OVER = (origin: string) => `## Handing it over

If you have the tools of Inkstone (\`${origin}/mcp\`): give the code to \`attach\` as \`code\`, with a \`title\`. It answers with what is wrong, or with the Markdown that puts the widget in a text, which goes in with \`write\`. To change one that is in a text, read it with \`read\` as \`widget\`, make it again, and put the new address where the old one was.

If not: answer with the whole code in one code block. It is pasted into the article in Inkstone, which shows it and says what is wrong.`;

export const widgetGuide = (origin: string): string => `${GUIDE}\n\n${HAND_OVER(origin)}`;

export interface WidgetWish {
  wish: string;
  /** As it is, to change it. */
  code?: string;
  /** What went wrong with that. */
  trouble?: string;
  /** What stands around it, so that it says the right thing in the right language. */
  around?: string;
}

/** What to give an agent that knows nothing yet. */
export const widgetPrompt = (origin: string, { wish, code, trouble, around }: WidgetWish): string => [
  wish.trim() || (trouble ? 'Mend this.' : ''),
  trouble ? `What goes wrong:\n${trouble.trim()}` : '',
  code
    ? 'That is about this widget in an article of mine in Inkstone, the app I write in. Change what I ask for, leave the rest as it is, and give all of it back.'
    : 'That is to become a widget in an article of mine in Inkstone, the app I write in. Decide what I left open; ask only if you cannot begin.',
  code ? `\`\`\`\`\n${code.trim()}\n\`\`\`\`` : '',
  around?.trim() ? `The article says around it:\n\n${around.trim().split('\n').map((line) => `> ${line}`).join('\n')}` : '',
  '# How widgets work',
  widgetGuide(origin),
].filter(Boolean).join('\n\n');
