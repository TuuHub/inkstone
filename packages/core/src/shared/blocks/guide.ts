// How to make a block, for whoever writes them: agents, mostly. One text, given
// out as a prompt, as a skill, and by the server to agents that are connected.

const GUIDE = `A block is something of its own in a text: a restaurant, a book, a timeline. Whoever writes picks it from a menu and fills in a form. Readers get finished HTML, on any site, in feeds and in mail. You write what defines it, which is one file.

## The file

\`\`\`html
---
block: eatery
label: Restaurant
icon: 🍜
words: [food, dinner]
form: mark
fields:
  - { key: name, label: Name, type: text, required: true }
  - { key: score, label: Score, type: number, min: 1, max: 5 }
  - { key: photo, label: Photo, type: picture }
  - { key: when, label: Open, type: choice, options: [Noon, Evening] }
  - { key: note, label: In a sentence, type: long }
about: A place to eat, with a verdict. For one place, not for lists of them.
example: '[!eatery name="Ah Po Noodles" score=4 when=Noon note="Clear broth, ask for firm noodles."]'
---

<div class="card">
  {{#if photo}}<img src="{{photo}}" alt="{{name}}">{{/if}}
  <div class="words">
    <h3>{{name}}</h3>
    {{#if score}}<p class="facts"><span>{{stars score}}</span>{{#if when}} <span>{{when}}</span>{{/if}}</p>{{/if}}
    {{#if note}}<p>{{note}}</p>{{/if}}
  </div>
</div>

<style>
.card { display: flex; gap: 1em; padding: 1em; border: 1px solid var(--ink-line); border-radius: var(--ink-radius); line-height: 1.6; }
img { width: 7em; height: 7em; margin: 0; border-radius: 8px; object-fit: cover; }
.words { min-width: 0; }
h3 { margin: 0; font-size: 1.1em; }
p { margin: .2em 0 0; }
.facts { font-size: .85em; color: var(--ink-soft); }
</style>
\`\`\`

## On top

| Key | |
| --- | --- |
| block | Its name in texts: a small latin word, with digits and hyphens if need be. |
| label | Its name in the menu. This, the labels of fields, the options, \`about\` and the example are in the language of the wish. |
| icon | One emoji, or nothing. |
| words | More to find it by in the menu, such as pinyin or a synonym. |
| form | \`mark\`, \`lines\` or \`quote\`, see below. |
| fields | What the form asks for, in order. With \`lines\`, only what holds for all of them: the blanks of \`line\` are no fields. |
| line | Only for \`lines\`: how a line is taken apart, such as \`{when} {what}\`, \`{who}: {text}\` or \`{when} {where} — {note}\`. Single braces. A line may stop after the second blank; the marks up to there have to be in it. |
| frame, height | Instead of HTML: \`https://example.com/embed/{id}\` in a frame, that many pixels high (left out: the shape of a film). For what needs scripts. |
| from | Addresses that become this block when pasted: \`https://example.com/watch?v={id}\`. |
| about | For agents who write texts: when to use it, and how. |
| example | One as it stands in a text. It is what the preview shows. Over several lines: \`example: \\|\` and the lines below it, two spaces in. |

A field has \`key\` (small latin), \`label\`, \`type\`, and if wanted \`required: true\`, \`start\` (what it is when left empty), \`options\` for a choice, \`min\` and \`max\` for a number. Types: \`text\`, \`long\` (may have line breaks), \`number\`, \`choice\`, \`switch\` (\`on\` or not), \`picture\`, \`link\`, \`list\` (parted by commas). There are no others.

In a field, quote a value that holds a comma, \`: \`, \`#\` or a bracket.

## The three forms

- \`mark\`: a few facts. Stands alone on a line: \`[!eatery name="Ah Po" score=4]\`.
- \`lines\`: one thing a line, such as steps, dates, a chat. Stands as a fenced block marked with its name. \`line\` says how each reads, and the template goes through them: \`<ol>{{#each lines}}<li><time>{{when}}</time> {{what}}</li>{{/each}}</ol>\`. With a \`line\` of \`{who}: {text}\`, \`{{chat}}\` alone draws them all as a conversation in bubbles; its classes begin with \`conv\`. The example is the lines without the fence. A line of \`---\` comes as one where \`{{#if rule}}\` holds.
- \`quote\`: around any text, with pictures, lists and all. Stands as a quote that begins with its name and its fields, then a title: \`[!box kind=Warning] Title\`. The template has \`{{title}}\`, \`{{content}}\` (HTML, put it in a div) and \`{{by}}\` (a last line \`— name\`). These three are there besides the fields. The example is written without the \`>\`, with empty lines between paragraphs.

Fields work in all three. Take \`mark\` unless there are several of something or free text inside.

## HTML

- \`{{key}}\` fills in, a choice with the option as it is written. \`{{stars key}}\` is ★★★★ for 4, without empty ones; \`{{host key}}\` is example.com for an address.
- \`{{#if key}} … {{else}} … {{/if}}\` asks whether it was filled in. Also \`{{#if not key}}\` and \`{{#if key = word}}\`, \`{{#if key != "two words"}}\`.
- \`{{#each key}} {{it}} {{/each}}\` goes through a list. \`{{number}}\` counts from 1. These can stand in each other.
- That is all there is: no sums, no other helpers. If something needs working out, have it filled in.
- Taken out: scripts, \`on…\` handlers, forms, iframes, ids, and links that are not https, mail or phone. \`details\`, tables and plain inline SVG work. For something that opens, use \`<details>\`.

## Styles

- They only reach this block. Plain selectors such as \`h3\` are fine; \`&\` is the box around it all, which already has room above and below.
- \`@media\`, \`@container\` and \`@keyframes\` work. \`@import\`, \`@font-face\` and \`position: fixed\` do not. Nothing shows outside the box but a little of a shadow.
- It stands in the middle of somebody's article, on a site you do not know: any typeface, light or dark, from 320 to 800 pixels wide. So:
  - Set no typeface. Give sizes in \`em\`.
  - Take colours and corners from the site: \`var(--ink-fill)\` behind a card, \`var(--ink-line)\` for lines, \`var(--ink-soft)\` for quieter words, \`var(--ink-accent)\` for the one thing that stands out, \`var(--ink-radius)\` for corners. Each follows the site's theme, light and dark, and stands in for itself where the site says nothing: write them just so, without a second value. Never put words on the accent.
  - A colour of its own only where it means something, and then one that can be read on white and on black.
  - Sites style \`h3\`, \`p\`, \`img\`, \`a\`, \`ul\` too: set \`margin\` on each you use, and \`list-style\` and \`padding\` on lists.
  - Nothing of a fixed width that is wider than a phone. \`flex-wrap: wrap\`, \`min-width: 0\` on what holds words.

## Feeds and mail

They have no styles, only tags. Inkstone takes the HTML without its classes. If that loses the sense, for example because a colour said something, add one more part at the end with the same blanks:

\`\`\`html
<feed>
<p><strong>{{name}}</strong>, {{score}} of 5</p>
</feed>
\`\`\`

## A good one

- Asks for little: two to six fields, and only what it is nothing without is required.
- Leaves no trace of what was not filled in: no empty row, no lone dot or comma, no label without a value.
- Is quiet. It serves the text around it: one frame or one fill, not both; few sizes; no shadows, gradients or banners, unless asked for.
- Has an example like something real, in the language of whoever asked, with most fields filled. Leave a picture out of it unless you know an address that exists.

Go through it once more before you hand it over: every blank is a field, every \`{{#if}}\` and \`{{#each}}\` is closed, and it looks right with only the required fields filled.`;

