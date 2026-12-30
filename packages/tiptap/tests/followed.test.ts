// While the edits of somebody else are shown, what is written here is none of them.

import { expect, test } from 'bun:test';
import { Editor } from '@tiptap/core';

import { Changes, changesBehind, editedIn, findEdits, followBefore, showChanges } from '../src/index.ts';
import { inPage, kit } from './page.ts';

inPage();

const p = (text: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
const BEFORE = ['We drove home in the rain.', 'Then it stopped.', 'Nobody had an umbrella.'];
const NOW = ['We walked home in the rain.', 'Then it stopped.', 'A dog barked.', 'Nobody had an umbrella.'];

function shown(was = BEFORE, now = NOW) {
  const editor = new Editor({ element: document.createElement('div'), extensions: [kit(), Changes], content: { type: 'doc', content: now.map(p) } });
  const before = editor.schema.nodeFromJSON({ type: 'doc', content: was.map(p) });
  const show = (at = -1) => { const { key, meta } = showChanges(before, at); editor.view.dispatch(editor.state.tr.setMeta(key, meta)); };
  show();
  const at = (words: string, after = true) => {
    let found = -1;
    editor.state.doc.descendants((node, pos) => { const index = node.isText ? node.text!.indexOf(words) : -1; if (index >= 0 && found < 0) found = pos + index + (after ? words.length : 0); });
    return found;
  };
  const marks = () => ({
    put: [...editor.view.dom.querySelectorAll('.ed-put, .ed-put-block')].map(({ textContent }) => textContent),
    cut: [...editor.view.dom.querySelectorAll('.ed-cut, .ed-cut-block')].map(({ textContent }) => textContent),
  });
  return { editor, before, show, at, marks };
}
const THEIRS = { put: ['walked', 'A dog barked.'], cut: ['drove'] };

test('what is typed, styled, split and taken out beside the edits is no edit', () => {
  const { editor, at, marks, show } = shown();
  expect(marks()).toEqual(THEIRS);
  const steps: (() => void)[] = [
    () => { editor.commands.insertContentAt(at('home'), ' slowly'); },
    () => { editor.commands.insertContentAt(at('stopped'), ' at last'); },
    // Right behind what they put in, and right before it.
    () => { editor.commands.insertContentAt(at('walked'), ' all the way'); },
    () => { editor.commands.insertContentAt(at('walked', false), 'both '); },
    () => { editor.view.dispatch(editor.state.tr.split(at('Then it'))); },
    () => { editor.commands.setTextSelection({ from: at('Nobody', false), to: at('Nobody') }); editor.commands.toggleBold(); },
    () => { editor.view.dispatch(editor.state.tr.delete(at(' in the rain', false), at(' in the rain'))); },
    // Two in one go.
    () => { const { tr } = editor.state; editor.view.dispatch(tr.insertText('!', at('umbrella')).insertText('So ', 1)); },
  ];
  for (const [index, step] of steps.entries()) {
    step();
    expect([index, marks(), changesBehind(editor.state)]).toEqual([index, THEIRS, false]);
  }
  // Going to one of them shows the same, and does not forget what was written.
  show(0);
  expect(marks()).toEqual(THEIRS);
  expect(editor.view.dom.querySelectorAll('.ed-here').length).toBeGreaterThan(0);
  editor.destroy();
});

test('with none of them picked, none stands out', () => {
  const { editor } = shown();
  expect(editor.view.dom.querySelector('.ed-here')).toBeNull();
  editor.destroy();
});

test('whoever writes in the midst of an edit, or somebody elsewhere, has it asked for anew', () => {
  for (const write of [
    ({ editor, at }: ReturnType<typeof shown>) => editor.view.dispatch(editor.state.tr.insertText('x', at('walk'))),
    ({ editor, at }: ReturnType<typeof shown>) => editor.view.dispatch(editor.state.tr.delete(at('We', false), at('home'))),
    ({ editor }: ReturnType<typeof shown>) => editor.view.dispatch(editor.state.tr.insertText('x', 1).setMeta('y-sync$', { isChangeOrigin: true })),
  ]) {
    const all = shown();
    expect(changesBehind(all.editor.state)).toBe(false);
    write(all);
    expect(changesBehind(all.editor.state)).toBe(true);
    // Until it is there, what was theirs is still shown.
    expect(all.marks().put).toContain('A dog barked.');
    all.editor.destroy();
  }
});

test('a word put into theirs is shown as one with it until they are asked for anew', () => {
  const { editor, at, marks } = shown();
  for (const letter of 'very ') editor.view.dispatch(editor.state.tr.insertText(letter, at('A ') + 'very '.indexOf(letter)));
  editor.view.dispatch(editor.state.tr.insertText('!', at('umbrella')));
  expect([marks(), changesBehind(editor.state)]).toEqual([{ put: ['walked', 'A very dog barked.'], cut: ['drove'] }, true]);
  editor.destroy();
});

test('an undo, which puts in the whole text anew, is followed too', () => {
  const { editor, at, marks } = shown();
  const was = editor.state.doc;
  editor.commands.insertContentAt(at('stopped'), ' at last');
  editor.view.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, was.content).setMeta('y-sync$', { isChangeOrigin: true, isUndoRedoOperation: true }));
  expect([marks(), changesBehind(editor.state)]).toEqual([THEIRS, false]);
  editor.destroy();
});

test('a text to hold it against that comes late is brought up to what was written meanwhile', () => {
  const { editor, before, at } = shown();
  const was = editor.state.doc;
  editor.commands.insertContentAt(at('stopped'), ' at last');
  editor.commands.insertContentAt(at('home'), ' slowly');
  const now = editor.state.doc;
  expect(findEdits(followBefore(before, was, now)!, now).length).toBe(findEdits(before, was).length);
  editor.view.dispatch(editor.state.tr.insertText('x', at('walk')));
  expect(followBefore(before, was, editor.state.doc)).toBeNull();
  editor.destroy();
});

test('it is known which part of the text was edited', () => {
  const { editor, at } = shown();
  const line = (words: string) => { const $at = editor.state.doc.resolve(at(words)); return editedIn(editor.state, $at.before(), $at.after()); };
  expect(['walked', 'stopped', 'dog', 'umbrella'].map(line)).toEqual([true, false, true, false]);
  editor.destroy();
});
