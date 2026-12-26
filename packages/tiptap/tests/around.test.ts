// What a quote or a bracket does to the words that are chosen.

import { expect, test } from 'bun:test';
import { Editor } from '@tiptap/core';
import { AllSelection, TextSelection } from '@tiptap/pm/state';

import { Around, MarkdownHabits, SmartPunctuation, pairOf } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

/** In `html`, `^` and `$` say from where to where is chosen. What comes back has them again, looking like what is before them. */
function pressed(html: string, keys: string[], curly = false): string {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: [kit({ link: { HTMLAttributes: { target: null, rel: null } } }), MarkdownHabits, SmartPunctuation.configure({ enabled: () => curly }), Around.configure({ curly: () => curly })],
    content: html,
  });
  const { view } = editor;
  const at = (sign: string) => {
    let found = -1;
    view.state.doc.descendants((node, pos) => { const index = node.text?.indexOf(sign) ?? -1; if (index >= 0) found = pos + index; });
    view.dispatch(view.state.tr.delete(found, found + 1));
    return found;
  };
  const [from, to] = [at('^'), at('$')];
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
  for (const key of keys) {
    const { selection } = view.state;
    if (!view.someProp('handleTextInput', (take) => take(view, selection.from, selection.to, key, () => view.state.tr.insertText(key)))) view.dispatch(view.state.tr.insertText(key));
  }
  const { selection } = view.state;
  view.dispatch(view.state.tr.insertText('$', selection.to));
  view.dispatch(view.state.tr.insertText('^', selection.from));
  const made = editor.getHTML();
  editor.destroy();
  return made;
}

test('it goes around the words, and they stay chosen', () => {
  expect(pressed('<p>a ^word$ b</p>', ['"'])).toBe('<p>a "^word$" b</p>');
  expect(pressed('<p>a ^word$ b</p>', ['"'], true)).toBe('<p>a “^word$” b</p>');
  expect(pressed('<p>a ^word$ b</p>', ["'"], true)).toBe('<p>a ‘^word$’ b</p>');
  expect(pressed('<p>a ^word$ b</p>', ['('])).toBe('<p>a (^word$) b</p>');
  expect(pressed('<p>读^雨$吧</p>', ['《'])).toBe('<p>读《^雨$》吧</p>');
  expect(pressed('<p>读^雨$吧</p>', ['《', '「'])).toBe('<p>读《「^雨$」》吧</p>');
});

test('either of the two will do, and both at once', () => {
  for (const key of ['“', '”', '“”']) expect(pressed('<p>读^雨$吧</p>', [key])).toBe('<p>读“^雨$”吧</p>');
  expect(pairOf('）')).toEqual(['（', '）']);
  expect(pairOf('')).toBeNull();
  expect(pairOf('a')).toBeNull();
  expect(pairOf('“」')).toBeNull();
});

test('once more takes it away', () => {
  expect(pressed('<p>读^雨$吧</p>', ['“', '”'])).toBe('<p>读^雨$吧</p>');
  expect(pressed('<p>^word$</p>', ['"', '"'], true)).toBe('<p>^word$</p>');
});

test('blanks at the ends stay outside, and so does a line of which nothing was chosen', () => {
  expect(pressed('<p>a^ word $b</p>', ['('])).toBe('<p>a (^word$) b</p>');
  expect(pressed('<p>^one</p><p>$two</p>', ['('])).toBe('<p>(^one$)</p><p>two</p>');
  expect(pressed('<p>one^</p><p>two$</p>', ['('])).toBe('<p>one</p><p>(^two$)</p>');
  expect(pressed('<p>^one</p><p>two$</p>', ['「'])).toBe('<p>「^one</p><p>two$」</p>');
});

test('all there is counts as chosen words too', () => {
  const editor = new Editor({ element: document.createElement('div'), extensions: [kit(), Around], content: '<ul><li><p>one</p></li></ul><p>two</p>' });
  const { view } = editor;
  view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
  expect(view.someProp('handleTextInput', (take) => take(view, 0, view.state.doc.content.size, '「', () => view.state.tr))).toBe(true);
  expect(editor.getHTML()).toBe('<ul><li><p>「one</p></li></ul><p>two」</p>');
  editor.destroy();
});

test('a sign alone, and nothing chosen, is as before', () => {
  expect(pressed('<p>a ^-$ b</p>', ['('])).toBe('<p>a (^$ b</p>');
  expect(pressed('<p>a^$</p>', ['('])).toBe('<p>a(^$</p>');
});

test('both look like what they stand in', () => {
  expect(pressed('<p>a <strong>^word$</strong> b</p>', ['('])).toBe('<p>a (^<strong>word$</strong>) b</p>');
  expect(pressed('<p><strong>^word$</strong> b</p>', ['('])).toBe('<p>(^<strong>word$</strong>) b</p>');
  expect(pressed('<p><strong>^word$</strong></p>', ['('])).toBe('<p><strong>(^word$)</strong></p>');
  expect(pressed('<p><strong>a ^word$ b</strong></p>', ['('])).toBe('<p><strong>a (^word$) b</strong></p>');
  expect(pressed('<p><a href="https://example.com">^word$</a></p>', ['('])).toBe('<p>(^<a href="https://example.com">word$</a>)</p>');
});

test('quotes in code stay straight', () => {
  expect(pressed('<p>a <code>b ^word$ c</code></p>', ['"'], true)).toBe('<p>a <code>b "^word$" c</code></p>');
  expect(pressed('<p>a <code>^word$</code> b</p>', ['"'], true)).toBe('<p>a “^<code>word$</code>” b</p>');
  expect(pressed('<pre><code>let a = ^b$;</code></pre>', ['"'], true)).toBe('<pre><code>let a = "^b$";</code></pre>');
});