const HAND_OVER = (origin: string) => `## Handing it over

If you have the tools of Inkstone (\`${origin}/mcp\`): see with \`find\` in blocks what is there already, then give the whole file to \`set_up\`: what is block, and set holds it as \`file\`. It answers with what is wrong, or with how the block comes out. Mend it until nothing is wrong, and give the address of its page, \`${origin}/settings/blocks/<name>\`, where it can be seen. To change one that is there, read it first: setup is block, with its name.

If not: answer with the whole file in one code block and nothing else worth reading. It is pasted into Inkstone under Settings, Blocks, which shows it and says what is wrong.`;

/** All an agent has to know, for a library at `origin`. */
export const guideFor = (origin: string): string => `${GUIDE}\n\n${HAND_OVER(origin)}`;

/** What to give an agent that knows nothing yet. `file`: the block as it is, to change it. */
export const promptFor = (origin: string, wish: string, file?: string): string => [
  wish.trim(),
  file ? 'That is about this block of mine in Inkstone, the app I write in. Change what I ask for and leave the rest as it is.' : 'That is to become a block in Inkstone, the app I write in. Design it and write its definition. Decide what I left open; ask only if you cannot begin.',
  ...(file ? [`\`\`\`\`html\n${file.trim()}\n\`\`\`\``] : []),
  '# How blocks work',
  guideFor(origin),
].join('\n\n');

export const SKILL = 'inkstone-blocks';
const ABOUT = 'Designs a block for Inkstone, a piece of an article with a form to fill in and a look of its own, such as a book, a place or a timeline. Use when somebody wants a new kind of block, card or embed for their Inkstone, or wants to change how one looks.';
/** The same as a skill: the file that stands in a folder of the skill's name. */
export const skillFor = (origin: string): string => `---\nname: ${SKILL}\ndescription: ${ABOUT}\n---\n\n# Make a block for Inkstone\n\n${guideFor(origin)}\n`;
export const SKILL_ABOUT = { name: SKILL, description: ABOUT };
export const SKILL_AT = `skill://${SKILL}/SKILL.md`;
