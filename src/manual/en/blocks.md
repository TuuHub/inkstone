# Blocks and widgets

A block is something you use again: it has a name, a form and a look. A widget is made for one place in one text.

## Blocks

Settings, Blocks. Say what you would like, "a book with its cover, author and a line on it", and give it to an agent:

- **Any chat.** **Copy for an agent** puts your wish and all there is to know about blocks on the clipboard. Paste its answer back on the same page: you see the block before you take it, and what is wrong is said with its line.
- **A connected agent.** Tell it what you want. It saves the block here by itself, with nothing to paste. It needs to be allowed to [change settings](agents.md#what-it-may-do).
- **A coding agent** can keep it as a skill: `/api/blocks/skill` on your Inkstone is the file.
- **In Inkstone itself**, when it has a model to ask ([`ASK_URL`](server.md#settings-from-outside)).

To make one yourself, press **Blank** and choose how it is written. A file from somebody else goes in with **Import**, or pasted on this page.

## Change a block

Open a block, and say in the box at the top what should be different. Below it you see the block as published, as it is in feeds and mail, and how it is written in a text. A change works at once, also in the texts you are writing.

| Row | What it is for |
| --- | --- |
| Name in the text | What it is called where it is used, such as `eatery`. |
| Fields | What is filled in each time: text, a number, a choice, a switch, a picture, a link or a list. |
| Look | HTML and CSS, or the address of a page. |
| Addresses it knows | An address like this turns into the block when it is pasted. |
| Other names | More words that find it after `/`. |
| For agents | When an agent should use it. |

The built-in blocks can look different too. **Restore**, in the menu, brings the original back.

A published post keeps the look it went out with. After a change, **Update published posts** brings those that have the block up to date. Deleting a block leaves published posts as they are, and the editor shows its source.

## The code of a block

On the page of a block, go from **Form** to **Code**. All of it is one file:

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

`frame: https://maps.example.com/embed/{id}` instead of HTML puts a page there, for what needs scripts. `from: [https://maps.example.com/at/{id}]` turns such an address into the block when it is pasted. The rest is in [guide.ts](https://github.com/TuuHub/inkstone/blob/main/packages/core/src/shared/blocks/guide.ts), which is what agents are given.

There are three ways to write one: a line, `[!eatery …]`; a code block in its language, for one thing per line; and a quote that begins with `[!poem] Title`, for text with everything text can have.

In a block of lines whose shape is `{who}: {text}`, `{{chat}}` draws them as the built-in conversation does, with sides, faces and reactions.

A block cannot bring a script, reach outside its own box, or style anything but itself, so one from somebody else is safe to take in. To give yours away, choose **Export** in its menu.

## Widgets

A chart to hover over, a small simulation, a drawing that moves: what Claude makes as an artifact or shows in a chat goes into a text as it is. It is made for that one place, so it is in no list; a block is for what comes back.

- **Paste its code** into the text, or drop the `.jsx` or `.html` file there. A React component or HTML, either will do. Undo gives you the code instead.
- **Say what you want**: type `/`, Widget. What you write there goes to an agent, with what stands around it, and its answer is pasted back in the same place.
- **A connected agent**: tell it which post and where, and it puts the widget in by itself.

What is wrong is said with its line. The code stays with the text: open it, change it, or say what should be different.

React, recharts, lucide-react, motion, d3, three, chart.js, mathjs, lodash, papaparse, Tailwind and the usual parts of shadcn/ui are there. HTML that loads a library or a Google font has it brought in once, and is given it from here after that. It runs in a frame of its own, so it cannot see or change the page around it, whoever wrote it. It cannot ask for data either: `fetch` and `window.claude` do not work. Pictures from https addresses do.
