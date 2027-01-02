// What stands beside a line: the + with all that `/` offers, for whoever does
// not know about `/`, and the handle that drags the block or opens its menu.

import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import * as React from 'react';

import { LINED } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { openMenu } from '#ui/Over.tsx';
import { Button, Menu, Pop, useLatest, type MenuItem } from '../ui/ui.tsx';
import { carryBlocks } from './carry.ts';
import { blockMenu, isTexty } from './menu.ts';
import type { SlashItem } from './Slash.tsx';

/** `blank`: an empty line. */
interface Place { pos: number; top: number; blank: boolean }

/** The block of the text that a height falls in, and where its first line stands. */
function placeOf(editor: Editor, pos: number, host: HTMLElement): Place | null {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const box = dom.getBoundingClientRect();
  const { lineHeight, paddingTop } = getComputedStyle(dom);
  // The middle of the first line; of a picture, its upper edge.
  const node = editor.state.doc.nodeAt(pos);
  const line = node?.isTextblock && dom.tagName !== 'FIGURE' ? Number.parseFloat(lineHeight) || 28 : 28;
  return { pos, blank: node?.type.name === 'paragraph' && !node.content.size, top: Math.round(box.top - host.getBoundingClientRect().top + Number.parseFloat(paddingTop) + line / 2) };
}

function blockAt(editor: Editor, y: number): number | null {
  let found: number | null = null;
  editor.state.doc.forEach((_node, pos) => {
    const dom = editor.view.nodeDOM(pos);
    if (dom instanceof HTMLElement && dom.getBoundingClientRect().top - 8 <= y) found = pos;
  });
  return found;
}

