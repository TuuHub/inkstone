// Which side the lines stand on. A cell of a table has a side of its own, and
// what an item of a list begins with stays beside its mark.

import { Extension, type Editor } from '@tiptap/core';
import type { ResolvedPos } from '@tiptap/pm/model';
import { Plugin, type EditorState } from '@tiptap/pm/state';

import { ALIGNED, isAlign, type Align as Side } from '#core/shared/text/align.ts';
import { t } from '#core/shared/words.ts';
import type { IconName } from '#ui/icons.tsx';

export const SIDES: { id: string; label: string; icon: IconName; align: Side | null; words: string[] }[] = [
  { id: 'left', label: t('Align left'), icon: 'start', align: null, words: ['left', 'align', 'kaozuo', 'juzuo', 'kz', 'jz', 'zuoduiqi', 'duiqi', '居左', '左对齐', '对齐'] },
  { id: 'center', label: t('Align centre'), icon: 'center', align: 'center', words: ['center', 'centre', 'middle', 'align', 'juzhong', 'jz', 'duiqi', '居中', '对齐'] },
  { id: 'right', label: t('Align right'), icon: 'end', align: 'right', words: ['right', 'align', 'kaoyou', 'juyou', 'ky', 'jy', 'youduiqi', 'duiqi', '居右', '右对齐', '对齐'] },
];

type Holder = 'cell' | 'item' | null;
function holderOf($at: ResolvedPos): Holder {
  for (let depth = $at.depth; depth > 0; depth -= 1) {
    const { name } = $at.node(depth).type;
    if (name === 'tableCell' || name === 'tableHeader') return 'cell';
    if (name === 'listItem' || name === 'taskItem') return 'item';
  }
  return null;
}

/** Where the line with the caret stands: null is the usual side, and undefined that it has none. */
export function alignAt({ selection: { $from } }: EditorState): Side | null | undefined {
  const holder = holderOf($from);
  if (holder === 'item' || !ALIGNED.has($from.parent.type.name)) return undefined;
  if (holder === null) return isAlign($from.parent.attrs.align) ? $from.parent.attrs.align : null;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const { align } = $from.node(depth).attrs;
    if (/^table(?:Cell|Header)$/u.test($from.node(depth).type.name)) return isAlign(align) ? align : null;
  }
  return null;
}

/** All lines that are selected, wholly or in part. */
export function setAlign(editor: Editor, align: Side | null): boolean {
  if (holderOf(editor.state.selection.$from) === 'cell') return editor.commands.setCellAttribute('align', align);
  return editor.commands.command(({ tr, dispatch }) => {
    const { from, to } = tr.selection;
    tr.doc.nodesBetween(from, to, (node, pos) => {
      if (/^(?:table|listItem|taskItem)$/u.test(node.type.name)) return false;
      if (dispatch && ALIGNED.has(node.type.name) && node.attrs.align !== align) tr.setNodeAttribute(pos, 'align', align);
      return true;
    });
    return true;
  });
}

export const Align = Extension.create({
  name: 'align',
  addProseMirrorPlugins: () => [new Plugin({
    // A line in the middle that becomes an item of a list, or was put into a table.
    appendTransaction(transactions, _before, { selection: { $from }, tr }) {
      if (!transactions.some((one) => one.docChanged && !one.getMeta('y-sync$')) || !isAlign($from.parent.attrs.align) || !ALIGNED.has($from.parent.type.name) || !holderOf($from)) return null;
      return tr.setNodeAttribute($from.before(), 'align', null);
    },
  })],
});
