// What stands beside a line: the + with all that `/` offers, for whoever does
// not know about `/`, and the handle that drags the block or opens its menu.

import type { Editor } from '@tiptap/core';
import type { Slice } from '@tiptap/pm/model';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { dropPoint } from '@tiptap/pm/transform';
import type { EditorView } from '@tiptap/pm/view';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { openMenu } from '#ui/Over.tsx';
import { Button, Menu, Pop, useLatest, type MenuItem } from '../ui/ui.tsx';
import { blockMenu, isTexty } from './menu.ts';
import { endStep } from './paste.ts';
import type { SlashItem } from './Slash.tsx';

interface Place { pos: number; top: number }

/** The block of the text that a height falls in, and where its first line stands. */
function placeOf(editor: Editor, pos: number, host: HTMLElement): Place | null {
  const dom = editor.view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const box = dom.getBoundingClientRect();
  const { lineHeight, paddingTop } = getComputedStyle(dom);
  // The middle of the first line; of a picture, its upper edge.
  const line = editor.state.doc.nodeAt(pos)?.isTextblock && dom.tagName !== 'FIGURE' ? Number.parseFloat(lineHeight) || 28 : 28;
  return { pos, top: Math.round(box.top - host.getBoundingClientRect().top + Number.parseFloat(paddingTop) + line / 2) };
}

function blockAt(editor: Editor, y: number): number | null {
  let found: number | null = null;
  editor.state.doc.forEach((_node, pos) => {
    const dom = editor.view.nodeDOM(pos);
    if (dom instanceof HTMLElement && dom.getBoundingClientRect().top - 8 <= y) found = pos;
  });
  return found;
}

/** Where a block stands on the page. One that is drawn has its source hidden above the drawing. */
function spanOf(view: EditorView, pos: number): { top: number; bottom: number } | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const { top, bottom } = dom.getBoundingClientRect();
  const drawn = dom.nextElementSibling?.matches('.ed-piece') ? dom.nextElementSibling.getBoundingClientRect() : null;
  return { top, bottom: Math.max(bottom, drawn?.bottom ?? bottom) };
}

/**
 * A block lands above or below another by which half of it the pointer is on.
 * The editor alone goes by how far along the line it is, which nobody can see.
 */
function dropByHeight(view: EditorView, slice: Slice): void {
  // What the drag before this one left.
  delete (view as Partial<EditorView>).posAtCoords;
  const usual = view.posAtCoords.bind(view);
  view.posAtCoords = (at) => {
    // Another drag, or none any more.
    if (view.dragging?.slice !== slice) { delete (view as Partial<EditorView>).posAtCoords; return usual(at); }
    const found = usual(at);
    const { doc } = view.state;
    const point = found && dropPoint(doc, found.pos, slice);
    if (!found || point === null) return found;
    const $at = doc.resolve(found.pos);
    const $point = doc.resolve(point!);
    const inside = $point.depth + 1;
    if ($at.depth < inside) {
      // Between two blocks, or on one without text inside, such as a picture: the nearest counts.
      let near: { pos: number; far: number } | null = null;
      $point.parent.forEach((child, offset) => {
        const pos = $point.start() + offset;
        const span = spanOf(view, pos);
        if (!span) return;
        const { top, bottom } = span;
        const far = Math.max(top - at.top, at.top - bottom, 0);
        if (!near || far < near.far) near = { far, pos: at.top < (top + bottom) / 2 ? pos : pos + child.nodeSize };
      });
      return near ? { ...found, pos: (near as { pos: number }).pos, inside: -1 } : found;
    }
    const beside = (depth: number) => {
      const span = spanOf(view, $at.before(depth));
      if (!span) return null;
      return at.top < (span.top + span.bottom) / 2 ? { pos: $at.before(depth), above: true } : { pos: $at.after(depth), above: false };
    };
    let place = beside(inside);
    if (!place) return found;
    // At the upper or lower edge of a list it goes beside the list, and not into its item.
    let list = inside;
    while (list > 1 && /item$/iu.test($at.node(list - 1).type.name) && (place.above ? $at.index(list - 1) === 0 && $at.index(list - 2) === 0 : $at.indexAfter(list - 1) === $at.node(list - 1).childCount && $at.index(list - 2) === $at.node(list - 2).childCount - 1)) {
      list -= 2;
      place = { ...place, pos: place.above ? $at.before(list) : $at.after(list) };
    }
    // An item begins with a line of text, so what is none goes under it.
    if (dropPoint(doc, place.pos, slice) !== place.pos) place = { above: false, pos: $at.after(inside) };
    return { ...found, pos: place.pos, inside: -1 };
  };
}

/** What is dragged is drawn as it is when that begins, and may only pale after. */
function carry(): void {
  const { dataset } = document.documentElement;
  dataset.carried = '';
  setTimeout(() => { if (dataset.carried === '') dataset.carried = 'away'; });
}
const putDown = (): void => { delete document.documentElement.dataset.carried; };

