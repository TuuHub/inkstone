// What is typed in the Markdown goes into the shared text, and what others
// write there comes in around it.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';

import { mergeText } from '#merge/index.ts';
import type { Texts } from '#text/texts.ts';
import { readShared, textIn, writeShared } from '#text/yjs.ts';
import { markdownOf, replaceWords } from './source-lines.ts';
import { both, closed, saidAside, steps } from './source.ts';

/** Where the Markdown is typed. */
type Typed = Pick<EditorView, 'state' | 'dispatch'>;

/** `there`: how the shared text reads now. */
export function linkSource(doc: Y.Doc, texts: Texts, there: () => string) {
  const fragment = textIn(doc);
  /** How the shared text reads, and what stood here when it was made to. */
  let base = there();
  let said = base;
  let isWriting = false;

  /** What others wrote, put in around what is typed here. */
  const hear = (view: Typed) => {
    const theirs = there();
    if (theirs === base) return;
    const mine = markdownOf(view.state.doc);
    const isSaid = mine === said;
    const now = isSaid ? mergeText(base, mine, theirs, { lines: true }) ?? theirs : both(base, mine, theirs);
    base = theirs;
    if (isSaid) said = now;
    const { tr } = view.state;
    for (const { from, to, put } of steps(mine, now)) replaceWords(tr, from, to, put);
    if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false));
  };
  /** `done`: nobody types here any more. */
  const settle = (view: Typed, done = false) => {
    hear(view);
    const mine = markdownOf(view.state.doc);
    if (mine === said) return;
    const now = readShared(fragment, texts.schema);
    const made = texts.fromMarkdown(saidAside(closed(base, mine, done)), now);
    isWriting = true;
    try {
      // By the name of the editor, so that it can be taken back there.
      doc.transact(() => { writeShared(fragment, withEnds(made, now)); }, ySyncPluginKey);
    } finally { isWriting = false; }
    base = there();
    said = mine;
  };

  return {
    /** What to begin with. */
    start: base,
    /** Whether what is typed has yet to go into the shared text. */
    says: (view: Typed) => markdownOf(view.state.doc) !== said,
    /** While it goes in: what is heard then is its own. */
    get writing() { return isWriting; },
    hear,
    settle,
  };
}

/** Empty lines at the ends are not in the Markdown, and stay as they were: somebody else may be about to write on one. */
function withEnds(made: ProseMirrorNode, was: ProseMirrorNode): ProseMirrorNode {
  const isSaid = (node: ProseMirrorNode) => node.type.name !== 'paragraph' || node.content.size > 0;
  const [now, before] = [made.children, was.children];
  if (!now.some(isSaid) || !before.some(isSaid)) return made;
  return made.type.create(null, [...before.slice(0, before.findIndex(isSaid)), ...now.slice(now.findIndex(isSaid), now.findLastIndex(isSaid) + 1), ...before.slice(before.findLastIndex(isSaid) + 1)]);
}
