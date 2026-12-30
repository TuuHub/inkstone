# @tuuhub/inkstone/tiptap

Extensions for [Tiptap 3](https://tiptap.dev), made for
[Inkstone](https://github.com/TuuHub/inkstone) and useful in any other editor. Take
the ones you want.

```sh
npm install @tuuhub/inkstone @tiptap/core @tiptap/pm
```

```ts
import { Editor } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { CjkTyping, SmartPunctuation } from '@tuuhub/inkstone/tiptap';

new Editor({ element, extensions: [StarterKit, CjkTyping, SmartPunctuation] });
```

| | |
| --- | --- |
| [`CjkTyping`](#cjktyping) | Markdown, typed in Chinese or Japanese |
| [`MarkdownHabits`](#markdownhabits) | What hands do that know Markdown from plain files |
| [`MarkdownSigns`](#markdownsigns) | The stars of **bold** words come back where the caret is |
| [`LinkTyping`](#linktyping) | An address becomes a link, also before a full stop |
| [`SmartPunctuation`](#smartpunctuation) | Curly quotes, dashes and ellipses |
| [`Around`](#around) | Quotes and brackets go around chosen words |
| [`Sentences`](#sentences) | A click with ⌘ chooses a sentence, which can then be moved |
| [`PlainCopy`](#plaincopy) | What is copied reads well where only words go |
| [`FocusMode`](#focusmode) | The sentence that is written in stays in front |
| [`Typewriter`](#typewriter) | The line that is written stays at one height |
| [`Changes`](#changes) | What changed since an earlier version, marked in the text |
| [`Composing`](#composing) | Others' edits wait while a word is being composed |

## CjkTyping

Tiptap wants a space before `**bold**`, which Chinese and Japanese never have. And a
Chinese keyboard sends 》 for `>`, · for a backtick and ＃ for `#`. With this, what such a
keyboard sends works:

| Typed | |
| --- | --- |
| `今天**很冷**` `*也许*` `~~三十~~` | Marks right after a character, also around full-width punctuation |
| `》` `1、` `1。` `＃＃` `···ts` | A quote, a list, a heading, a code block |
| `～～三十～～` `＊＊很冷＊＊` `＝＝字＝＝` `｀bun｀` | The same marks in full-width signs |
| `[这里](https://example.com)` | A link |

It has rules only for what your editor has. A heading gets the first level that is
switched on, so where headings begin at two, `#` makes one of those. Full-width signs count unless
`CjkTyping.configure({ wide: () => false })` says that they do not, and it is asked at each key.
`MarkdownHabits` takes the same option.

## MarkdownHabits

What Tiptap leaves out of Markdown as it is typed. Like `CjkTyping`, it has rules only for
what your editor has.

| Typed | |
| --- | --- |
| `- [ ]` `【】` | Something to do, also in a list that has begun with bullets |
| `1)` | A numbered list, which begins where you say |
| `-` `2.` `[ ]` in the next item | Nothing: the item has that sign already |
| `#####` | The deepest heading that is switched on, where there is none that deep |
| `| a | b |` and Enter | A table with these names over its columns |
| three backticks on the last line of code, and Enter | The end of the code |
| a backtick, `*` or `_` with words chosen | Code, italic or bold, where the words would have been replaced |
| `Mod-a` in code | The code, and at the second time everything |

## MarkdownSigns

Once `**bold**` is bold, its stars are gone, and so is Markdown's way of taking it back. With
this they are there again while the caret is in or beside the words, and they are letters:

- Backspace behind `**bold**` leaves `**bold*`, which is not bold. A star more, and it is again.
- `*so*` becomes `**so**` with one star more on each side, and the first of two signs may be written last.
- An arrow stops on both sides of a sign, so it is plain whether the next letter is bold.
- A link shows `(…)`, which is its address and a field at a click. `address` reads what is written there. One that has just been written stands there in full until the caret leaves it.
- They glide in and out (`glideMs`, 130 to begin with), so the words beside them do not jump.
- A heading has its `##` in the attribute `data-signs`; one more or fewer at its beginning is a level more or fewer.

They are drawn, and never in the document: a caret that passes by changes nothing for others.
`enabled` turns them off and on while somebody writes. When they are off, the first of two signs may still be written last. How they look is up to you: `.md-signs`, `.md-address`, `[data-signs]::after`.

## LinkTyping

Tiptap makes a link when a space follows the address. This does so at a full stop, a comma
or a bracket too, and in Chinese and Japanese, where no space comes: `见https://example.com。`

`isAddress` is for the option `shouldAutoLink` of Tiptap's own link. With it `README.md` and
`main.rs` are names of files, and not places in Moldova and Serbia.

```ts
StarterKit.configure({ link: { shouldAutoLink: isAddress } });
```

## SmartPunctuation

`"so"` becomes “so”, `--` a dash and `...` an ellipsis. Between Chinese characters they
are the Chinese ones, two characters wide, and a quote closes by whether one is open, since
there are no spaces to tell by. Backspace right after gives back what was typed. Code stays as it is.

```ts
SmartPunctuation.configure({
  enabled: () => settings.quotes, // asked at each key
  skip: (before) => before.endsWith('='), // leave the quote after this alone
});
```

`smarten(line)` does the same for one line without an editor.

## Around

A quote or a bracket typed over chosen words goes around them, where it would have replaced
them. The words stay chosen, so that a second pair goes inside the first, and the same key once more takes its pair away.
It knows `"` `'` `(` `[` `{`, and what Chinese, Japanese and French keyboards have: `“”` `「」` `『』`
`《》` `（）` `【】` `«»` and others. Either of the two will do, since a Chinese keyboard sends them by turns.
Inside a pair of its kind it takes the other: 〈〉 in 《》, ‘’ in “” and 『』 in 「」, and a pair in the chosen words changes likewise.

```ts
Around.configure({ curly: (before) => settings.quotes }); // “so” for ", asked at each key
```

## Sentences

A click with `⌘`, or `Ctrl` elsewhere than on a Mac, chooses the sentence, as in Word. A second one
chooses the block, as without this. `moveSentence` has a sentence that is chosen whole change places
with the one before or after it. Blanks stay where they were, and so does the full stop when the
last one has none. It gives `false` when no whole sentence is chosen.

```ts
Sentences.configure({ lang: 'en' }); // where sentences end is a matter of language
editor.commands.command(moveSentence(-1, 'en')); // or 1
```

## PlainCopy

For a chat, a mail or a terminal, which take words without formatting. Tiptap leaves out the
signs of a list there and puts an empty line before every item and every cell. With this, lists
have `- `, `1. ` and `- [ ] ` and stay together, and the rows of a table have tabs between
their cells, as a spreadsheet wants them. What takes formatting gets it as before.

```ts
PlainCopy.configure({ about: (node) => node.attrs.url ?? '' }); // what a block says beside its text
```

## FocusMode

Puts the class `now` on the sentence or block that is being written in, and `data-now` on
the editor meanwhile. How the rest steps back is up to your styles.

```ts
FocusMode.configure({ mode: () => 'sentence', lang: 'en' }); // or 'paragraph', or null
```

```css
.ProseMirror[data-now] { color: #aaa; }
.ProseMirror[data-now] .now { color: #111; }
```

## Typewriter

While somebody types, the text moves and the line stays, 45% down what is seen of it. It
stays out of the way of the mouse, and jumps instead of gliding for those who asked for less
motion.

```ts
Typewriter.configure({ enabled: () => settings.typewriter, height: 0.45 });
```

It finds what the text scrolls with by itself. Where a bar lies over the text, say so with
`frameOf: (dom) => ({ top, height })`, and with `scrollerOf` what it scrolls with.

## Changes

Holds the text against an earlier version.

```ts
import { Changes, countEdits, findEdits, showChanges } from '@tuuhub/inkstone/tiptap';

const before = editor.schema.nodeFromJSON(earlier);
const { key, meta } = showChanges(before, 0);
editor.view.dispatch(editor.state.tr.setMeta(key, meta));

countEdits(editor.state.doc, findEdits(before, editor.state.doc)); // { added: 7, removed: 2 }
```

With a number, every edit is shown word by word, with what was taken out behind what came in
its place, and one place is picked: a line with everything edited in it, or a block that came
or went. `placesOf(doc, edits)` says which edit is in which, for going from one to the next.
`showChanges(before, 0, { stacked: true })` shows each line that was edited twice instead, as it was over as it is.
With `-1` no place is picked.
What is typed in this editor meanwhile is no edit. `changesBehind(state)` says that somebody else wrote, or somebody in the midst
of an edit: then get the earlier text again and show that. `followBefore(before, was, now)` brings one up to what was written while it was on its way.
`editedIn(state, from, to)` says whether something there is shown as edited.
Without a number, only the blocks that changed are marked. `showChanges(null)` ends it.

The classes are yours to style: `ed-put`, `ed-cut` and `ed-restyled` for words, `ed-put-block`
and `ed-cut-block` for blocks, `ed-touched` for a line with edits in it, `ed-was` for that line as it was and `ed-stacked` for the text they are in, `ed-here` for the picked place, and `ed-changed`,
`ed-changed-text` and `ed-gone` without a number. `prefix` changes `ed-`.

### On a server

The comparison itself needs no editor and no page:

```ts
import { applyHunk, diff, splitHunk } from '@tuuhub/inkstone/tiptap/diff';

const hunks = diff(before, after); // two ProseMirror documents
```

Each hunk can be taken or left by itself. `splitHunk(before, hunk)` breaks one up further,
word by word, so that comments and carets next to it stay where they are. Apply them from last to
first: `hunks.toReversed().reduce(applyHunk, before)`. A Chinese sentence is compared character
by character, and two lines with little in common count as one gone and one new.

## Composing

For editors with several people in them. Chinese, Japanese and Korean are typed as letters that become
a word, and when somebody else's edit arrives near it meanwhile, browsers drop the word.
This tells you when to wait:

```ts
Composing.configure({
  hold: () => {
    connection.pause();
    return () => connection.resume();
  },
});
```

It also sees to it that Markdown counts for whoever types fast. Tiptap looks at a composed sign a moment
after it, and not at all once the next word has begun.
