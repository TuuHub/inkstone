# Blocks and widgets

A block is something you use again: it has a name, a form and a look. A widget is
made for one place in one text.

## Blocks

Settings, Blocks. Say what you would like, "a book with its cover, author and a
line on it", and give it to an agent:

- **Any chat.** Copy for an agent puts your wish and all there is to know about
  blocks on the clipboard. Paste its answer back on the same page: you see the
  block before you take it, and what is wrong is said with its line.
- **An agent that is connected** at `/mcp` reads the same from
  `how_to_make_a_block`, saves with `save_block`, and the block is there.
- **A coding agent** can keep it as a skill: Skill downloads one.
- **In Inkstone itself**, when it has a model to ask ([`ASK_URL`](../en/server.md#settings-from-outside)).

The page of a block has the same box for changes, a form, and the code. That is
one file, and all of the block:

```html
---
block: eatery
label: Restaurant
icon: 🍜
form: mark
fields:
  - { key: name, label: Name, type: text, required: true }
  - { key: score, label: Score, type: number, min: 1, max: 5 }
  - { key: photo, label: Photo, type: picture }
example: '[!eatery name="Ah Po" score=4]'
---

{{#if photo}}<img src="{{photo}}" alt="{{name}}">{{/if}}
<h3>{{name}}</h3>
{{#if score}}<p>{{stars score}}</p>{{/if}}

<style>
h3 { margin: 0; }
</style>
```

`frame: https://maps.example.com/embed/{id}` instead of HTML puts a page there,
for what needs scripts. `from: [https://maps.example.com/at/{id}]` turns such an
address into the block when it is pasted. The rest is in
[guide.ts](../../src/shared/blocks/guide.ts), which is what agents are given.

There are three ways to write one: a line, `[!eatery …]`; a code block in its
language, for one thing per line; and a quote that begins with `[!poem] Title`,
for text with everything text can have.

A block cannot bring a script, reach outside its own box, or style anything but
itself, so one from a stranger is safe to take in. Export, in the menu of a
block, gives its file; Import takes one, and so does pasting it on the list.

A published post keeps the look it went out with. After a change, the page of
the block offers to bring the posts that have it up to date.

## Widgets

A chart to hover over, a small simulation, a drawing that moves: what Claude
makes as an artifact or shows in a chat goes into a text as it is. It is made
for that one place, so it is in no list; a block is for what comes back.

- **Paste its code** into the text, or drop the `.jsx` or `.html` file there. A
  React component or HTML, either will do. Undo gives you the code instead.
- **Say what you want**: type `/`, Widget. What you write there goes to an agent,
  with what stands around it, and its answer is pasted back in the same place.
- **An agent that is connected** has `make_widget` and puts it in by itself.

What is wrong is said with its line. The code stays with the text: open it, change
it, or say what should be different.

React, recharts, lucide-react, motion, d3, three, chart.js, mathjs, lodash,
papaparse, Tailwind and the usual parts of shadcn/ui are there. HTML that loads a
library or a Google font has it brought in once, and is given it from here after
that. It runs in a frame of its own, so it cannot see or change the page around
it, whoever wrote it. It cannot ask for data either: `fetch` and `window.claude`
do not work. Pictures from https addresses do.
