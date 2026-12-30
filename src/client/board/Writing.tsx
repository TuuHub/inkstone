// The field words are written in, over the thing they are written on: in its
// letters, its colour and its place, so that they stand there as they will.
// Enter makes a new line. Escape ends it, and so does a press elsewhere.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { GROUPS, WORDS, type Item } from '#board/board.ts';
import { composing } from '../ui/ui.tsx';

/** Where on the stage, and how large the board is drawn there. */
export interface Box { x: number; y: number; w: number; h: number; s: number }
/** Words being written. `item`: their thing as it was then. `fresh`: it was put down for these words. */
export interface Writing extends Box { id: string; item: Item; fresh: boolean }

/** Those that show their words as they are, which are written where they stand. Others make something of them: the field lies over that. */
const IN_PLACE: ReadonlySet<string> = new Set<string>([...GROUPS.shapes, 'note', 'text', 'heading', 'callout', 'tag', 'button']);
/** Those that are written on in several lines, whatever stands there now. */
const LINES: ReadonlySet<string> = new Set(['note', 'text', 'card', 'list', 'table', 'class', 'code', 'formula', 'quote', 'callout', 'chart', 'progress', 'steps', 'timeline', 'kanban', 'quadrant']);
/** How much of its width the words of a round or pointed shape leave free at either side (shapes.ts). */
const ROOM: Record<string, number> = { diamond: 0.21, oval: 0.14 };
/** Under this, a phone comes nearer to a field that is written in. */
const LEAST = 16;

/** How the words of a thing look, in the board's own points. `middle`: how far down their middle stays. */
interface Looks { size: number; above: number; middle: number | null; over: boolean; style: React.CSSProperties }

/** The first words of a thing, as they are drawn. */
export const wordsIn = (part: Element) => part.querySelector('p, h2, h3, b, span');

/** Read from the thing as it is drawn. */
function looksOf(drawn: Element | null, { item, s, w, h }: Writing): Looks {
  const part = drawn?.querySelector('.ink-part');
  const root = part?.firstElementChild;
  if (!part || !root) return { size: 12, above: 0, middle: h / s / 2, over: false, style: { fontFamily: 'var(--sans)', textAlign: 'center', background: 'var(--page)', paddingInline: 0, width: w / s } };
  const over = !IN_PLACE.has(item.kind);
  const words = over ? part.querySelector('code') ?? part : wordsIn(part) ?? root;
  const [said, box] = [getComputedStyle(words), getComputedStyle(root)];
  const size = parseFloat(said.fontSize) || 14;
  const style: React.CSSProperties = { fontFamily: said.fontFamily, fontWeight: said.fontWeight, fontStyle: said.fontStyle, lineHeight: parseFloat(said.lineHeight) / size || 1.5, width: w / s };
  if (over) {
    const ground = box.backgroundColor === 'rgba(0, 0, 0, 0)' ? 'var(--raise)' : box.backgroundColor;
    return { size, above: 8, middle: null, over, style: { ...style, textAlign: 'start', color: 'var(--ink)', background: ground, paddingInline: 12, borderRadius: box.borderTopLeftRadius } };
  }
  const [outer, inner] = [part.getBoundingClientRect(), words.getBoundingClientRect()];
  const centred = said.textAlign === 'center';
  const side = !centred ? (inner.left - outer.left) / s : ROOM[item.kind] ? (w / s) * ROOM[item.kind]! : parseFloat(box.paddingLeft);
  return { size, above: 0, middle: (inner.top + inner.height / 2 - outer.top) / s, over, style: { ...style, textAlign: centred ? 'center' : 'start', color: said.color, background: 'transparent', paddingInline: side } };
}

/** `drawn`: the thing on the canvas. `onWords`: what stands in the field, as it is typed. `onDone`: it is left. `onEnd`: by a key, `escaped` by the one that gives it up. */
export function WritingField({ writing, drawn, onWords, onDone, onEnd }: { writing: Writing; drawn: Element | null; onWords: (words: string) => void; onDone: (words: string) => void; onEnd: (escaped: boolean) => void }) {
  const field = React.useRef<HTMLTextAreaElement>(null);
  // Once: what is drawn is made see-through below, and is not to be read again after that.
  const [looks] = React.useState(() => looksOf(drawn, writing));
  const { size, above, middle, over, style } = looks;
  // Drawn large and scaled down where the letters are small, so that no phone comes nearer to it.
  const k = Math.max(1, LEAST / size);
  const { x, y, h, s, item, fresh } = writing;

  const fit = React.useCallback(() => {
    const at = field.current!;
    const pad = above * k;
    at.style.paddingBlock = `${pad}px`;
    at.style.height = '0px';
    const words = at.scrollHeight - 2 * pad;
    const top = middle === null ? pad : Math.max(pad, middle * k - words / 2);
    at.style.paddingTop = `${top}px`;
    at.style.height = `${Math.max((h / s) * k, top + words + pad)}px`;
  }, [above, middle, h, s, k]);
  React.useLayoutEffect(fit);

  React.useEffect(() => {
    drawn?.classList.add(over ? 'ink-covered' : 'ink-written');
    return () => drawn?.classList.remove('ink-covered', 'ink-written');
  }, [drawn, over]);
  // Once: whatever happens to the thing meanwhile, the caret stays where the writer has it.
  React.useEffect(() => {
    const at = field.current!;
    const take = () => {
      at.focus();
      // What a thing was put down with is there to be written over, and so is a short name. More is gone on with at its end.
      if (fresh || (!LINES.has(item.kind) && !at.value.includes('\n'))) at.select();
      else at.setSelectionRange(at.value.length, at.value.length);
    };
    // At once: a letter that came before would be lost, or taken for a key of the canvas.
    take();
    // And again where what was pressed has taken it back since.
    const frame = requestAnimationFrame(() => { if (document.activeElement !== at) take(); });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <textarea
      ref={field}
      className="ink-writing"
      aria-label={t('Text@hand')}
      maxLength={WORDS}
      defaultValue={item.text ?? ''}
      style={{ ...style, left: x, top: y, width: (style.width as number) * k, paddingInline: (style.paddingInline as number) * k, fontSize: size * k, transform: `scale(${s / k})` }}
      onInput={(event) => { onWords(event.currentTarget.value); fit(); }}
      onBlur={(event) => onDone(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (composing(event)) return;
        if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
          event.preventDefault();
          onEnd(event.key === 'Escape');
        } else if (event.key === 'Tab' && !event.shiftKey && item.kind === 'code') {
          event.preventDefault();
          const at = event.currentTarget;
          // What the field itself would not take is not put in past it.
          if (at.value.length - (at.selectionEnd - at.selectionStart) + 2 > WORDS) return;
          at.setRangeText('  ', at.selectionStart, at.selectionEnd, 'end');
          onWords(at.value);
        }
      }}
    />
  );
}
