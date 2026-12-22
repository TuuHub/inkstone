// The + beside the line: what `/` offers, for whoever does not know about `/`.

import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import * as React from 'react';

import { t } from '../../shared/words.ts';
import { Button, Menu, Pop, useLatest } from '../ui/ui.tsx';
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

export function Insert({ editor, items, host }: { editor: Editor; items: SlashItem[]; host: React.RefObject<HTMLElement | null> }) {
  const [place, setPlace] = React.useState<Place | null>(null);
  const [open, setOpen] = React.useState(false);
  const pointed = React.useRef<number | null>(null);

  const look = useLatest(() => {
    if (open || !host.current) return;
    const { $from, empty } = editor.state.selection;
    const blank = empty && $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
    // The empty line being written on, before whatever the pointer rests on.
    const pos = blank && editor.isFocused ? $from.before() : pointed.current;
    setPlace((before) => {
      const next = pos === null || pos >= editor.state.doc.content.size ? null : placeOf(editor, pos, host.current!);
      return before?.pos === next?.pos && before?.top === next?.top ? before : next;
    });
  });

  React.useEffect(() => {
    const element = host.current!;
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      pointed.current = blockAt(editor, event.clientY);
      look();
    };
    const away = () => { pointed.current = null; look(); };
    element.addEventListener('pointermove', over);
    element.addEventListener('pointerleave', away);
    editor.on('transaction', look);
    editor.on('focus', look);
    editor.on('blur', look);
    const watch = new ResizeObserver(look);
    watch.observe(element);
    look();
    return () => {
      element.removeEventListener('pointermove', over);
      element.removeEventListener('pointerleave', away);
      editor.off('transaction', look);
      editor.off('focus', look);
      editor.off('blur', look);
      watch.disconnect();
    };
  }, [editor, host, look]);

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

  if (!place && !open) return null;
  return (
    <div className="ed-insert" style={{ top: place?.top }}>
      <Pop
        label={t('Insert')}
        open={open}
        onOpen={(next) => { setOpen(next); if (!next) requestAnimationFrame(look); }}
        // The caret stays where it is until something is chosen.
        button={(props) => <Button icon="plus" label={t('Insert')} onMouseDown={(event) => event.preventDefault()} {...props} />}
      >
        {(close) => <Menu items={items.map((item) => ({ id: item.id, label: item.label, icon: item.icon, hint: item.hint, run: () => run(item) }))} onDone={close} />}
      </Pop>
    </div>
  );
}
