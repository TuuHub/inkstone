// Presses the button in the notices that offer to take something back, with no
// app around them, and prints how that went. `taken.test.ts` runs it.

import { JSDOM } from 'jsdom';

import type { Post, Remark } from '#core/shared/model.ts';
import type { World } from '../src/client/library.tsx';
import type { Sync } from '../src/client/sync/sync.ts';

const { window } = new JSDOM('<!doctype html><main></main>', { url: 'https://ink.example', pretendToBeVisual: true });
Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
const own = ['window', 'navigator', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'Event', 'CustomEvent', 'EventTarget'];
for (const name of new Set([...Object.getOwnPropertyNames(window), ...own])) {
  if (own.includes(name) || !(name in globalThis)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[name] });
}

const { createElement } = await import('react');
const { createRoot } = await import('react-dom/client');
const { Notes } = await import('#ui/Notes.tsx');
const { take, threadsIn } = await import('../src/client/Margin.tsx');
const { keeping } = await import('../src/client/undo.ts');
const { Steps } = await import('../src/client/sync/steps.ts');

const main = window.document.querySelector('main')!;
createRoot(main).render(createElement(Notes));
async function notice(text: string): Promise<{ press: () => Promise<void> }> {
  for (let tries = 0; tries < 400; tries += 1) {
    const one = [...main.querySelectorAll('.note:not([data-leaving])')].find((note) => note.textContent.includes(text));
    if (one) return { press: async () => { one.querySelector('button')!.click(); await Bun.sleep(5); } };
    await Bun.sleep(5);
  }
  throw new Error(`never said: ${text}. Said: ${main.textContent}`);
}

// Two agents suggest a title each, and both are taken at once.
const post = { id: 'post', title: 'One' } as Post;
const remarks = ['Two', 'Three'].map((words, at) => ({ id: words, post: 'post', body: 'post', parent: null, closed: null, createdAt: `2026-01-0${at + 1}`, wish: { field: 'title', words } }) as unknown as Remark);
const read = (model: string, id: string) => (model === 'post' ? post : remarks.find((remark) => remark.id === id)) as unknown as Record<string, unknown>;
const steps = new Steps({ read, write: (model, id, set) => { Object.assign(read(model, id), set); } });
const update = (model: string, id: string, set: Record<string, unknown>, quiet = false) => { if (!quiet) steps.note(model, id, read(model, id), set); Object.assign(read(model, id), set); };
const sync = { status: 'online', steps, update, posts: [post], remarks } as unknown as Sync;
const titles = [post.title];
const open = [threadsIn(remarks, 'post').length];
const look = () => { titles.push(post.title); open.push(threadsIn(remarks, 'post').length); };
take({ sync } as World, null, threadsIn(remarks, 'post'));
look();
await (await notice('Accepted')).press();
look();

// The author has since put in a title of their own.
take({ sync } as World, null, threadsIn(remarks, 'post'));
post.title = 'Later title';
await (await notice('Accepted')).press();
const later = post.title;

// The sole number in this heading leaves an empty content array until the schema reads it.
const { follow } = await import('../src/client/templates.ts');
const { NEW_POST, NEW_SETTINGS } = await import('#core/shared/model.ts');
const { bareNodes } = await import('#core/shared/text/nodes.ts');
const { getSchema } = await import('@tiptap/core');
const { write } = await import('../src/client/outside/text.ts');
const { yXmlFragmentToProseMirrorRootNode } = await import('@tiptap/y-tiptap');
const { Doc } = await import('yjs');
const schema = getSchema(bareNodes([]));
const doc = new Doc();
const readDoc = () => yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment('default'), schema);
write(doc, schema.node('doc', null, schema.node('heading', { level: 2 }, schema.text('1.'))));
const numbered = { ...NEW_POST, id: 'numbered', lang: 'en' } as Post;
const world = {
  schema, read: readDoc, library: {}, sync: {
    posts: [numbered], settings: NEW_SETTINGS, steps, copies: () => new Set(['numbered']),
    update: (_model: string, _id: string, set: object) => Object.assign(numbered, set),
    glance: async (_body: string, look: (d: InstanceType<typeof Doc>) => unknown) => look(doc),
    open: () => ({ doc, ready: Promise.resolve(), release: () => undefined }),
  },
} as unknown as World;
await follow(world, numbered, { ...numbered, id: 'saved', title: 'Paper', numbering: 'sections' });
const cleared = readDoc().textContent;
await (await notice('Now follows')).press();
await Bun.sleep(0);
const restored = readDoc().textContent;
doc.destroy();

// What was kept in two posts is taken back, and the server fails at the second. The next time it knows nothing of it.
const asked: string[] = [];
const answers: Record<string, number[]> = { a: [200], b: [500, 404] };
globalThis.fetch = ((address: string) => { const [, id] = /posts\/(\w+)\/unkeep/u.exec(address)!; asked.push(id!); return Promise.resolve(new Response('{}', { status: answers[id!]!.shift() })); }) as unknown as typeof fetch;
update('post', 'post', { title: 'Four' });
await Bun.sleep(0);
keeping(sync, [{ post: 'a', kept: '1' }, { post: 'b', kept: '2' }]);
const pressed = (await notice('Kept')).press();
steps.undo();
await pressed;
await notice('Failed, try again');
// With the keys as well as with the button.
steps.undo();
await notice('Too late to undo');
// What was undone while the server was asked can be done again.
steps.redo();
titles.push(post.title);
console.log(JSON.stringify({ titles, open, asked, later, cleared, restored, left: steps.last('undo') !== undefined }));
process.exit(0);
