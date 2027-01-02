// A suggestion that was said yes to is taken out of the text again, and what somebody wrote since is not lost over it.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';

import { JSDOM } from 'jsdom';
import * as Y from 'yjs';

const { window } = new JSDOM('<main></main>', { url: 'https://ink.example', pretendToBeVisual: true });
Object.assign(window, { matchMedia: () => ({ matches: false }) });
const globals = ['matchMedia', 'document', 'window', 'Element', 'HTMLElement', 'Node', 'navigator', 'MutationObserver', 'getComputedStyle', 'getSelection', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
beforeAll(() => {
  for (const name of globals) (globalThis as Record<string, unknown>)[name] = (window as unknown as Record<string, unknown>)[name];
  (globalThis as Record<string, unknown>).ResizeObserver = class { observe() { /* nothing has a size here */ } disconnect() { /* nor this */ } };
});
afterAll(() => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; });

type Block = { type: string; attrs?: Record<string, unknown>; content: (Block | { type: 'text'; text: string })[] };
const line = (type: string, attrs?: Record<string, unknown>): Block => ({ type, ...(attrs ? { attrs } : {}), content: [{ type: 'text', text: 'better' }] });
const HEADING = line('heading', { level: 2 });

/** Two lines, and a block that somebody suggests in the place of the second. */
async function suggested(block = HEADING) {
  const { Editor } = await import('@tiptap/core');
  const { Collaboration } = await import('@tiptap/extension-collaboration');
  const { bareNodes } = await import('#core/shared/text/nodes.ts');
  const { placeHere, Remarks, showRemarks, takeEdits } = await import('../src/client/editor/remarks.ts');
  const doc = new Y.Doc();
  const told: [string[], boolean][] = [];
  const editor = new Editor({
    element: window.document.querySelector('main')!.appendChild(window.document.createElement('div')) as unknown as HTMLElement,
    extensions: [...bareNodes([]), Collaboration.configure({ document: doc }), Remarks.configure({ document: doc, onTaken: (ids, taken) => told.push([ids, taken]) })],
  });
  await Bun.sleep(5);
  editor.commands.setContent('<p>one</p><p>two</p>');
  const place = placeHere(editor.view, doc.getXmlFragment('default'), { from: 5, to: 10 })!;
  showRemarks(editor.view, [{ id: 'better', ...place, edit: { content: [block], inline: false } }], null);
  const { made, back } = takeEdits(editor.view, ['better']);
  expect(made).toEqual(['better']);
  const lines = () => editor.state.doc.content.content.map((block) => `${block.type.name} ${block.textContent}`);
  expect(lines()).toEqual(['paragraph one', `${block.type} better`]);
  /** Right behind the last letter there is in it. */
  const write = (line: number, words: string) => { let at = 0; for (let i = 0; i <= line; i++) at += editor.state.doc.child(i).nodeSize; while (!editor.state.doc.resolve(at).parent.isTextblock) at -= 1; editor.commands.insertContentAt(at, words); };
  return { editor, told, back: back!, lines, write };
}

test('it goes back, and what was written beside it stays', async () => {
  const { editor, told, back, lines, write } = await suggested();
  write(0, ' more');
  expect(back()).toBe(true);
  expect(lines()).toEqual(['paragraph one more', 'paragraph two']);
  expect(told).toEqual([[['better'], false]]);
  // Once.
  expect(back()).toBe(false);
  editor.destroy();
});

test('words that came into a line that was there go back, and those behind them stay', async () => {
  const { editor, back, lines, write } = await suggested(line('paragraph'));
  write(1, ' and later');
  expect(back()).toBe(true);
  expect(lines()).toEqual(['paragraph one', 'paragraph two and later']);
  editor.destroy();
});

const BLOCKS = [HEADING, { type: 'blockquote', content: [line('paragraph')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [line('paragraph')] }] }];
for (const block of BLOCKS) test(`a ${block.type} that came with it and was written in since stays, with those words`, async () => {
  const { editor, told, back, lines, write } = await suggested(block);
  write(1, ' and later');
  expect(back()).toBe(false);
  expect(lines()).toEqual(['paragraph one', `${block.type} better and later`]);
  expect(told).toEqual([]);
  // In the order it was done it still goes back.
  editor.commands.undo();
  expect(lines()).toEqual(['paragraph one', `${block.type} better`]);
  expect(back()).toBe(true);
  expect(lines()).toEqual(['paragraph one', 'paragraph two']);
  editor.destroy();
});

// The notices are drawn by React, which looks only once at whether there is a page: they have a process of their own.
test('the button in a notice goes back over two titles in their order, and can be pressed again for what failed', async () => {
  const run = Bun.spawn(['bun', join(import.meta.dir, 'notices.ts')], { stdout: 'pipe', stderr: 'pipe' });
  const [said, trouble] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  expect(JSON.parse(said.trim().split('\n').at(-1) || 'null'), trouble).toEqual({ titles: ['One', 'Three', 'One', 'Four'], open: [2, 0, 2], asked: ['a', 'b', 'b'], later: 'Later title', cleared: '', restored: '1.', left: true });
}, 20_000);

