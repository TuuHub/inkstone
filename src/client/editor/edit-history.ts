// The undo button in a notice belongs to one edit, wherever the caret is now.
import type { EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

export interface UndoItem { meta: Map<unknown, unknown>; insertions: Parameters<typeof Y.isDeleted>[0] }
interface UndoHistory {
  undoStack: UndoItem[];
  redoStack: UndoItem[];
  stopCapturing: () => void;
  undo: () => void;
  on: (event: 'stack-item-popped', listen: (event: { stackItem: UndoItem; type: 'undo' | 'redo' }) => void) => void;
  off: UndoHistory['on'];
}
export const historyOf = (state: EditorState) => (yUndoPluginKey.getState(state) as { undoManager: UndoHistory } | undefined)?.undoManager;

export function beginEdit(view: EditorView) {
  const history = historyOf(view.state);
  history?.stopCapturing();
  const before = history?.undoStack.at(-1);
  return (note?: (step: UndoItem) => void): (() => boolean) | null => {
    history?.stopCapturing();
    const step = history?.undoStack.at(-1);
    if (!step || step === before) return null;
    note?.(step);
    return () => takeOut(view, step);
  };
}

/** Whether something was written since into a block that came with this step, which would go with it. */
function isWrittenIn(step: UndoItem, within: Y.XmlFragment): boolean {
  const came = (id: Y.ID) => Y.isDeleted(step.insertions, id);
  // Letters typed right behind others become one piece with them, which begins as the step's own.
  return within.toArray().some((block) => {
    if (block instanceof Y.XmlElement && isWrittenIn(step, block)) return true;
    if (!block._item || !came(block._item.id)) return false;
    for (let item = block._start; item; item = item.right) if (!item.deleted && item.countable && !(came(item.id) && came(item.lastId))) return true;
    return false;
  });
}

/** Undoes this one step, and leaves those after it. Not where that would take along what was written since. */
function takeOut(view: EditorView, step: UndoItem): boolean {
  const history = view.isDestroyed ? undefined : historyOf(view.state);
  const text = view.isDestroyed ? undefined : (ySyncPluginKey.getState(view.state) as { type: Y.XmlFragment } | undefined)?.type;
  if (!history?.undoStack.includes(step) || !text || isWrittenIn(step, text)) return false;
  const others = history.undoStack.filter((other) => other !== step);
  const undone = history.redoStack.length;
  history.stopCapturing();
  // Alone: where nothing is left of it to undo, the next one would go instead.
  history.undoStack = [step];
  try { history.undo(); } finally { history.undoStack = others; }
  return history.redoStack.length > undone;
}
