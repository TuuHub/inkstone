// For a reader: over the words they pick, a way to say something about them.

import { posToDOMRect, type Editor } from '@tiptap/core';
import type * as Y from 'yjs';
import * as React from 'react';

import type { Range } from '#core/shared/text/places.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import type { Draft } from '../Margin.tsx';
import { useFloating } from './floating.ts';
import { placeHere } from './remarks.ts';

/** The words picked with the pointer or a finger, in the editor's own count. */
function picked(editor: Editor): Range | null {
  const chosen = window.getSelection();
  const { dom } = editor.view;
  if (!chosen?.rangeCount || chosen.isCollapsed || !dom.contains(chosen.anchorNode) || !dom.contains(chosen.focusNode) || !chosen.toString().trim()) return null;
  const ends = [editor.view.posAtDOM(chosen.anchorNode!, chosen.anchorOffset), editor.view.posAtDOM(chosen.focusNode!, chosen.focusOffset)].sort((a, b) => a - b) as [number, number];
  return ends[1] > ends[0] ? { from: ends[0], to: ends[1] } : null;
}

export function Remarker({ editor, fragment, onRemark }: { editor: Editor; fragment: Y.XmlFragment; onRemark: (place: Draft) => void }) {
  const [range, setRange] = React.useState<Range | null>(null);
  const [held, setHeld] = React.useState(false);
  React.useEffect(() => {
    const look = () => setRange(picked(editor));
    const down = (event: PointerEvent) => { if (event.pointerType === 'mouse' && editor.view.dom.contains(event.target as Node)) setHeld(true); };
    const up = () => setHeld(false);
    document.addEventListener('selectionchange', look);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      document.removeEventListener('selectionchange', look);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, [editor]);

  const open = range !== null && !held;
  const bar = useFloating<HTMLDivElement>({
    open,
    context: editor.view.dom,
    placement: matchMedia('(pointer: coarse)').matches ? 'bottom' : 'top',
    gap: 8,
    watch: range && `${range.from}:${range.to}`,
    anchor: () => (range ? posToDOMRect(editor.view, range.from, range.to) : null),
  });
  if (!open) return null;
  return (
    <div ref={bar} className="ed-bar ed-floating" onMouseDown={(event) => event.preventDefault()}>
      <button
        type="button"
        className="ed-bar-say"
        onClick={() => {
          const place = placeHere(editor.view, fragment, range);
          window.getSelection()?.removeAllRanges();
          if (place) onRemark(place);
        }}
      >
        <Icon name="comment" />{t('Comment@margin')}
      </button>
    </div>
  );
}
