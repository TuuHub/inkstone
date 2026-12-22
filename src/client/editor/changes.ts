// Shows what an agent changed: the text is compared with how it would stand
// without the agent's edits, block by block.

import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { t } from '../../shared/words.ts';

export interface Change {
  /** Positions in the text as it stands. Equal when something was only taken out. */
  from: number;
  to: number;
  kind: 'added' | 'changed' | 'removed';
  /** Inside a changed block: the part that differs. */
  inner?: { from: number; to: number };
  /** What was there before, for `removed`. */
  before?: string;
}

/** The pairs of blocks both texts share, in order: a longest common subsequence. */
function shared(a: ProseMirrorNode[], b: ProseMirrorNode[]): [number, number][] {
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i]![j] = a[i]!.eq(b[j]!) ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i]!.eq(b[j]!)) pairs.push([i++, j++]);
    else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return pairs;
}

export function findChanges(before: ProseMirrorNode, after: ProseMirrorNode): Change[] {
  const [old, now] = [before.children, after.children];
  const starts: number[] = [];
  after.forEach((_, pos) => { starts.push(pos); });
  const changes: Change[] = [];
  let i = 0;
  let j = 0;
  for (const [nextI, nextJ] of [...shared([...old], [...now]), [old.length, now.length]] as [number, number][]) {
    const gone = old.slice(i, nextI);
    const come = now.slice(j, nextJ);
    come.forEach((block, index) => {
      const from = starts[j + index]!;
      const to = from + block.nodeSize;
      const was = gone[index];
      if (was && was.type === block.type) {
        const start = was.content.findDiffStart(block.content);
        const end = was.content.findDiffEnd(block.content);
        const inner = start === null || !end ? undefined
          // Repeated letters make the two ends cross; the later one wins.
          : { from: from + 1 + start, to: from + 1 + Math.max(start, end.b + Math.max(0, start - Math.min(end.a, end.b))) };
        changes.push({ from, to, kind: 'changed', inner });
      } else changes.push({ from, to, kind: 'added' });
    });
    if (gone.length > come.length) {
      const at = nextJ < now.length ? starts[nextJ]! : after.content.size;
      changes.push({ from: at, to: at, kind: 'removed', before: gone.slice(come.length).map((block) => block.textContent).join(' ').trim() });
    }
    i = nextI + 1;
    j = nextJ + 1;
  }
  return changes;
}

const key = new PluginKey<{ before: ProseMirrorNode | null }>('changes');
export const changesShown = (state: EditorState) => Boolean(key.getState(state)?.before);
export const showChanges = (before: ProseMirrorNode | null) => ({ key, meta: { before } });

export const Changes = Extension.create({
  name: 'changes',

  addProseMirrorPlugins() {
    let last: { doc: ProseMirrorNode; before: ProseMirrorNode; set: DecorationSet } | null = null;
    return [
      new Plugin<{ before: ProseMirrorNode | null }>({
        key,
        state: {
          init: () => ({ before: null }),
          apply: (tr, state) => (tr.getMeta(key) as { before: ProseMirrorNode | null } | undefined) ?? state,
        },
        props: {
          decorations(state) {
            const before = key.getState(state)?.before;
            if (!before) return null;
            if (last?.doc === state.doc && last.before === before) return last.set;
            const decorations = findChanges(before, state.doc).flatMap((change) => {
              if (change.kind === 'removed') {
                return [Decoration.widget(change.from, () => {
                  const mark = document.createElement('div');
                  mark.className = 'ed-gone';
                  mark.textContent = change.before || t('Deleted block');
                  return mark;
                }, { side: -1, ignoreSelection: true })];
              }
              return [
                Decoration.node(change.from, change.to, { class: 'ed-changed' }),
                ...(change.inner && change.inner.to > change.inner.from ? [Decoration.inline(change.inner.from, change.inner.to, { class: 'ed-changed-text' })] : []),
              ];
            });
            last = { doc: state.doc, before, set: DecorationSet.create(state.doc, decorations) };
            return last.set;
          },
        },
      }),
    ];
  },
});
