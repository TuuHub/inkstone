// Shows what an agent changed: the text is compared with how it would stand
// without the agent's edits, block by block.

import { Extension } from '@tiptap/core';
import { DOMSerializer, type Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { hunks, steps } from '#core/shared/text/hunks.ts';
import { t } from '#core/shared/words.ts';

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

// --- Everything that differs ------------------------------------------------------------

/** One place where a text differs from what it is held against. */
export interface Edit {
  /** In the text as it stands. Equal when something was only taken out. */
  from: number;
  to: number;
  /** What stood there. */
  gone: Fragment;
  /** Part of one line, rather than whole blocks. */
  inline: boolean;
  /** The same words, looking different. */
  restyled: boolean;
}

export function findEdits(before: ProseMirrorNode, after: ProseMirrorNode): Edit[] {
  // Told backwards, so that the places are those of the later text.
  return hunks(after, before).flatMap((hunk) => steps(after, hunk).reverse()).map(({ from, to, content, inline }) => ({
    from, to, gone: content, inline,
    restyled: inline && to > from && after.textBetween(from, to, '', '\ufffc') === content.textBetween(0, content.size, '', '\ufffc'),
  }));
}

const letters = (text: string) => text.replace(/\s+/gu, '').length;

/** How many letters came and went. */
export const countEdits = (after: ProseMirrorNode, edits: Edit[]): { added: number; removed: number } => edits.reduce((sum, { from, to, gone, restyled }) => (restyled ? sum : {
  added: sum.added + letters(after.textBetween(from, to)),
  removed: sum.removed + letters(gone.textBetween(0, gone.size)),
}), { added: 0, removed: 0 });

/** What is no longer there, as it looked. Only words and pictures: nothing in it may load or run. */
function goneFrom(gone: Fragment, inline: boolean, name: string, edit: string): HTMLElement {
  const mark = document.createElement(inline ? 'del' : 'div');
  mark.className = name;
  mark.dataset.edit = edit;
  gone.forEach((node) => {
    if (inline || (node.textContent && !node.isAtom)) {
      if (inline || node.isTextblock) mark.append(DOMSerializer.fromSchema(node.type.schema).serializeNode(node));
      else node.descendants((inner) => {
        if (!inner.isTextblock) return true;
        mark.append(DOMSerializer.fromSchema(node.type.schema).serializeNode(inner));
        return false;
      });
      return;
    }
    const src = typeof node.attrs.src === 'string' && node.type.name === 'image' ? node.attrs.src : '';
    const block = document.createElement(src ? 'img' : 'p');
    if (block instanceof HTMLImageElement) Object.assign(block, { src, alt: '' });
    else block.textContent = node.type.name === 'paragraph' ? '\u00a0' : t('Deleted block');
    mark.append(block);
  });
  return mark;
}

function editsDrawn(before: ProseMirrorNode, doc: ProseMirrorNode, at: number): DecorationSet {
  return DecorationSet.create(doc, findEdits(before, doc).flatMap(({ from, to, gone, inline, restyled }, index) => {
    const edit = String(index);
    const here = index === at ? ' ed-here' : '';
    const drawn: Decoration[] = [];
    if (gone.size && !restyled) {
      drawn.push(Decoration.widget(from, () => goneFrom(gone, inline, `${inline ? 'ed-cut' : 'ed-cut-block'}${here}`, edit), { side: -1, ignoreSelection: true, key: `${edit}${here}` }));
    }
    if (to === from) return drawn;
    if (inline) return [...drawn, Decoration.inline(from, to, { nodeName: 'ins', class: `${restyled ? 'ed-restyled' : 'ed-put'}${here}`, 'data-edit': edit })];
    doc.nodesBetween(from, to, (node, pos) => {
      if (pos < from || pos + node.nodeSize > to) return true;
      drawn.push(Decoration.node(pos, pos + node.nodeSize, { class: `ed-put-block${here}`, 'data-edit': edit }));
      return false;
    });
    return drawn;
  }));
}

/** `at` shows every edit, what was taken out too, with that one picked. */
interface Shown { before: ProseMirrorNode | null; at?: number }
const key = new PluginKey<Shown>('changes');
export const changesShown = (state: EditorState) => Boolean(key.getState(state)?.before);
export const showChanges = (before: ProseMirrorNode | null, at?: number) => ({ key, meta: { before, at } satisfies Shown });

export const Changes = Extension.create({
  name: 'changes',

  addProseMirrorPlugins() {
    let last: { doc: ProseMirrorNode; before: ProseMirrorNode; at?: number; set: DecorationSet } | null = null;
    return [
      new Plugin<Shown>({
        key,
        state: {
          init: () => ({ before: null }),
          apply: (tr, state) => (tr.getMeta(key) as Shown | undefined) ?? state,
        },
        props: {
          decorations(state) {
            const { before, at } = key.getState(state) ?? {};
            if (!before) return null;
            if (last?.doc === state.doc && last.before === before && last.at === at) return last.set;
            if (at !== undefined) {
              last = { doc: state.doc, before, at, set: editsDrawn(before, state.doc, at) };
              return last.set;
            }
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
            last = { doc: state.doc, before, at, set: DecorationSet.create(state.doc, decorations) };
            return last.set;
          },
        },
      }),
    ];
  },
});
