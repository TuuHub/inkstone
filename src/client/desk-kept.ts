// What is written on a page of the manual, taken up from what was kept and kept
// again as it is written.

import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import { updateYFragment } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import { copyOf, keepCopy, turnOf, type Copy } from './copies.ts';

const KEEP_AFTER_MS = 300;

/** The page as its reader left it, or else as it was written. */
export function takenUp(schema: Schema, id: string, plain: Copy): { doc: Y.Doc; title: string } {
  const kept = copyOf(id);
  const doc = new Y.Doc();
  const fill = (text: object) => {
    const node = ProseMirrorNode.fromJSON(schema, text);
    node.check();
    doc.transact(() => updateYFragment(doc, doc.getXmlFragment('default'), node, { mapping: new Map(), isOMark: new Map() } as never));
  };
  // One from an earlier version may hold what there is no more.
  try { fill((kept ?? plain).text); } catch { fill(plain.text); }
  return { doc, title: kept?.title ?? plain.title };
}

/** `cannot`: said once, when the browser does not take it. */
export function keeper(id: string, plain: Copy, cannot: () => void) {
  let timer = 0;
  let run = () => undefined as void;
  return {
    /** Something was written. */
    soon(): void {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => run(), KEEP_AFTER_MS);
    },
    /** From now on the page is read by this. `last` keeps what is still owed. */
    read(now: () => Copy): { last: () => void } {
      const same = JSON.stringify(plain);
      const turn = turnOf(id);
      let told = false;
      run = () => {
        window.clearTimeout(timer);
        timer = 0;
        // Another was put in the place of what is being written here.
        if (turnOf(id) !== turn) return;
        const copy = now();
        // As it was again, it is the original.
        const kept = keepCopy(id, JSON.stringify(copy) === same ? null : copy);
        if (!kept && !told) { told = true; cannot(); }
      };
      return { last: () => { if (timer) run(); } };
    },
  };
}
