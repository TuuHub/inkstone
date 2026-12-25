// Opens a page of the manual to be written in, with no app around it, and prints
// how that went. `desk.test.ts` runs it in a process of its own: React and the
// editor look only once, when they are loaded, at whether there is a page.

import { JSDOM } from 'jsdom';

const { window } = new JSDOM('<main></main>', { url: 'https://ink.example/docs/write', pretendToBeVisual: true });
// Nothing has a size here.
const sizes = class { observe() { /* none */ } unobserve() { /* none */ } disconnect() { /* none */ } };
Object.assign(window, { ResizeObserver: sizes, IntersectionObserver: sizes, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
// Everything a browser has and Bun does not, and what both have but the page needs of its own.
const own = ['window', 'navigator', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'Event', 'CustomEvent', 'EventTarget'];
for (const name of new Set([...Object.getOwnPropertyNames(window), ...own])) {
  if (own.includes(name) || !(name in globalThis)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[name] });
}

const { createElement, useState } = await import('react');
const { createRoot } = await import('react-dom/client');
const { Desk } = await import('../src/client/Desk.tsx');
const main = window.document.querySelector('main')!;
const original = { title: 'Rain', html: '<h1>Rain</h1><p>It falls.</p>', parts: [] };

/** As the page has it: it takes the place of what was read once it is drawn. */
function Page({ begun }: { begun: boolean }) {
  const [drawn, setDrawn] = useState(false);
  return createElement(Desk, { id: 'write', original, begun, drawn, onDrawn: () => setDrawn(true), scroller: null });
}

/** The text once it is there with its menus, or what went wrong while it was drawn. */
async function open(begun: boolean) {
  let wrong: string | null = null;
  const root = createRoot(main, { onUncaughtError: (error) => { wrong = String(error); } });
  root.render(createElement(Page, { begun }));
  // Who asked to write has the caret in the text as the last of it, and from then on what is written is kept.
  const there = () => (begun ? window.document.activeElement?.matches('.ProseMirror') : main.querySelector('[data-drawn] .ed-rest'));
  for (let tries = 0; tries < 1000 && !wrong && !there(); tries += 1) await Bun.sleep(10);
  // The menus come one step after the text.
  await Bun.sleep(50);
  const text = main.querySelector('.ProseMirror');
  return { said: wrong ?? text?.textContent ?? 'nothing came', text, close: async () => { root.unmount(); await Bun.sleep(5); } };
}

const first = await open(true);
(first.text as unknown as { editor: import('@tiptap/core').Editor } | null)?.editor.commands.insertContentAt(1, 'Look: ');
await first.close();
const again = await open(false);
await again.close();
console.log(JSON.stringify([first.said, again.said]));
process.exit(0);
