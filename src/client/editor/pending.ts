// Deferred edits follow their own target. The cursor can move elsewhere while we wait.
import type { Editor, EditorEvents } from '@tiptap/core';
import { TextSelection, type Selection, type Transaction } from '@tiptap/pm/state';

export function followPaste(tr: Transaction, pos: number): number | null {
  const next = tr.mapping.mapResult(pos);
  const original = tr.before.nodeAt(pos);
  if (!original) return null;
  if (!next.deleted) return tr.doc.nodeAt(next.pos)?.eq(original) ? next.pos : null;
  // Yjs may replace an enclosing quote while retaining its exact source paragraph.
  // An equal copy is not evidence of identity.
  let found: number | null = null;
  tr.doc.descendants((node, at) => {
    if (node === original) found = at;
    return found === null && !node.isTextblock;
  });
  return found;
}

/** A target lost in any intervening transaction stays lost, even after undo. */
async function pending<Place, Value>(
  editor: Editor, start: Place, follow: (tr: Transaction, place: Place) => Place | null,
  read: () => Promise<Value>, apply: (place: Place, value: Value) => void,
): Promise<void> {
  let place: Place | null = start;
  const track = ({ transaction, appendedTransactions }: EditorEvents['transaction']) => {
    for (const tr of [transaction, ...appendedTransactions]) if (place !== null && tr.docChanged) place = follow(tr, place);
  };
  editor.on('transaction', track);
  let value: Value;
  try { value = await read(); }
  finally { editor.off('transaction', track); }
  if (place !== null && !editor.isDestroyed && editor.isEditable) apply(place, value);
}

export function pendingPaste<T>(editor: Editor, start: number, answer: Promise<T | null>, apply: (at: number, result: T) => void): Promise<void> {
  return pending(editor, start, followPaste, () => answer, (at, result) => { if (result) apply(at, result); });
}

/** Map only the range the user chose. A later selection is never a fallback. */
export function followSelection(tr: Transaction, chosen: Selection): Selection | null {
  const start = tr.mapping.mapResult(chosen.from, 1);
  const end = tr.mapping.mapResult(chosen.to, chosen.empty ? 1 : -1);
  if (start.deleted || end.deleted) {
    const { $anchor, $head } = chosen;
    if (!(chosen instanceof TextSelection) || !$anchor.depth || !$anchor.sameParent($head)) return null;
    const parent = followPaste(tr, $anchor.before());
    if (parent === null || tr.doc.nodeAt(parent) !== $anchor.parent) return null;
    return TextSelection.create(tr.doc, parent + 1 + $anchor.parentOffset, parent + 1 + $head.parentOffset);
  }
  if (end.pos < start.pos) return null;
  const next = chosen.map(tr.doc, tr.mapping);
  if (next.from !== start.pos || next.to !== end.pos || !chosen.content().eq(next.content())) return null;
  return next;
}

/** Apply a deferred insertion at its original range without taking the caret back. */
export function insertWhenReady<T>(editor: Editor, read: () => Promise<T>, put: (tr: Transaction, value: T) => void): Promise<void> {
  return pending(editor, editor.state.selection, followSelection, read, (chosen, value) => {
    const { tr, selection } = editor.state;
    put(tr.setSelection(chosen), value);
    if (!tr.docChanged) return;
    if (!selection.eq(chosen)) tr.setSelection(selection.map(tr.doc, tr.mapping));
    else if (editor.view.hasFocus()) tr.scrollIntoView();
    editor.view.dispatch(tr);
  });
}
