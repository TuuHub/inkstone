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

/** Two lines, and a heading that somebody suggests in the place of the second. */
async function suggested() {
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
  showRemarks(editor.view, [{ id: 'better', ...place, edit: { content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'better' }] }], inline: false } }], null);
  const { made, back } = takeEdits(editor.view, ['better']);
  expect(made).toEqual(['better']);
  const lines = () => editor.state.doc.content.content.map((block) => `${block.type.name} ${block.textContent}`);
  expect(lines()).toEqual(['paragraph one', 'heading better']);
  const write = (line: number, words: string) => { let at = 0; for (let i = 0; i <= line; i++) at += editor.state.doc.child(i).nodeSize; editor.commands.insertContentAt(at - 1, words); };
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

test('a block that came with it and was written in since stays, with those words', async () => {
  const { editor, told, back, lines, write } = await suggested();
  write(1, ' and later');
  expect(back()).toBe(false);
  expect(lines()).toEqual(['paragraph one', 'heading better and later']);
  expect(told).toEqual([]);
  // In the order it was done it still goes back.
  editor.commands.undo();
  expect(lines()).toEqual(['paragraph one', 'heading better']);
  expect(back()).toBe(true);
  expect(lines()).toEqual(['paragraph one', 'paragraph two']);
  editor.destroy();
});

// The notices are drawn by React, which looks only once at whether there is a page: they have a process of their own.
test('the button in a notice goes back over two titles in their order, and can be pressed again for what failed', async () => {
  const run = Bun.spawn(['bun', join(import.meta.dir, 'notices.ts')], { stdout: 'pipe', stderr: 'pipe' });
  const [said, trouble] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  expect(JSON.parse(said.trim().split('\n').at(-1) || 'null'), trouble).toEqual({ titles: ['One', 'Three', 'One'], open: [2, 0, 2], asked: ['a', 'b', 'b'], left: false });
}, 20_000);