for (const allowed of [true, false]) test(`a suggestion changes a card only when its transaction is applied, allowed ${allowed}`, async () => {
  const { Editor } = await import('@tiptap/core');
  const { Plugin } = await import('@tiptap/pm/state');
  const { Collaboration } = await import('@tiptap/extension-collaboration');
  const { bareNodes } = await import('#core/shared/text/nodes.ts');
  const { CardKeys } = await import('../src/client/editor/cards/keys.ts');
  const { placeHere, Remarks, showRemarks, takeEdits } = await import('../src/client/editor/remarks.ts');
  const doc = new Y.Doc();
  const editor = new Editor({
    element: window.document.createElement('div') as unknown as HTMLElement,
    extensions: [...bareNodes([]), CardKeys, Collaboration.configure({ document: doc }), Remarks.configure({ document: doc })],
  });
  await Bun.sleep(5);
  const picture = (src: string) => line('figure', { src });
  editor.commands.setContent({ type: 'doc', content: [picture('/old.jpg'), { type: 'paragraph' }] });
  editor.commands.setTextSelection(2);
  const place = placeHere(editor.view, doc.getXmlFragment('default'), { from: 0, to: editor.state.doc.firstChild!.nodeSize })!;
  showRemarks(editor.view, [{ id: 'swap', ...place, edit: { content: [picture('/new.jpg')], inline: false } }], null);
  if (!allowed) editor.registerPlugin(new Plugin({ filterTransaction: (tr) => !tr.docChanged }));
  const { made } = takeEdits(editor.view, ['swap']);
  expect(made).toEqual(allowed ? ['swap'] : []);
  expect(editor.state.doc.firstChild!.attrs.src).toBe(allowed ? '/new.jpg' : '/old.jpg');
  editor.destroy();
});

test('a delayed insertion keeps the selection made while it was pending', async () => {
  const { Editor } = await import('@tiptap/core');
  const { bareNodes } = await import('#core/shared/text/nodes.ts');
  const { insertWhenReady } = await import('../src/client/editor/pending.ts');
  const editor = new Editor({
    element: window.document.createElement('div') as unknown as HTMLElement,
    extensions: bareNodes([]), content: '<p>Start</p><p>KeepMe</p>',
  });
  editor.commands.setTextSelection(6);
  const wait = Promise.withResolvers<string>();
  const pending = insertWhenReady(editor, () => wait.promise, (tr, words) => { tr.insertText(words); });
  editor.commands.setTextSelection({ from: 8, to: 14 });
  wait.resolve('Snippet');
  await pending;
  const { doc, selection } = editor.state;
  expect(doc.textContent).toBe('StartSnippetKeepMe');
  expect(doc.textBetween(selection.from, selection.to)).toBe('KeepMe');
  editor.destroy();
});

for (const reject of [true, false]) test(`a two-part edit preserves the anchor in between, reject later step ${reject}`, async () => {
  const { Plugin } = await import('@tiptap/pm/state');
  const { Editor } = await import('@tiptap/core');
  const { Collaboration } = await import('@tiptap/extension-collaboration');
  const { bareNodes } = await import('#core/shared/text/nodes.ts');
  const { findPlace } = await import('#text/places.ts');
  const { placeHere, Remarks, showRemarks, takeEdits } = await import('../src/client/editor/remarks.ts');
  const doc = new Y.Doc();
  const editor = new Editor({
    element: window.document.createElement('div') as unknown as HTMLElement,
    extensions: [...bareNodes([]), Collaboration.configure({ document: doc }), Remarks.configure({ document: doc })],
  });
  await Bun.sleep(5);
  const middle = 'calm waters flow';
  const first = 'red ' + middle + ' blue';
  editor.commands.setContent('<p>' + first + '</p><p>' + middle + '</p>');
  const fragment = doc.getXmlFragment('default');
  const anchor = placeHere(editor.view, fragment, { from: 5, to: 5 + middle.length })!;
  const place = placeHere(editor.view, fragment, { from: 1, to: 1 + first.length })!;
  const text = 'green ' + middle + ' yellow';
  showRemarks(editor.view, [{ id: 'colour', ...place, edit: { content: [{ type: 'text', text }], inline: true } }], null);
  if (reject) editor.registerPlugin(new Plugin({ filterTransaction: (tr) => !tr.doc.textContent.includes('green') }));
  const { made } = takeEdits(editor.view, ['colour']);
  expect(made).toEqual(reject ? [] : ['colour']);
  expect(editor.state.doc.firstChild!.textContent).toBe(reject ? first : text);
  const from = reject ? 5 : 7;
  expect(findPlace(fragment, editor.state.doc, anchor)).toEqual({ from, to: from + middle.length });
  if (!reject) editor.commands.undo();
  expect(editor.state.doc.firstChild!.textContent).toBe(first);
  editor.destroy();
});
