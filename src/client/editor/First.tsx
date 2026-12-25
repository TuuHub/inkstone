// How a text begins, drawn without the editor: what a page has on it while it
// moves in. To build the editor takes longer than a finger waits.

import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as React from 'react';
import { flushSync } from 'react-dom';
import type * as Y from 'yjs';

import { dirOf } from '#core/shared/model.ts';
import { useDraws, useWorld } from '../library.tsx';
import { useHost } from './host.ts';
import { PieceView } from './piece.ts';
import { drawn, wayOf } from './Pieces.ts';
import { followFirst } from './tap.ts';

/** What looks the same in the editor. Everything else has a view of its own there. */
const PLAIN = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'horizontalRule', 'hardBreak', 'text']);
const isPlain = (node: ProseMirrorNode): boolean => { let plain = PLAIN.has(node.type.name); node.descendants(({ type }) => { plain &&= PLAIN.has(type.name); return plain; }); return plain; };
/** More than fits on a phone. */
const LETTERS = 1600;

/** `said`: words that somebody says something about. `onShort`: something in sight is left out that only the editor can draw, so the page has to wait for it. */
export function First({ doc, lang, space, numbered, said, onShort }: { doc: Y.Doc; lang: string; space: string; numbered: boolean; said: string[]; onShort: () => void }) {
  const { read, schema } = useWorld();
  const host = useHost();
  const draws = useDraws(space);
  const text = React.useRef<HTMLDivElement>(null);
  const [about, short] = [React.useRef(said), React.useRef(onShort)];
  React.useLayoutEffect(() => {
    const serializer = DOMSerializer.fromSchema(schema);
    let views: PieceView[] = [];
    const clear = () => { for (const view of views) view.destroy(); views = []; };
    const draw = () => {
      clear();
      const some = document.createDocumentFragment();
      let left = LETTERS;
      let whole = true;
      for (const block of read(doc).children) {
        if (left <= 0) break;
        const words = block.textContent;
        left -= words.length + 40;
        whole = !about.current.some((one) => words.includes(one.split('\n')[0]!));
        if (!whole) break;
        const element = serializer.serializeNode(block) as HTMLElement;
        const way = wayOf(block, { ...host, draws });
        if (way && !way.asks) {
          element.classList.add('ed-source');
          const view = new PieceView(lang);
          views.push(view);
          view.show(block.toJSON() as object, false, drawn({ node: block, name: way.name }, host));
          some.append(element, view.dom);
          continue;
        }
        whole = !way && isPlain(block) && !/\[[!^]/u.test(words) && !(numbered && block.type.name === 'heading');
        if (!whole) break;
        // An empty line is as high as one with a word in it, and a box to tick is there to be ticked.
        if (block.isTextblock && !block.childCount) element.append(document.createElement('br'));
        for (const box of element.querySelectorAll('input')) { const label = document.createElement('label'); box.disabled = false; box.replaceWith(label); label.append(box); }
        some.append(element);
      }
      text.current!.replaceChildren(some);
      if (!whole && text.current!.getBoundingClientRect().bottom < window.innerHeight) short.current();
    };
    draw();
    // A slow disk or the server may bring the words only now.
    doc.on('update', draw);
    return () => { doc.off('update', draw); clear(); };
  }, [doc, lang, read, schema, host, draws, numbered]);
  React.useEffect(() => followFirst(text.current!, () => flushSync(() => short.current())), []);
  return <div className="ed"><div className="ed-host"><div ref={text} className="tiptap ProseMirror prose ed-first" lang={lang} dir={dirOf(lang)} /></div></div>;
}
