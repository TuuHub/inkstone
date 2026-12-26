// Typed key by key into an editor, as a keyboard sends it.

import { expect, test } from 'bun:test';
import { Editor, type AnyExtension } from '@tiptap/core';

import { CjkTyping, SmartPunctuation } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

function typed(keys: string, extensions: AnyExtension[] = [kit(), CjkTyping]): string {
  const editor = new Editor({ element: document.createElement('div'), extensions });
  const { view } = editor;
  for (const key of keys) {
    const { from, to } = view.state.selection;
    if (key === '\n') { editor.commands.enter(); continue; }
    if (!view.someProp('handleTextInput', (take) => take(view, from, to, key, () => view.state.tr.insertText(key, from, to)))) view.dispatch(view.state.tr.insertText(key, from, to));
  }
  const html = editor.getHTML();
  editor.destroy();
  return html;
}

test('marks between Chinese characters need no space around them', () => {
  expect(typed('今天**很冷**，')).toBe('<p>今天<strong>很冷</strong>，</p>');
  expect(typed('今天**很冷。**明天')).toBe('<p>今天<strong>很冷。</strong>明天</p>');
  expect(typed('她说*也许*')).toBe('<p>她说<em>也许</em></p>');
  expect(typed('运行`bun`')).toBe('<p>运行<code>bun</code></p>');
  expect(typed('原价~~三十~~')).toBe('<p>原价<s>三十</s></p>');
  // Not in the middle of a word in another script.
  expect(typed('2**3**')).toBe('<p>2**3**</p>');
});

test('what a Chinese keyboard sends begins a block as well', () => {
  expect(typed('》 雨')).toBe('<blockquote><p>雨</p></blockquote>');
  expect(typed('1。 雨')).toBe('<ol><li><p>雨</p></li></ol>');
  expect(typed('1、 雨')).toBe('<ol><li><p>雨</p></li></ol>');
  expect(typed('＃＃ 雨')).toBe('<h2>雨</h2>');
  expect(typed('···ts 雨')).toContain('<pre><code class="language-ts">雨</code></pre>');
});

test('full-width signs do the same as the usual ones, but only while they count', () => {
  const all = '原价～～三十～～，＊＊很冷＊＊，＊也许＊，｀bun｀';
  expect(typed(all)).toBe('<p>原价<s>三十</s>，<strong>很冷</strong>，<em>也许</em>，<code>bun</code></p>');
  const off = [kit(), CjkTyping.configure({ wide: () => false })];
  for (const keys of [all, '》 雨', '1、 雨', '＃＃ 雨', '见【这里】（https://example.com）']) expect(typed(keys, off)).toBe(`<p>${keys}</p>`);
  // What is no sign of a wide keyboard is left as it was.
  expect(typed('原价~~三十~~', off)).toBe('<p>原价<s>三十</s></p>');
  expect(typed('# 雨', off)).toBe('<h1>雨</h1>');
  // From one to another, a long breath, and a word in another script.
  for (const keys of ['10～20～30', '好～～～', 'a～～b～～']) expect(typed(keys)).toBe(`<p>${keys}</p>`);
});

test('a heading is of the first level there is', () => {
  const two = [kit({ heading: { levels: [2, 3] } }), CjkTyping];
  expect(['# 雨', '＃ 雨', '＃＃ 雨', '＃＃＃ 雨', '＃＃＃＃ 雨'].map((keys) => typed(keys, two))).toEqual(['<h2>雨</h2>', '<h2>雨</h2>', '<h2>雨</h2>', '<h3>雨</h3>', '<h3>雨</h3>']);
});

test('a link written in Markdown becomes one, and a picture does not', () => {
  expect(typed('见[这里](https://example.com/a_(b))。')).toMatch(/^<p>见<a [^>]*href="https:\/\/example\.com\/a_\(b\)"[^>]*>这里<\/a>。<\/p>$/u);
  expect(typed('![图](https://example.com/a.png)')).not.toContain('<a ');
});

test('an editor without some of it gets rules for the rest', () => {
  const small = [kit({ bold: false, blockquote: false, heading: false, link: false }), CjkTyping];
  expect(typed('今天**很冷**', small)).toBe('<p>今天**很冷**</p>');
  expect(typed('她说*也许*', small)).toBe('<p>她说<em>也许</em></p>');
});

test('quotes are printed as they are typed, but not in code, and only while it is on', () => {
  const book = (enabled: boolean) => [kit(), SmartPunctuation.configure({ enabled: () => enabled, skip: (before) => before.endsWith('id=') })];
  expect(typed('他说"好"...', book(true))).toBe('<p>他说“好”…</p>');
  expect(typed('id="4"', book(true))).toBe('<p>id="4”</p>');
  expect(typed('``` "a"', book(true))).toContain('"a"');
  expect(typed('他说"好"', book(false))).toBe('<p>他说"好"</p>');
  const editor = new Editor({ element: document.createElement('div'), extensions: book(true) });
  editor.view.someProp('handleTextInput', (take) => take(editor.view, 1, 1, '"', () => editor.state.tr.insertText('"')));
  expect(editor.getText()).toBe('“');
  editor.commands.undoInputRule();
  expect(editor.getText()).toBe('"');
  editor.destroy();
});
