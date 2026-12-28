// What can be done with a whole block: from its handle, or with the right
// button on one that is no text.

import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { asLast } from '../prefs.ts';
import { KEYS } from '../shortcuts.ts';
import type { MenuItem } from '../ui/ui.tsx';
import { alignAt, setAlign, SIDES } from './align.ts';
import { HOLDERS, moveBlock, twinOf } from './blocks.ts';
import { whereabouts } from './whereabouts.ts';

export const Glyph = ({ children }: { children: string }) => React.createElement('span', { className: 'glyph', 'aria-hidden': true }, children);
const glyph = (text: string) => React.createElement(Glyph, null, text);
const icon = (name: IconName) => React.createElement(Icon, { name });

export type Kind = 'paragraph' | 'h2' | 'h3' | 'h4' | 'bullet' | 'ordered' | 'task' | 'quote' | 'code';
interface Turn { id: Kind; label: string; icon: React.ReactElement; hint?: string; run: (editor: Editor) => void }

/** The title is the first heading there is, so what is called 1 here is an h2. */
export const TEXTS: Turn[] = [
  { id: 'paragraph', label: t('Regular text'), icon: glyph('Aa'), run: (editor) => editor.chain().clearNodes().run() },
  { id: 'h2', label: t('Heading 1'), icon: glyph('H1'), hint: '##', run: (editor) => editor.chain().clearNodes().setHeading({ level: 2 }).run() },
  { id: 'h3', label: t('Heading 2'), icon: glyph('H2'), hint: '###', run: (editor) => editor.chain().clearNodes().setHeading({ level: 3 }).run() },
  { id: 'h4', label: t('Heading 3'), icon: glyph('H3'), hint: '####', run: (editor) => editor.chain().clearNodes().setHeading({ level: 4 }).run() },
];
export const LISTS: Turn[] = [
  { id: 'bullet', label: t('Bulleted list'), icon: icon('bullet'), hint: '-', run: (editor) => editor.chain().toggleBulletList().run() },
  { id: 'ordered', label: t('Numbered list'), icon: icon('ordered'), hint: '1.', run: (editor) => editor.chain().toggleOrderedList().run() },
  { id: 'task', label: t('To-do'), icon: icon('task'), hint: '[ ]', run: (editor) => editor.chain().toggleTaskList().run() },
];
export const BOXES: Turn[] = [
  { id: 'quote', label: t('Quote'), icon: icon('quote'), hint: '>', run: (editor) => editor.chain().toggleBlockquote().run() },
  { id: 'code', label: t('Code block'), icon: icon('code'), hint: '```', run: (editor) => editor.chain().clearNodes().setCodeBlock(asLast()).run() },
];

export function kindAt(editor: Editor): Kind {
  for (const level of [2, 3, 4] as const) if (editor.isActive('heading', { level })) return `h${level}`;
  if (editor.isActive('codeBlock')) return 'code';
  if (editor.isActive('taskList')) return 'task';
  if (editor.isActive('bulletList')) return 'bullet';
  if (editor.isActive('orderedList')) return 'ordered';
  return editor.isActive('blockquote') ? 'quote' : 'paragraph';
}

/** Turned into itself, a block becomes plain text again. */
export const turnInto = (editor: Editor, turn: Turn, now: Kind): void => {
  const align = alignAt(editor.state);
  if (turn.id === now && (turn.id === 'code' || turn.id.startsWith('h'))) editor.chain().clearNodes().run();
  else turn.run(editor);
  // A line that becomes a heading stays where it stood.
  if (align && alignAt(editor.state) === null) setAlign(editor, align);
  editor.view.focus();
};

const TEXTY = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock']);
export const isTexty = (node: ProseMirrorNode) => TEXTY.has(node.type.name);

/** Puts the selection on the block at `pos`: all of its text, or the block itself. */
export function pickBlock(editor: Editor, pos: number): void {
  const { doc, tr } = editor.state;
  const node = doc.nodeAt(pos);
  if (!node) return;
  const selection = isTexty(node) ? TextSelection.between(doc.resolve(pos + 1), doc.resolve(pos + node.nodeSize - 1)) : NodeSelection.isSelectable(node) ? NodeSelection.create(doc, pos) : TextSelection.near(doc.resolve(pos + 1));
  editor.view.dispatch(tr.setSelection(selection));
}

/** `onKeep`: keeps the block to be put in again. Left out where nothing can be kept. */
export function blockMenu(editor: Editor, pos: number, onKeep?: () => void): MenuItem[] {
  const { doc } = editor.state;
  const node = doc.nodeAt(pos);
  if (!node) return [];
  const $pos = doc.resolve(pos);
  const [index, { parent }] = [$pos.index(), $pos];
  const where = whereabouts(editor, pos);
  /** With the block picked, wherever it is by the time that something is chosen. */
  const picked = (work: (pos: number, node: ProseMirrorNode) => void) => () => {
    const now = where();
    if (now !== null) { pickBlock(editor, now); work(now, editor.state.doc.nodeAt(now)!); }
  };
  const act = (work: Parameters<typeof picked>[0]) => () => { picked(work)(); editor.view.focus(); };
  const kind = ((): Kind => { pickBlock(editor, pos); return kindAt(editor); })();
  // Anywhere else it would be what holds it that moves.
  const moves = HOLDERS.has(parent.type.name);
  const last = index >= parent.childCount - 1 || (parent === doc && index === doc.childCount - 2 && doc.lastChild!.isTextblock && !doc.lastChild!.content.size);
  return [
    ...(isTexty(node) ? [{
      id: 'turn', label: t('Turn into'), icon: 'swap' as const,
      more: [TEXTS, LISTS, BOXES].flatMap((part, at) => part.map((turn, row): MenuItem => ({
        id: turn.id, label: turn.label, icon: turn.icon, checked: turn.id === kind, apart: at > 0 && row === 0,
        run: act(() => { if (turn.id !== kindAt(editor)) turnInto(editor, turn, kindAt(editor)); }),
      }))),
    }] : []),
    ...(alignAt(editor.state) !== undefined && isTexty(node) ? [{
      id: 'align', label: t('Align'), icon: SIDES.find(({ align }) => align === alignAt(editor.state))!.icon,
      more: SIDES.map(({ id, label, icon: name, align }): MenuItem => ({ id, label, icon: name, checked: align === alignAt(editor.state), run: act(() => setAlign(editor, align)) })),
    }] : []),
    { id: 'twice', label: t('Duplicate'), icon: 'copy', run: act((at, one) => editor.view.dispatch(editor.state.tr.insert(at + one.nodeSize, twinOf(one)))) },
    ...(onKeep ? [{ id: 'keep', label: t('Save as snippet'), icon: 'snippet' as const, run: picked(onKeep) }] : []),
    { id: 'up', label: t('Move up'), icon: 'up', hint: KEYS.raise, apart: true, disabled: !moves || index === 0, run: act(() => editor.commands.command(moveBlock(-1))) },
    { id: 'down', label: t('Move down'), icon: 'lower', hint: KEYS.lower, disabled: !moves || last, run: act(() => editor.commands.command(moveBlock(1))) },
    { id: 'delete', label: t('Delete'), icon: 'trash', danger: true, apart: true, run: act((at, one) => editor.view.dispatch(editor.state.tr.delete(at, at + one.nodeSize).scrollIntoView())) },
  ];
}
