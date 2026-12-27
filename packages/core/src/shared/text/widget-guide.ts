// What an agent is told about widgets here, and how it hands one over.

import { GUIDE } from '../../../../widgets/src/guide.ts';

const HAND_OVER = (origin: string) => `## Handing it over

If you have the tools of Inkstone (\`${origin}/mcp\`): give the code to \`attach\` as \`code\`, with a \`title\`. It answers with what is wrong, or with the Markdown that puts the widget in a text, which goes in with \`write\`. To change one that is in a text, read it with \`read\` as \`widget\`, make it again with that address as \`from\`, and put the new address where the old one was. A person can change a widget on the screen: move things, rewrite words, take them away. That stands in a comment at the end of the code, \`inkstone:changes\`, and \`from\` carries it over.

A board in a post is not made again, since people may be on it:

1. \`read\` with \`post\` and \`widget\` (its address in the text, or its id) gives it as it is this moment, and its \`id\`. No \`w\` or \`h\` means the usual size of its kind.
2. \`write\` with \`post\`, \`why\` and \`board\`, such as \`{"items":[{"id":"go","text":"Send"},{"id":"old","gone":true}]}\`. That is all: it shows on open canvases at once and the text gets its new picture, so send no markdown for it. Add \`"id"\` beside \`items\` where the post has several boards.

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
