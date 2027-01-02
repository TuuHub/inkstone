// A reply belongs to the paragraph that was just put in, even if another says the same thing.
import type { Editor, EditorEvents } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';

export function followPaste(tr: Transaction, pos: number): number | null {
  const next = tr.mapping.mapResult(pos);
  return !next.deleted && tr.doc.nodeAt(next.pos)?.eq(tr.before.nodeAt(pos)!) ? next.pos : null;
}

/** Forget even a change that was undone while waiting. No text search can distinguish duplicate links. */
export async function pendingPaste<T>(editor: Editor, start: number, answer: Promise<T | null>, apply: (at: number, result: T) => void): Promise<void> {
  let pos: number | null = start;
  const follow = ({ transaction, appendedTransactions }: EditorEvents['transaction']) => {
    for (const tr of [transaction, ...appendedTransactions]) if (pos !== null && tr.docChanged) pos = followPaste(tr, pos);
  };
  editor.on('transaction', follow);
  try {
    const result = await answer;
    if (result && pos !== null && !editor.isDestroyed && editor.isEditable) apply(pos, result);
  } finally {
    editor.off('transaction', follow);
  }
}
