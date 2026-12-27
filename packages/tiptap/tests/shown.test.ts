import { expect, test } from 'bun:test';
import { Editor, type Extensions } from '@tiptap/core';

import { Changes, changesShown, Composing, FocusMode, showChanges } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

const open = (content: string, ...extensions: Extensions) => new Editor({ element: document.createElement('div'), extensions: [kit(), ...extensions], content });
const marked = (editor: Editor, selector: string) => [...editor.view.dom.querySelectorAll(selector)].map(({ textContent }) => textContent);

test('the sentence that is written in stays in front, or the block', () => {
  let mode: 'sentence' | 'paragraph' | null = 'sentence';
  const editor = open('<p>It rained. We went out. It stopped.</p><p>雨停了。我们出门。</p>', FocusMode.configure({ mode: () => mode, lang: 'zh' }));
  editor.commands.setTextSelection(15);
  expect(marked(editor, '.now')).toEqual(['We went out. ']);
  expect(editor.view.dom.hasAttribute('data-now')).toBe(true);
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  expect(marked(editor, '.now')).toEqual(['我们出门。']);
  mode = 'paragraph';
  editor.commands.setTextSelection(3);
  expect(marked(editor, '.now')).toEqual(['It rained. We went out. It stopped.']);
  mode = null;
  editor.commands.setTextSelection(4);
  expect(marked(editor, '.now')).toEqual([]);
  expect(editor.view.dom.hasAttribute('data-now')).toBe(false);
  editor.destroy();
});

test('what changed is marked in the text, and what is gone is shown where it was', () => {
  const editor = open('<p>We walked home in the rain.</p><p>Then it stopped.</p>', Changes.configure({ prefix: 'my-', deletedBlock: () => 'Something' }));
  const before = editor.schema.nodeFromJSON({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'We drove home in the rain.' }] }, { type: 'horizontalRule' }, { type: 'paragraph', content: [{ type: 'text', text: 'Then it stopped.' }] },
  ] });
  const show = (...asked: Parameters<typeof showChanges>) => { const { key, meta } = showChanges(...asked); editor.view.dispatch(editor.state.tr.setMeta(key, meta)); };
  expect(changesShown(editor.state)).toBe(false);
  show(before, 0);
  expect(changesShown(editor.state)).toBe(true);
  expect([marked(editor, 'del.my-cut'), marked(editor, 'ins.my-put'), marked(editor, '.my-cut-block'), marked(editor, '.my-here')]).toEqual([['drove'], ['walked'], ['Something'], ['We walkeddrove home in the rain.', 'walked', 'drove']]);
  show(before, 0, { stacked: true });
  expect([...editor.view.dom.children].slice(0, 2).map((line) => [line.className.replace(' ProseMirror-widget', ''), line.textContent])).toEqual([['my-was my-here', 'We drove home in the rain.'], ['my-touched my-here', 'We walked home in the rain.']]);
  expect([marked(editor, 'del.my-cut'), marked(editor, 'ins.my-put'), marked(editor, '.my-cut-block'), editor.view.dom.classList.contains('my-stacked')]).toEqual([['drove'], ['walked'], ['Something'], true]);
  show(before);
  expect(editor.view.dom.classList.contains('my-stacked')).toBe(false);
  expect([marked(editor, '.my-changed-text'), marked(editor, '.my-gone')]).toEqual([['walked'], ['Something']]);
  show(null);
  expect([changesShown(editor.state), editor.view.dom.querySelector('[class^="my-"]')]).toEqual([false, null]);
  editor.destroy();
});

test('while a word is composed, what others write is held', async () => {
  const told: string[] = [];
  const editor = open('<p>你好</p>', Composing.configure({ hold: () => { told.push('hold'); return () => { told.push('go on'); }; } }));
  const { dom } = editor.view;
  dom.dispatchEvent(new window.Event('compositionstart'));
  expect(told).toEqual(['hold']);
  await Bun.sleep(10);
  // However it ends: another word, or the editor closed over it.
  dom.dispatchEvent(new window.Event('compositionstart'));
  editor.destroy();
  expect(told).toEqual(['hold', 'go on']);
});

test('a sign that is composed counts, also when the next word begins at once', async () => {
  const editor = open('<p></p>', Composing);
  const { dom } = editor.view;
  const compose = (words: string) => {
    dom.dispatchEvent(new window.Event('compositionstart'));
    editor.view.dispatch(editor.state.tr.insertText(words));
    dom.dispatchEvent(new window.Event('compositionend'));
  };
  for (const words of ['It was ', '**', 'cold', '**', ', and ', '`', 'wet', '`', '.']) compose(words);
  await Bun.sleep(10);
  expect(editor.getHTML()).toBe('<p>It was <strong>cold</strong>, and <code>wet</code>.</p>');
  editor.destroy();
});
