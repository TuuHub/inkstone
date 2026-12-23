// The caret goes back to where somebody last wrote, whatever happened to the text in between.

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import * as Y from 'yjs';

const { window } = new JSDOM('<input><main></main>', { url: 'https://ink.example', pretendToBeVisual: true });
/** Whether it is a finger that writes. */
let coarse = false;
Object.assign(window, { matchMedia: () => ({ matches: coarse }) });
const globals = ['matchMedia', 'document', 'window', 'Element', 'HTMLElement', 'Node', 'localStorage', 'navigator', 'MutationObserver', 'getComputedStyle', 'getSelection', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
beforeAll(() => {
  for (const name of globals) (globalThis as Record<string, unknown>)[name] = (window as unknown as Record<string, unknown>)[name];
  (globalThis as Record<string, unknown>).ResizeObserver = class { observe() { /* nothing has a size here */ } disconnect() { /* nor this */ } };
});
afterAll(() => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; });
beforeEach(() => { window.localStorage.clear(); (window.document.activeElement as HTMLElement | null)?.blur(); });

async function open(doc: Y.Doc) {
  const { Editor } = await import('@tiptap/core');
  const { Collaboration } = await import('@tiptap/extension-collaboration');
  const { bareNodes } = await import('#core/shared/text/nodes.ts');
  const { followPlace, returnTo } = await import('../src/client/editor/place.ts');
  const main = window.document.querySelector('main')!;
  const editor = new Editor({ element: main.appendChild(window.document.createElement('div')), extensions: [...bareNodes([]), Collaboration.configure({ document: doc })] });
  // Tiptap makes the view known a moment later.
  await Bun.sleep(5);
  const leave = followPlace(editor, 'p1:en');
  return {
    editor,
    back: () => returnTo(editor, 'p1:en', main)?.(),
    around: () => { const { $head } = editor.state.selection; const line = $head.parent.textContent; return `${line.slice(0, $head.parentOffset)}|${line.slice($head.parentOffset)}`; },
    close: async () => { await Bun.sleep(0); leave(); editor.destroy(); },
  };
}
const kept = () => window.localStorage.getItem('places');

/** Three lines, the second of them written in last. */
async function written() {
  const doc = new Y.Doc();
  const page = await open(doc);
  page.editor.commands.setContent('<p>one</p><p>two</p><p>three</p>');
  page.editor.commands.insertContentAt(8, 'XY');
  expect(page.around()).toBe('twXY|o');
  await page.close();
  return doc;
}

test('a text that was only looked at has no place, and one that was written in has', async () => {
  const doc = await written();
  window.localStorage.clear();
  const page = await open(doc);
  page.editor.commands.setTextSelection(3);
  page.back();
  await page.close();
  expect(kept()).toBeNull();
});

test('the caret is back where the last letter went, not where somebody clicked since', async () => {
  const doc = await written();
  const page = await open(doc);
  page.back();
  expect(page.around()).toBe('twXY|o');
  page.editor.commands.setTextSelection(2);
  await page.close();
  const again = await open(doc);
  again.back();
  expect(again.around()).toBe('twXY|o');
  await again.close();
});

test('with a finger it is back there too, but nobody writes yet', async () => {
  const doc = await written();
  for (const finger of [false, true]) {
    coarse = finger;
    const page = await open(doc);
    page.back();
    expect(page.around()).toBe('twXY|o');
    expect(page.editor.view.hasFocus()).toBe(!finger);
    await page.close();
  }
  coarse = false;
});

test('it moves along with what others write before it, and their writing is no place of ours', async () => {
  const doc = await written();
  const theirs = new Y.Doc();
  Y.applyUpdate(theirs, Y.encodeStateAsUpdate(doc));
  const other = await open(theirs);
  const mine = kept();
  other.editor.commands.insertContentAt(0, '<p>before all of it</p>');
  await other.close();
  window.localStorage.setItem('places', mine!);
  const page = await open(doc);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(theirs));
  await Bun.sleep(5);
  expect(page.editor.state.doc.childCount).toBe(4);
  page.back();
  expect(page.around()).toBe('twXY|o');
  await page.close();
  expect(kept()).toBe(mine);
});

test('where the line is gone, the caret stands close by', async () => {
  const doc = await written();
  const page = await open(doc);
  const mine = kept();
  page.editor.commands.deleteRange({ from: 5, to: 12 });
  await page.close();
  window.localStorage.setItem('places', mine!);
  const again = await open(doc);
  again.back();
  expect(['one|', '|three', 'thre|e', 'three|']).toContain(again.around());
  await again.close();
});

test('whoever is in a field already stays there', async () => {
  const doc = await written();
  const page = await open(doc);
  window.document.querySelector('input')!.focus();
  page.back();
  expect(window.document.activeElement?.tagName).toBe('INPUT');
  await page.close();
});

test('it remembers the last few hundred texts, and what is broken counts as nothing', async () => {
  const { keepLast, lastIn } = await import('../src/client/places.ts');
  for (let at = 0; at < 320; at += 1) keepLast(`p${at}:en`, { place: 'AA==', pos: at });
  expect(lastIn('p0:en')).toBeNull();
  expect(lastIn('p319:en')).toEqual({ place: 'AA==', pos: 319 });
  for (const broken of ['{', '{}', '[1,["p1:en"]]']) {
    window.localStorage.setItem('places', broken);
    expect(lastIn('p1:en')).toBeNull();
  }
});