/** `bare`: without the buttons. The menu of a block is still there. */
export function Insert({ editor, items, host, scroller, bare, onKeep }: { editor: Editor; bare?: boolean; onKeep?: () => void; items: (editor: Editor) => SlashItem[]; host: React.RefObject<HTMLElement | null>; scroller: HTMLElement | null }) {
  const [place, setPlace] = React.useState<Place | null>(null);
  const [open, setOpen] = React.useState(false);
  const [held, setHeld] = React.useState<MenuItem[] | null>(null);
  const pointed = React.useRef<number | null>(null);
  const carried = React.useRef(false);
  const [carry, setCarry] = React.useState<ReturnType<typeof carryBlocks> | null>(null);
  const [grip, setGrip] = React.useState<HTMLElement | null>(null);

  const look = useLatest(() => {
    if (open || held || carried.current || !host.current) return;
    const { $from, empty } = editor.state.selection;
    const blank = empty && $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
    // The empty line being written on, before whatever the pointer rests on.
    // Nothing rests on it where there are only fingers, so there the block being written in has the handle.
    const written = editor.isFocused && $from.depth && window.matchMedia('(pointer: coarse)').matches ? $from.before(1) : null;
    const pos = blank && editor.isFocused ? $from.before() : pointed.current ?? written;
    setPlace((before) => {
      const next = pos === null || pos >= editor.state.doc.content.size ? null : placeOf(editor, pos, host.current!);
      return before?.pos === next?.pos && before?.top === next?.top && before?.blank === next?.blank ? before : next;
    });
  });

  /** Text keeps the browser's own menu, with its spelling and its paste. */
  const ask = useLatest((event: Pick<MouseEvent, 'clientX' | 'clientY' | 'preventDefault'>, pos: number | null) => {
    const node = pos === null ? null : editor.state.doc.nodeAt(pos);
    if (node && !isTexty(node) && (editor.state.selection.empty || editor.state.selection instanceof NodeSelection)) openMenu(event, blockMenu(editor, pos!, onKeep));
  });

  // What is taken by the handle goes where the pointer is, also when that is beside the text.
  React.useEffect(() => {
    const carry = carryBlocks(editor.view, host.current!, scroller ?? host.current!, (on) => {
      carried.current = on;
      pointed.current = null;
      // What a menu says is about the block at that place, and another will be there.
      if (on) { setHeld(null); setOpen(false); }
      look();
    }, ({ x, y }, pos) => ask({ clientX: x, clientY: y, preventDefault: () => undefined }, pos));
    setCarry(carry);
    editor.on('transaction', carry.changed);
    return () => { editor.off('transaction', carry.changed); carry.stop(); };
  }, [editor, host, scroller, look, ask]);
  const at = useLatest(() => place?.pos ?? null);
  React.useLayoutEffect(() => setGrip(host.current?.querySelector<HTMLElement>('.ed-grip') ?? null), [host, bare, place, open, held]);
  React.useEffect(() => (grip && carry ? carry.grip(grip, at) : undefined), [grip, carry, at]);

  React.useEffect(() => {
    const element = host.current!;
    const away = () => { pointed.current = null; look(); };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      // On its way to a button the pointer may stray over another block's height.
      if ((event.target as Element).closest('.ed-insert')) return;
      // Among the headings no line of the text is meant.
      if ((event.target as Element).closest('.outline')) { away(); return; }
      const { top, bottom } = element.getBoundingClientRect();
      pointed.current = event.clientY < top - 8 || event.clientY > bottom ? null : blockAt(editor, event.clientY);
      look();
    };
    // The whole width of the page: the buttons stand outside the text.
    const field = scroller ?? element;
    field.addEventListener('pointermove', over);
    const menu = (event: MouseEvent) => { if (!(event.target as Element).closest('input, textarea, a[href]')) ask(event, blockAt(editor, event.clientY)); };
    element.addEventListener('contextmenu', menu);
    field.addEventListener('pointerleave', away);
    editor.on('transaction', look);
    editor.on('focus', look);
    editor.on('blur', look);
    const watch = new ResizeObserver(look);
    watch.observe(element);
    look();
    return () => {
      field.removeEventListener('pointermove', over);
      field.removeEventListener('pointerleave', away);
      element.removeEventListener('contextmenu', menu);
      editor.off('transaction', look);
      editor.off('focus', look);
      editor.off('blur', look);
      watch.disconnect();
    };
  }, [editor, host, scroller, look, ask]);

  const run = (item: SlashItem) => {
    const node = place && editor.state.doc.nodeAt(place.pos);
    if (!node) return;
    const { tr } = editor.state;
    if (node.isTextblock && !LINED.has(node.type.name) && !(item.turns && node.content.size)) tr.setSelection(TextSelection.create(tr.doc, place.pos + 1 + node.content.size));
    else if (node.isAtom && !item.turns) tr.setSelection(NodeSelection.create(tr.doc, place.pos));
    else {
      // An empty line of its own, for what turns the line it is on into something.
      const after = place.pos + node.nodeSize;
      tr.insert(after, editor.schema.nodes.paragraph!.create());
      tr.setSelection(TextSelection.create(tr.doc, after + 1));
    }
    editor.view.dispatch(tr);
    editor.view.focus();
    item.run(editor);
  };

  if (bare || (!place && !open && !held)) return null;
  const here = place && editor.state.doc.nodeAt(place.pos);
  const beside = here?.type.name;
  return (
    <div className="ed-insert" data-fold={beside === 'toggle' || undefined} data-heading={beside === 'heading' || undefined} data-blank={place?.blank ? '' : undefined} style={{ top: place?.top }}>
      <Pop
        label={t('Insert')}
        open={open}
        onOpen={(next) => { setOpen(next); if (!next) requestAnimationFrame(look); }}
        // The caret stays where it is until something is chosen.
        button={(props) => <Button icon="plus" label={t('Insert here')} onMouseDown={(event) => event.preventDefault()} {...props} />}
      >
        {(close) => <Menu items={items(editor).map((item) => ({ id: item.id, label: item.label, icon: item.icon, hint: item.hint, apart: item.apart, run: () => run(item) }))} onDone={close} />}
      </Pop>
      <Pop
        label={t('Block')}
        open={held !== null}
        onOpen={(next) => { setHeld(next && place ? blockMenu(editor, place.pos, onKeep) : null); if (!next) requestAnimationFrame(look); }}
        button={(props) => (
          <Button
            icon="grip"
            className="ed-grip"
            label={t('Drag to move, click for menu')}
            {...props}
          />
        )}
      >
        {(close) => <Menu items={held ?? []} onDone={close} />}
      </Pop>
    </div>
  );
}
