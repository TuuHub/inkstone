import { expect, test } from 'bun:test';
import type { JSONContent } from '@tiptap/core';
import { Slice } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { choicesIn, forReaders, hiddenIn, sliceForReaders } from '../src/aside.ts';
import { Texts } from '../src/index.ts';
import { readShared, textIn, writeShared } from '../src/yjs.ts';

const texts = new Texts();
const hidden = { type: 'hidden' };
const text = (said: string, ...marks: object[]): JSONContent => ({ type: 'text', text: said, ...(marks.length ? { marks: marks as JSONContent['marks'] } : {}) });
const line = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content });
const made = (...content: JSONContent[]) => texts.fromJSON({ type: 'doc', content });
const said = (...content: JSONContent[]) => texts.toMarkdown(forReaders(made(...content)).node);
const either = (before: string[], after: string[]) => ({ type: 'alternatives', attrs: { before: before.map((one) => [text(one)]), after: after.map((one) => [text(one)]) } });

test('readers do not get what is hidden from them', () => {
  expect(said(line(text('下雨了。'), text('不确定是不是周二。', hidden), text('街上没有人。')))).toBe('下雨了。街上没有人。');
  // Of the two blanks around it one stays, and none at an end.
  expect(said(line(text('It rained. '), text('Tuesday?', hidden), text(' Nobody was out.')))).toBe('It rained. Nobody was out.');
  expect(said(line(text('It rained. '), text('Tuesday?', hidden)))).toBe('It rained.');
  expect(said(line(text('一')), line(text('二', hidden)), line(text('三')))).toBe('一\n\n三');
  // Code in a line is hidden like the words around it.
  expect(said(line(text('run '), text('see ', hidden), text('rm -rf', { type: 'code' }, hidden), text(' first', hidden), text(' this')))).toBe('run this');
});

test('what held only hidden words goes with them, and the rest keeps its shape', () => {
  const list = (...items: JSONContent[][]): JSONContent => ({ type: 'bulletList', content: items.map((content) => ({ type: 'listItem', content })) });
  expect(said(list([line(text('一'))], [line(text('二', hidden))], [line(text('三'))]))).toBe('- 一\n- 三');
  expect(said(line(text('前')), list([line(text('一', hidden))]))).toBe('前');
  expect(said({ type: 'blockquote', content: [line(text('一', hidden)), line(text('二'))] })).toBe('> 二');
  // An item with others under it has a line of its own, though it is empty.
  const under = forReaders(made(list([line(text('一', hidden)), list([line(text('二'))])]))).node;
  under.check();
  expect(under.textContent).toBe('二');
  const cell = (...content: JSONContent[]) => ({ type: 'tableCell', content: [line(...content)] });
  const table = forReaders(made({ type: 'table', content: [{ type: 'tableRow', content: [cell(text('一', hidden)), cell(text('二'))] }] })).node;
  table.check();
  expect(table.firstChild!.firstChild!.childCount).toBe(2);
  const none = forReaders(made(line(text('一', hidden)), line(text('二', hidden)))).node;
  expect(none.toJSON()).toEqual(texts.blank().toJSON());
});

test('a formula is hidden with the words around it, though a shared text keeps no mark on it', () => {
  const math = { type: 'math', attrs: { tex: 'x' } };
  const doc = new Y.Doc();
  writeShared(textIn(doc), made(line(text('一'), text('二', hidden), { ...math, marks: [hidden] }, text('三', hidden), text('四'))));
  const read = readShared(textIn(doc), texts.schema);
  expect(texts.toMarkdown(forReaders(read).node)).toBe('一四');
  expect(hiddenIn(read.firstChild!)).toEqual([{ from: 1, to: 4 }]);
  // At the end of its line it belongs to what is before it, and between the two to what is seen.
  expect(said(line(text('一', hidden), math), line(text('二', hidden), math, text('三')))).toBe('$x$三');
});

test('a footnote goes with the last place that spoke of it', () => {
  expect(said(line(text('一'), text('二[^1]', hidden)), line(text('三[^2]')), line(text('[^1]: 甲')), line(text('[^2]: 乙')))).toBe('一\n\n三[^2]\n\n[^2]: 乙');
  expect(said(line(text('一[^1]'), text('二[^1]', hidden)), line(text('[^1]: 甲')))).toBe('一[^1]\n\n[^1]: 甲');
});

test('of several ways to say a sentence readers get the one that is shown', () => {
  const doc = made(line(text('下雨了。', either(['天漏了。'], ['雨来了。'])), text('街上没有人。')));
  expect(texts.toMarkdown(forReaders(doc).node)).toBe('下雨了。街上没有人。');
  expect(texts.html(doc)).toBe('<p>下雨了。街上没有人。</p>');
  expect(texts.words(doc)).toBe(8);
  expect(texts.opening(doc)).toBe('下雨了。街上没有人。');
  const [choice] = choicesIn(doc.firstChild!, 1);
  expect(choice).toMatchObject({ from: 1, to: 5, at: 1 });
  expect(choice!.all.map((one) => one[0]!.text)).toEqual(['天漏了。', '下雨了。', '雨来了。']);
});

test('places are told from the text to what readers get, and back', () => {
  const { node, out, back } = forReaders(made(line(text('一二'), text('三四', hidden), text('五六'))));
  expect(node.textContent).toBe('一二五六');
  expect([out(5), out(7), back(3), back(3, -1), back(4)]).toEqual([3, 5, 5, 3, 6]);
  const plain = made(line(text('一')));
  expect(forReaders(plain).node).toBe(plain);
});

test('both are written in Markdown, and read from it', () => {
  const doc = made(
    line(text('下雨了。'), text('是周', hidden), text('二', { type: 'bold' }, hidden), text('吗 `x`？', hidden)),
    line(text('他说：'), { ...text('下<雨>了。', either(['天漏了。'], ['雨来了。', '起雨了。'])) }, text('街上没有人。')),
    line(text('只有'), text('看得见的', either(['一句'], [])), text('藏起来的', either(['一句'], []), hidden)),
  );
  const markdown = texts.toMarkdown(doc);
  expect(markdown.split('\n\n')[0]).toStartWith('下雨了。<span hidden>是周**二**吗');
  expect(markdown.split('\n\n')[1]).toBe('他说：<span data-alternatives><span data-alternative hidden>天漏了。</span>下&lt;雨&gt;了。<span data-alternative hidden>雨来了。</span><span data-alternative hidden>起雨了。</span></span>街上没有人。');
  expect(texts.fromMarkdown(markdown).toJSON()).toEqual(doc.toJSON());
  // One that nothing closes is words like any other.
  expect(texts.fromMarkdown('一<span hidden>二').textContent).toBe('一二');
});

test('what is copied is what readers would get', () => {
  const doc = made(line(text('一'), text('二', hidden), text('三', either(['四'], []))), line(text('五', hidden)), line(text('六')));
  const slice = (from: number, to: number) => sliceForReaders(doc.slice(from, to)) as Slice;
  const all = slice(1, doc.content.size - 1);
  expect(all.content.toJSON()).toMatchObject([line(text('一三')), line(text('六'))]);
  expect([all.openStart, all.openEnd]).toEqual([1, 1]);
  // Chosen by themselves, they are what somebody wants to take along.
  expect(slice(2, 3).content.toJSON()).toMatchObject([text('二', hidden)]);
});
