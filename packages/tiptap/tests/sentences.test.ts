// A sentence is chosen, and goes past the next one.

import { expect, test } from 'bun:test';
import { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

import { moveSentence, sentenceAround } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

const open = (html: string) => new Editor({ element: document.createElement('div'), extensions: [kit()], content: html });
/** The sentence with `word` in it is chosen and moved. What is chosen then is in brackets behind it. */
function moved(html: string, word: string, direction: -1 | 1, lang = 'zh'): string | false {
  const editor = open(html);
  const { doc } = editor.state;
  let at = -1;
  doc.descendants((node, pos) => { const index = node.text?.indexOf(word) ?? -1; if (index >= 0) at = pos + index; });
  const { from, to } = sentenceAround(doc, at, lang)!;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, from, to)));
  const done = editor.commands.command(moveSentence(direction, lang));
  const { selection } = editor.state;
  const made = `${editor.getHTML()} [${editor.state.doc.textBetween(selection.from, selection.to)}]`;
  editor.destroy();
  return done && made;
}

test('from its first letter to its last sign', () => {
  const editor = open('<p>他说：“下雨了。”没有人信。[^1] It rained. Nobody minded!</p>');
  const { doc } = editor.state;
  const at = (pos: number, lang = 'zh') => { const it = sentenceAround(doc, pos, lang)!; return doc.textBetween(it.from, it.to); };
  expect(at(3)).toBe('他说：“下雨了。”');
  expect(at(11)).toBe('没有人信。[^1]');
  expect(at(17)).toBe('没有人信。[^1]');
  expect(at(24)).toBe('It rained.');
  expect(at(doc.content.size - 1)).toBe('Nobody minded!');
  editor.destroy();
  const code = open('<pre><code>a. b.</code></pre>');
  expect(sentenceAround(code.state.doc, 2)).toBeNull();
  code.destroy();
});

test('it changes places with the one before or after it, and stays chosen', () => {
  expect(moved('<p>一。二二。三。</p>', '二', -1)).toBe('<p>二二。一。三。</p> [二二。]');
  expect(moved('<p>一。二二。三。</p>', '二', 1)).toBe('<p>一。三。二二。</p> [二二。]');
  expect(moved('<p>One. Two two. Three.</p>', 'Two', -1, 'en')).toBe('<p>Two two. One. Three.</p> [Two two.]');
  expect(moved('<p>One. Two two. Three.</p>', 'Two', 1, 'en')).toBe('<p>One. Three. Two two.</p> [Two two.]');
  expect(moved('<p>一。<strong>二</strong>二。三。</p>', '二', 1)).toBe('<p>一。三。<strong>二</strong>二。</p> [二二。]');
});

test('the full stop stays where it was when the last one has none', () => {
  expect(moved('<p>一。二二</p>', '二', -1)).toBe('<p>二二。一</p> [二二]');
  expect(moved('<p>一一。二</p>', '一', 1)).toBe('<p>二。一一</p> [一一]');
  expect(moved('<p>One. Two</p>', 'Two', -1, 'en')).toBe('<p>Two. One</p> [Two]');
});

test('at the end of its line it stays, and all of a line is no part of it', () => {
  expect(moved('<p>一。二。</p><p>三。</p>', '一', -1)).toBe('<p>一。二。</p><p>三。</p> [一。]');
  expect(moved('<p>一。</p><p>三。</p>', '一', 1)).toBe(false);
  const editor = open('<p>一二三。四。</p>');
  editor.commands.setTextSelection({ from: 2, to: 4 });
  expect(editor.commands.command(moveSentence(1, 'zh'))).toBe(false);
  editor.destroy();
});