/** `bare`: without the buttons. The menu of a block is still there. */
export function Insert({ editor, items, host, scroller, bare, onKeep }: { editor: Editor; bare?: boolean; onKeep?: () => void; items: (editor: Editor) => SlashItem[]; host: React.RefObject<HTMLElement | null>; scroller: HTMLElement | null }) {
  const [place, setPlace] = React.useState<Place | null>(null);
  const [open, setOpen] = React.useState(false);
  const [held, setHeld] = React.useState<MenuItem[] | null>(null);
  const pointed = React.useRef<number | null>(null);
  const dragged = React.useRef<Slice | null>(null);

  const look = useLatest(() => {
    if (open || held || !host.current) return;
    const { $from, empty } = editor.state.selection;
    const blank = empty && $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
    // The empty line being written on, before whatever the pointer rests on.
    const pos = blank && editor.isFocused ? $from.before() : pointed.current;
    setPlace((before) => {
      const next = pos === null || pos >= editor.state.doc.content.size ? null : placeOf(editor, pos, host.current!);
      return before?.pos === next?.pos && before?.top === next?.top ? before : next;
    });
  });

  // The handle is dragged straight up or down, beside the text: there the line at that height is meant.
  React.useEffect(() => {
    const field = scroller ?? host.current!;
    const { dom } = editor.view;
    const isOurs = () => dragged.current !== null && editor.view.dragging?.slice === dragged.current;
    const pass = (event: DragEvent) => {
      // A drawing keeps to itself what happens on it.
      if (!isOurs() || (dom.contains(event.target as Node) && !(event.target as Element).closest('.ed-piece'))) return;
      const { left, right, top, bottom } = dom.getBoundingClientRect();
      if (event.clientY < top - 40 || event.clientY > bottom + 40) return;
      event.preventDefault();
      dom.dispatchEvent(new DragEvent(event.type, {
        cancelable: true,
        dataTransfer: event.dataTransfer,
        clientX: Math.min(Math.max(event.clientX, left + 2), right - 2),
        clientY: Math.min(Math.max(event.clientY, top + 1), bottom - 1),
      }));
    };
    // Let go where it already stands: nothing has changed, and nothing is to be undone.
    const stay = (event: DragEvent) => {
      if (!isOurs()) return;
      const { from, to } = editor.state.selection;
      const at = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
      if (!at || at.pos < from || at.pos > to) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      editor.view.dragging = null;
    };
    // A picture is dragged by itself, without the handle.
    const begin = () => { if (editor.view.dragging && editor.state.selection instanceof NodeSelection) carry(); };
    dom.addEventListener('dragstart', begin);
    document.addEventListener('dragend', putDown);
    document.addEventListener('drop', putDown, true);
    field.addEventListener('dragover', pass);
    field.addEventListener('drop', pass);
    dom.addEventListener('drop', stay, true);
    return () => {
      putDown();
      dom.removeEventListener('dragstart', begin);
      document.removeEventListener('dragend', putDown);
      document.removeEventListener('drop', putDown, true);
      field.removeEventListener('dragover', pass);
      field.removeEventListener('drop', pass);
      dom.removeEventListener('drop', stay, true);
    };
  }, [editor, host, scroller]);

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
    /** Text keeps the browser's own menu, with its spelling and its paste. */
    const menu = (event: MouseEvent) => {
      const pos = blockAt(editor, event.clientY);
      const node = pos === null ? null : editor.state.doc.nodeAt(pos);
      if (node && !isTexty(node) && !(event.target as Element).closest('input, textarea, a[href]') && (editor.state.selection.empty || editor.state.selection instanceof NodeSelection)) openMenu(event, blockMenu(editor, pos!, onKeep));
    };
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
  }, [editor, host, scroller, look]);

  const run = (item: SlashItem) => {
    const node = place && editor.state.doc.nodeAt(place.pos);
    if (!node) return;
    const { tr } = editor.state;
    if (node.isTextblock && !(item.turns && node.content.size)) tr.setSelection(TextSelection.create(tr.doc, place.pos + 1 + node.content.size));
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

  const drag = (event: React.DragEvent) => {
    const { view } = editor;
    const dom = place && view.nodeDOM(place.pos);
    if (!(dom instanceof HTMLElement)) return;
    const node = editor.state.doc.nodeAt(place!.pos)!;
    // The whole block, whatever its text: that is what the drop has to move.
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, place!.pos)));
    const slice = view.state.selection.content();
    const { dom: copy, text } = view.serializeForClipboard(slice);
    event.dataTransfer.clearData();
    event.dataTransfer.setData('text/html', copy.innerHTML);
    event.dataTransfer.setData('text/plain', text || node.textContent);
    event.dataTransfer.effectAllowed = 'copyMove';
    const box = dom.getBoundingClientRect();
    carry();
    event.dataTransfer.setDragImage(dom, 0, Math.min(event.clientY - box.top, 40));
    view.dragging = { slice, move: true };
    // A move is undone by itself, and not with what was typed before it.
    endStep(view);
    dragged.current = slice;
    dropByHeight(view, slice);
  };

  if (bare || (!place && !open && !held)) return null;
  const beside = place && editor.state.doc.nodeAt(place.pos)?.type.name;
  return (
    <div className="ed-insert" data-fold={beside === 'toggle' || undefined} data-heading={beside === 'heading' || undefined} style={{ top: place?.top }}>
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
            draggable
            onDragStart={drag}
            onDragEnd={() => { editor.view.dragging = null; editor.view.dom.dispatchEvent(new DragEvent('dragend')); if (place) editor.view.focus(); }}
            {...props}
          />
        )}
      >
        {(close) => <Menu items={held ?? []} onDone={close} />}
      </Pop>
    </div>
  );
}
