// A template may still be on disk when someone starts writing. Exercise both
// the open editor and the shared document behind a closed page.
import { JSDOM } from 'jsdom';
import * as Y from 'yjs';
import type { World } from '../../src/client/library.tsx';
import { NEW_POST, NEW_SETTINGS, type Post } from '#core/shared/model.ts';

const { window } = new JSDOM('<main></main>', { url: 'https://ink.example', pretendToBeVisual: true });
Object.assign(window, { matchMedia: () => ({ matches: false }) });
for (const name of ['history', 'localStorage', 'location', 'sessionStorage', 'matchMedia', 'document', 'window', 'Element', 'HTMLElement', 'Node', 'navigator', 'MutationObserver', 'getComputedStyle', 'getSelection', 'innerHeight', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: (window as unknown as Record<string, unknown>)[name] });
}
// The router must use the browser history provided above.
process.env.NODE_ENV = 'test';
const { Editor } = await import('@tiptap/core');
const { bareNodes } = await import('#core/shared/text/nodes.ts');
const { beginAs } = await import('../../src/client/templates.ts');
const { holdHere } = await import('../../src/client/editor/here.ts');
const { write } = await import('../../src/client/outside/text.ts');
const { yXmlFragmentToProseMirrorRootNode } = await import('@tiptap/y-tiptap');
const wrong = new Set<string>();
for (const open of [true, false]) for (const changed of [true, false]) {
  const editor = new Editor({ element: document.createElement('div'), extensions: bareNodes([]), content: '<p></p>' });
  const { schema } = editor;
  const leave = open ? holdHere({ body: 'post', editor, lang: 'en', items: () => [] }) : null;
  const post = { ...NEW_POST, id: 'post', lang: 'en', langs: [] } as unknown as Post;
  const template = { ...post, id: 'saved', keptAs: 'template' } as Post;
  const doc = new Y.Doc();
  const read = () => yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment('default'), schema);
  const current = () => open ? editor.state.doc : read();
  const words = (text: string) => schema.node('doc', null, schema.node('paragraph', null, schema.text(text)));
  const world = {
    library: {}, schema, read,
    sync: {
      posts: [post, template], spaces: [], settings: NEW_SETTINGS, update: () => undefined, copies: () => new Set(['saved']),
      glance: async (body: string, look: (doc: Y.Doc) => unknown) => {
        if (body === 'post') return look(doc);
        if (changed) {
          if (open) editor.commands.insertContent('Draft');
          else write(doc, words('Draft'));
        }
        return words('Template').toJSON();
      },
      open: () => ({ ready: Promise.resolve(), doc, release: () => undefined }),
    },
  } as unknown as World;
  await beginAs(world, post, template);
  if (current().textContent !== (changed ? 'Draft' : 'Template')) wrong.add(open ? 'open-draft-lost' : 'shared-draft-lost');
  leave?.();
  editor.destroy();
  doc.destroy();
}
console.log(`4 template schedules, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
