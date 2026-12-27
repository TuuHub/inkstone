import { expect, test } from 'bun:test';

import { Texts } from '#core/server/text.ts';
import { both, closed, piecesOf, saidAside, samePlace, steps, toSource, toText } from '../src/client/editor/source.ts';

const texts = new Texts([]);
const read = (markdown: string) => texts.fromMarkdown(markdown);
const written = (markdown: string) => piecesOf(read(markdown), (block) => texts.blockMarkdown(block.toJSON()));

const LONG = `## Rain in **May**

It *rained* all day, [as they said](https://a.example/rain-in-may), and nobody was out.

- One
- Two **three**
  - Four

> Said by somebody
> and by another

\`\`\`js
const rain = 1;

rain + 2;
\`\`\`

| Day | Weather |
| --- | ------- |
| 1   | Rain    |

终于停了，**天**也亮了。`;

test('what is typed in it goes over in steps that touch nothing else', () => {
  let seed = 11;
  const roll = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
  const text = () => Array.from({ length: roll(7) }, () => ['', 'a', 'ab', 'b', 'ba'][roll(5)]!).join('\n');
  for (let round = 0; round < 4000; round += 1) {
    const [was, now] = [text(), text()];
    let made = was;
    for (const { from, to, put } of steps(was, now)) made = made.slice(0, from) + put + made.slice(to);
    expect([was, now, made]).toEqual([was, now, now]);
  }
  expect(steps('one\ntwo\nthree', 'one\ntwo!\nthree\nfour')).toEqual([{ from: 13, to: 13, put: '\nfour' }, { from: 7, to: 7, put: '!' }]);
  expect(steps('one', 'one')).toEqual([]);
});

test('others write in it at the same time, and nobody loses a word', () => {
  expect(both('a b\n\nc', 'a b!\n\nc', 'a b\n\nc d')).toBe('a b!\n\nc d');
  // Within one paragraph.
  expect(both('It rained in May.', 'It **rained** in May.', 'It rained in late May.')).toBe('It **rained** in late May.');
  // The same word: both stand there.
  expect(both('a\n\nrain\n\nb', 'a\n\nsnow\n\nb', 'a\n\nhail\n\nb')).toBe('a\n\nhail\n\nsnow\n\nb');
});

test('what is as it was in the text is so in the Markdown', () => {
  expect(written(LONG).markdown).toBe(texts.toMarkdown(read(LONG)));
  const set = '\u3000\u3000雨停了。\n\n第二段。';
  expect(written(set).markdown).toBe(texts.toMarkdown(read(set)));
  expect(written('').markdown).toBe('');
});

test('code that is not closed yet takes nothing with it that stands below', () => {
  const was = 'a\n\nb\n\n```js\nc\n```\n\nd';
  expect(closed(was, was)).toBe(was);
  expect(closed(was, 'a\n\n```\n\nb\n\n```js\nc\n```\n\nd')).toBe('a\n\n```\n```\n\nb\n\n```js\nc\n```\n\nd');
  expect(closed('a\n\nb', 'a\n\n```js\nlet x\n\nb')).toBe('a\n\n```js\nlet x\n```\n\nb');
  // It goes on that way until it is closed.
  expect(closed('a\n\n```js\nlet x\n```\n\nb', 'a\n\n```js\nlet xy\n\nb')).toBe('a\n\n```js\nlet xy\n```\n\nb');
  expect(closed('a\n\n~~~\nx\n~~~\n\nb', 'a\n\n~~~\nx\n\nb')).toBe('a\n\n~~~\nx\n~~~\n\nb');
  // Somebody means it: the end of it is typed as well.
  expect(closed('a\n\n```\n```\n\nb\n\nc', 'a\n\n```\n\nb\n\n```\n\nc')).toBe('a\n\n```\n\nb\n\n```\n\nc');
  // Nothing below, and nothing to keep.
  expect(closed('a', 'a\n\n```\nb')).toBe('a\n\n```\nb');
  // Left as it is, what is closed counts, and what is not takes nothing even then.
  const odd = 'a\n\n```\n\nb\n\n```js\nc\n```\n\nd';
  expect(closed(was, odd, true)).toBe(odd);
  expect(closed('a\n\nb', 'a\n\n```\n\nb', true)).toBe('a\n\n```\n```\n\nb');
});

test('a comment is kept as words that readers do not get, and code stays code', () => {
  const said = 'It rained. <!-- since when? -->\n\n<!--\nAsk Ada.\n\nAnd Wren.\n-->\n\nUse `<!-- x -->` so:\n\n```html\n<!-- y -->\n```';
  const text = texts.toMarkdown(read(saidAside(said)));
  expect(text).toBe('It rained. <span hidden>since when?</span>\n\n<span hidden>Ask Ada.</span>\n\n<span hidden>And Wren.</span>\n\nUse `<!-- x -->` so:\n\n```html\n<!-- y -->\n```');
  expect(saidAside('no <!-- end')).toBe('no <!-- end');
});

test('the caret is at the same letter in both', () => {
  const doc = read(LONG);
  const { markdown, pieces } = written(LONG);
  const at = (words: string) => {
    let found = -1;
    doc.descendants((node, pos) => { if (found < 0 && node.isText && node.text!.includes(words)) found = pos + node.text!.indexOf(words); });
    return found;
  };
  for (const words of ['Rain in', 'May', 'rained', 'as they', ', and nobody', 'One', 'Two', 'three', 'Four', 'Said', 'and by another', 'const', 'rain + 2', 'Weather', '终于', '天', '也亮']) {
    const from = at(words);
    const offset = toSource(pieces, from + 1);
    expect([words, markdown.slice(offset - 1, offset - 1 + words.length)]).toEqual([words, words]);
    expect([words, toText(pieces, offset)]).toEqual([words, from + 1]);
  }
  // At the very start of a line its signs are before it, and from among them it is the start of the words.
  expect(markdown.slice(toSource(pieces, at('One')))).toStartWith('One');
  expect(toText(pieces, markdown.indexOf('- Two'))).toBe(at('Two'));
  expect(toText(pieces, 0)).toBe(at('Rain in'));
  expect(toText(pieces, markdown.length)).toBe(doc.content.size - 1);
  // Behind the last letter, past the signs.
  expect(toText(pieces, markdown.indexOf('**\n\nIt') + 2)).toBe(at('May') + 3);
});

test('and in one that was written another way than it is kept', () => {
  const said = '* one\n* two\n\n\n\n| a | b |\n|-|-|\n| c | d |\n\nlast one';
  const now = texts.toMarkdown(read(said));
  for (const words of ['two', 'last', 'one']) expect([words, now.slice(samePlace(said, now, said.lastIndexOf(words) + 1) - 1).startsWith(words)]).toEqual([words, true]);
});
