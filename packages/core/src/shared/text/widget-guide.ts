// What an agent is told about widgets here, and how it hands one over.

import { guideWith, type Places } from '../../../../widgets/src/guide.ts';

/** Here the server gives a place to what is written without one (packages/board/src/place/place.ts). */
const PLACED: Places = {
  example: `\`{"board":1,"items":[{"id":"draft","kind":"card","text":"Draft\\nBy Friday","tone":"blue"},{"id":"go","kind":"button","text":"Publish"},{"id":"l1","kind":"line","from":"draft","to":"go"}]}\``,
  items: `- Each item has an \`id\` of its own and a \`kind\`. A later item lies on an earlier one.
- Leave out \`x\`, \`y\`, \`w\` and \`h\`: you cannot see how large words make a thing. A new item is sized for its words and put by its lines, where there is room; what has a place is never moved. To set one yourself give both \`x\` and \`y\`, its upper left corner.
- \`"in":"<a frame's id>"\` puts a new item in that frame. \`"layout"\` (\`"down"\`, \`"right"\`, \`"grid"\`), on the board or a frame, says which way things follow. \`"arrange":true\` lays all out anew, also what people placed: only when asked to.
- A flowchart can be \`"mermaid"\` beside or instead of \`items\`: \`{"board":1,"mermaid":"flowchart LR\\n a[Draft] --> b{Ready?}"}\`. Its node ids are the items' ids, its subgraphs frames; \`notes\` names what was left out, such as styles. Other diagrams are refused.`,
  added: 'a new one is added and placed',
};

const HAND_OVER = (origin: string) => `## Handing it over

If you have the tools of Inkstone (\`${origin}/mcp\`): give the code to \`attach\` as \`code\`, with a \`title\`. It answers with what is wrong, or with the Markdown that puts the widget in a text, which goes in with \`write\`. To change one that is in a text, read it with \`read\` as \`widget\`, make it again with that address as \`from\`, and put the new address where the old one was. A person can change a widget on the screen: move things, rewrite words, take them away. That stands in a comment at the end of the code, \`inkstone:changes\`, and \`from\` carries it over.

A board in a post is not made again, since people may be on it:

1. \`read\` with \`post\` and \`widget\` (its address in the text, or its id) gives it as it is this moment, and its \`id\`. No \`w\` or \`h\` means the usual size of its kind.
2. \`write\` with \`post\`, \`why\` and \`board\`, such as \`{"items":[{"id":"go","text":"Send"},{"id":"old","gone":true}]}\`. That is all: it shows on open canvases at once and the text gets its new picture, so send no markdown for it. Where the space has conventions, \`conventions_version\` goes with it as with any writing. Add \`"id"\` beside \`items\` where the post has several boards.

If not: answer with the whole code in one code block. It is pasted into the article in Inkstone, which shows it and says what is wrong.`;

export const widgetGuide = (origin: string): string => `${guideWith(PLACED)}\n\n${HAND_OVER(origin)}`;

export interface WidgetWish {
  wish: string;
  /** As it is, to change it. */
  code?: string;
  /** What went wrong with that. */
  trouble?: string;
  /** What stands around it, so that it says the right thing in the right language. */
  around?: string;
  /** Where it is, or is to be: the post, and of a board in it which one. */
  post?: { id: string; title: string; board?: string };
}

/** What the words are about. A board in a post is written to as it stands, so nothing here asks for all of it back. */
const about = ({ code, post }: WidgetWish): string => {
  const app = 'in Inkstone, the app I write in';
  const where = post ? `my post ${post.title ? `“${post.title}” ` : ''}(id \`${post.id}\`) ${app}` : `an article of mine ${app}`;
  if (!code) return `That is to become a widget in ${where}. Decide what I left open; ask only if you cannot begin.`;
  if (post?.board) return `That is about the board \`${post.board}\` in ${where}. Change what I ask for and leave the rest as it is.`;
  return `That is about this widget in ${where}. Change what I ask for, leave the rest as it is, and give all of it back.`;
};

/** What to give an agent that knows nothing yet. */
export const widgetPrompt = (origin: string, { wish, code, trouble, around, post }: WidgetWish): string => [
  wish.trim() || (trouble ? 'Mend this.' : ''),
  trouble ? `What goes wrong:\n${trouble.trim()}` : '',
  about({ wish, code, post }),
  code ? `\`\`\`\`\n${code.trim()}\n\`\`\`\`` : '',
  around?.trim() ? `The article says around it:\n\n${around.trim().split('\n').map((line) => `> ${line}`).join('\n')}` : '',
  '# How widgets work',
  widgetGuide(origin),
].filter(Boolean).join('\n\n');
