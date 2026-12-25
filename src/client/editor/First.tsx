// How a text begins, drawn without the editor: what a page has on it while it
// moves in. To build the editor takes longer than a finger waits.

import { DOMSerializer, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as React from 'react';
import type * as Y from 'yjs';

import { dirOf } from '#core/shared/model.ts';
import { useWorld } from '../library.tsx';

/** What looks the same in the editor. Everything else has a view of its own there, as have the lines in `[!…]`, and the text ends before it. */
const PLAIN = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'horizontalRule', 'hardBreak', 'text']);
const isPlain = (node: ProseMirrorNode): boolean => { let plain = PLAIN.has(node.type.name); node.descendants(({ type }) => { plain &&= PLAIN.has(type.name); return plain; }); return plain; };
/** More than fits on a phone. */
const LETTERS = 1600;

export function First({ doc, lang, numbered }: { doc: Y.Doc; lang: string; numbered: boolean }) {
  const { read, schema } = useWorld();
  const text = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const draw = DOMSerializer.fromSchema(schema);
    const some = document.createDocumentFragment();
    let left = LETTERS;
    for (const block of read(doc).children) {
      if (left <= 0 || !isPlain(block) || block.textContent.includes('[!') || (numbered && block.type.name === 'heading')) break;
      const drawn = draw.serializeNode(block);
      // An empty line is as high as one with a word in it.
      if (drawn instanceof Element && block.isTextblock && !block.childCount) drawn.append(document.createElement('br'));
      some.append(drawn);
      left -= block.textContent.length + 40;
    }
    text.current!.replaceChildren(some);
  }, [doc, read, schema, numbered]);
  return <div className="ed"><div className="ed-host"><div ref={text} className="tiptap ProseMirror prose" lang={lang} dir={dirOf(lang)} /></div></div>;
}
