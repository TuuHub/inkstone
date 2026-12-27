// What becomes of the words when their signs are written and taken away.

import { expect, test } from 'bun:test';
import { Editor } from '@tiptap/core';

import { CjkTyping, MarkdownHabits, MarkdownSigns } from '../src/index.ts';
import { caretIn } from '../src/spans.ts';
import { inPage, kit } from './page.ts';

inPage();

/** `←` `→` `⌫` `⌦` `⇤` are keys, everything else is typed. */
function after(keys: string, html = '<p></p>', drawn = [MarkdownSigns]): { html: string; line: string } {
  const editor = new Editor({ element: document.createElement('div'), extensions: [kit(), CjkTyping, MarkdownHabits, ...drawn], content: html });
  const { view } = editor;
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  const press = (key: string) => view.someProp('handleKeyDown', (take) => take(view, { key, preventDefault: () => undefined } as KeyboardEvent));
  for (const key of keys) {
    const { from, to } = view.state.selection;
    if (key === '⇤') { press('Home'); editor.commands.setTextSelection(view.state.selection.$from.start()); }
    else if (key === '←' || key === '→') { if (!press(key === '←' ? 'ArrowLeft' : 'ArrowRight')) editor.commands.setTextSelection(from + (key === '←' ? -1 : 1)); }
    else if (key === '⌫') { if (!press('Backspace')) view.dispatch(view.state.tr.delete(from - 1, from)); }
    else if (key === '⌦') { if (!press('Delete')) view.dispatch(view.state.tr.delete(from, from + 1)); }
    else if (!view.someProp('handleTextInput', (take) => take(view, from, to, key, () => view.state.tr.insertText(key, from, to)))) view.dispatch(view.state.tr.insertText(key, from, to));
  }
  const { $at, signs, past } = caretIn(view.state)!;
  const { parent, parentOffset } = $at;
  const line = parent.textBetween(0, parentOffset) + signs.slice(0, past).map(({ text }) => text).join('') + '|' + signs.slice(past).map(({ text }) => text).join('') + parent.textBetween(parentOffset, parent.content.size);
  const result = { html: editor.getHTML(), line };
  editor.destroy();
  return result;
}

test('a sign is a place of its own, and what is written on each side of it differs', () => {
  expect(after('今天**很冷**').line).toBe('今天很冷**|');
  expect(after('今天**很冷**啊').html).toBe('<p>今天<strong>很冷</strong>啊</p>');
  expect(after('今天**很冷**←啊').html).toBe('<p>今天<strong>很冷啊</strong></p>');
  expect(after('今天**很冷**⇤→→真').html).toBe('<p>今天真<strong>很冷</strong></p>');
  expect(after('今天**很冷**⇤→→→真').html).toBe('<p>今天<strong>真很冷</strong></p>');
  expect(after('⇤真', '<p><strong>很冷</strong></p>').html).toBe('<p>真<strong>很冷</strong></p>');
});

test('one letter less, and the words are what is written then', () => {
  expect(after('**bold**⌫').html).toBe('<p>**bold*</p>');
  expect(after('**bold**⌫*').html).toBe('<p><strong>bold</strong></p>');
  expect(after('**bold**⌫⇤⌦').html).toBe('<p><em>bold</em></p>');
  expect(after('`x`⌫').html).toBe('<p>`x</p>');
  expect(after('~~x~~⌫~').html).toBe('<p><s>x</s></p>');
  expect(after('[x](https://example.com)⌫').html).toBe('<p>[x](https://example.com</p>');
  expect(after('[x](https://example.com)⌫)').html).toContain('>x</a></p>');
  // The outer one is still there.
  expect(after('**a ~~b~~**←⌫').html).toBe('<p><strong>a ~~b~</strong></p>');
});

test('*so* on its way to **so**', () => {
  expect(after('*so*⇤→**').html).toBe('<p>***so*</p>');
  expect(after('*so*⇤→*').html).toBe('<p>**so*</p>');
  expect(after('*so*⇤→*→→*').html).toBe('<p><strong>so</strong></p>');
});

test('signs may be written in any order', () => {
  expect(after('⇤**', '<p>很冷**</p>').html).toBe('<p><strong>很冷</strong></p>');
  expect(after('⇤`', '<p>很冷`</p>').html).toBe('<p><code>很冷</code></p>');
  // Sums, and a star that is only one.
  expect(after('⇤→*', '<p>23*4</p>').html).toBe('<p>2*3*4</p>');
  expect(after('⇤*', '<p> a *</p>').html).not.toContain('<em>');
});

test('turned off, keys do what they do without it', () => {
  const off = [MarkdownSigns.configure({ enabled: () => false })];
  for (const [keys, html] of [
    ['今天**很冷**⌫'], ['**bold**啊⌫⌫'], ['*so*⇤*'], ['*so*←⌦'], ['⇤→*', '<p><strong>so</strong></p>'], ['⌫', '<p>a <strong>b</strong></p>'],
    ['⇤#', '<h2>T</h2>'], ['⇤⌦', '<h3>T</h3>'], ['⇤→→真', '<p>今天<strong>很冷</strong></p>'],
  ]) expect([keys, after(keys!, html, off).html]).toEqual([keys, after(keys!, html, []).html]);
  // But for this, which would stand there as stars for readers too.
  expect(after('⇤**', '<p>很冷**</p>', off).html).toBe('<p><strong>很冷</strong></p>');
});

test('a heading has its number signs beside it', () => {
  expect(after('⇤#', '<h2>T</h2>').html).toBe('<h3>T</h3>');
  expect(after('⇤⌫', '<h3>T</h3>').html).toBe('<h2>T</h2>');
  expect(after('⇤#', '<h6>T</h6>').html).toBe('<h6>T</h6>');
  expect(after('#', '<h2>T</h2>').html).toBe('<h2>T#</h2>');
});

test('passing by changes nothing', () => {
  const html = '<p>a <strong>b <em>c</em></strong> <code>d</code></p>';
  expect(after('⇤→→→→→→→→→→→→→←←←←←←', html).html).toBe(html);
});
