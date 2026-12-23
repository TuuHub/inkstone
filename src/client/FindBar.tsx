// Looking for words in the text, and changing them. One small line over the
// text, with a second one folded behind an arrow.

import type { Editor } from '@tiptap/core';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { foundIn, goBy, lookFor, replaceAll, replaceOne, selectedWords, takingBack } from './editor/find.ts';
import { turn, useTurned } from './prefs.ts';
import { frameOf, scrollOn } from './scroll.ts';
import { pressed } from '#ui/keys.ts';
import { KEYS } from './shortcuts.ts';
import { Button, composing, say, useLatest } from './ui/ui.tsx';

/** What was looked for last, for the next time. */
let last = { words: '', to: '' };
/** Where somebody comes from the search, looking for these words. */
let sought: { body: string; words: string } | null = null;
let hear: (() => void) | null = null;
export const seek = (body: string, words: string): void => { sought = { body, words }; hear?.(); };
export const isSought = (body: string): boolean => sought?.body === body;
/** Opens the bar on what was looked for, once its text is there. */
export function useSought(body: string, editor: Editor | null, open: () => void): void {
  const now = useLatest(open);
  React.useEffect(() => {
    if (!editor) return;
    const look = () => {
      if (sought?.body !== body) return;
      last.words = sought.words;
      sought = null;
      // What was chosen here before is not what they came for.
      editor.view.dispatch(editor.state.tr.setSelection(Selection.atStart(editor.state.doc)));
      now();
    };
    look();
    hear = look;
    return () => { if (hear === look) hear = null; };
  }, [body, editor, now]);
}
/** Whether replacing was folded away. */
const FOLD = 'find';

/** `asked`: goes up each time it is asked for. */
export function FindBar({ editor, scroller, asked, onClose }: { editor: Editor; scroller: HTMLElement; asked: number; onClose: () => void }) {
  const field = React.useRef<HTMLInputElement>(null);
  const [words, setWords] = React.useState(last.words);
  const [to, setTo] = React.useState(last.to);
  const more = !useTurned(FOLD);
  const found = useEditorState({ editor, selector: ({ editor: { state } }) => { const { places, at, words: said } = foundIn(state); return { n: places.length, at, said }; } });
  const live = editor.isEditable;
  const done = React.useRef<(() => boolean)[]>([]);

  /** Brings the one that is looked at into sight. */
  const show = () => requestAnimationFrame(() => {
    const at = editor.isDestroyed ? null : editor.view.dom.querySelector<HTMLElement>('.ed-find-now');
    if (!at) return;
    // Folded away, it is unfolded.
    for (let fold = at.closest('.ed-toggle:not([data-open])'); fold; fold = fold.parentElement!.closest('.ed-toggle:not([data-open])')) fold.querySelector<HTMLElement>(':scope > .ed-toggle-top > button')?.click();
    requestAnimationFrame(() => {
      let seen: Element | null = at;
      // Drawn as something else, it shows where that is.
      while (seen && !seen.getClientRects().length) seen = seen.nextElementSibling ?? seen.parentElement;
      if (!seen) return;
      const frame = frameOf(scroller);
      const { top, bottom } = seen.getBoundingClientRect();
      const way = top - frame.top - frame.height * 0.35;
      // A long way is no use to watch.
      const slow = Math.abs(way) < frame.height * 1.5 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (top < frame.top + 96 || bottom > frame.bottom - 48) scrollOn(scroller, way, slow ? 'smooth' : 'auto');
      if (seen !== at) {
        const block = seen;
        block.classList.add('ed-found');
        window.setTimeout(() => block.classList.remove('ed-found'), 1400);
      }
    });
  });
  const look = (next: string) => {
    setWords(next);
    last.words = next;
    const { places, at } = foundIn(editor.state);
    lookFor(editor.view, next, places[at]?.from ?? editor.state.selection.from);
    show();
  };
  const go = (by: 1 | -1) => { goBy(editor.view, by); show(); };
  const close = (back: boolean) => {
    const { places, at } = foundIn(editor.state);
    const place = places[at];
    onClose();
    if (!back) return;
    // Writing goes on where it was found.
    if (place) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, place.from, place.to)));
    editor.view.focus();
  };

  React.useLayoutEffect(() => {
    const picked = selectedWords(editor.state) || last.words;
    setWords(picked);
    last.words = picked;
    lookFor(editor.view, picked, editor.state.selection.from);
    show();
    field.current!.value = picked;
    field.current!.focus({ preventScroll: true });
    field.current!.select();
  }, [asked]);
  React.useEffect(() => () => { if (!editor.isDestroyed) lookFor(editor.view, '', 0); }, [editor]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (composing(event)) return;
    // Asked for a second time, the browser's own search has its turn.
    if (pressed(KEYS.find, event.nativeEvent)) { event.stopPropagation(); return; }
    // Until something is typed in the bar, what was last done from it is what there is to undo.
    if (pressed('⌘Z', event.nativeEvent) && done.current.pop()?.()) { event.preventDefault(); event.stopPropagation(); show(); return; }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
  };
  const swap = () => { last.to = to; replaceOne(editor.view, to); done.current.push(takingBack(editor.view)); if (!foundIn(editor.state).places.length) field.current?.focus({ preventScroll: true }); show(); };
  const swapAll = () => {
    last.to = to;
    const n = replaceAll(editor.view, to);
    if (n) {
      const undo = takingBack(editor.view);
      done.current.push(undo);
      say(t('Replaced {n} place|Replaced {n} places', { n }), { action: { label: t('Undo'), run: undo } });
    }
    // The button has nothing more to do, and the keys still belong here.
    field.current?.focus({ preventScroll: true });
  };
  const none = found.n === 0;
  return (
    <div className="find" role="search" aria-label={t('Find and replace')} onKeyDown={onKeyDown} onInput={() => { done.current = []; }}>
      <div className="find-in" data-more={more || undefined}>
        <div className="find-line">
          {live && <Button icon="right" className="find-more" label={more ? t('Hide replace') : t('Show replace')} aria-expanded={more} onClick={() => turn([FOLD])} />}
          <Words ref={field} label={t('Find')} value={words} onWords={look} onEnter={(back) => go(back ? -1 : 1)} />
          <span className="find-count" role="status">{!found.said ? '' : none ? t('No match') : t('{at} of {n}', { at: found.at + 1, n: found.n })}</span>
          <Button icon="up" label={t('Previous match')} shortcut="⇧↵" disabled={none} onClick={() => go(-1)} />
          <Button icon="lower" label={t('Next match')} shortcut="↵" disabled={none} onClick={() => go(1)} />
          <Button icon="close" label={t('Close')} onClick={() => close(false)} />
        </div>
        {live && (
          <div className="find-fold" inert={!more}>
            <div className="find-line">
              <Words label={t('Replace with')} value={to} onWords={setTo} onEnter={swap} />
              <Button disabled={none} onClick={swap}>{t('Replace@find')}</Button>
              <Button disabled={none} onClick={swapAll}>{t('All@find')}</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** One line to type in. A word still being composed is not one to look for yet. */
function Words({ ref, label, value, onWords, onEnter }: { ref?: React.Ref<HTMLInputElement>; label: string; value: string; onWords: (words: string) => void; onEnter: (back: boolean) => void }) {
  const [draft, setDraft] = React.useState<string | null>(null);
  return (
    <input
      ref={ref}
      value={draft ?? value}
      placeholder={label}
      aria-label={label}
      spellCheck={false}
      autoComplete="off"
      enterKeyHint="search"
      onCompositionStart={(event) => setDraft(event.currentTarget.value)}
      onCompositionEnd={(event) => { setDraft(null); onWords(event.currentTarget.value); }}
      onChange={(event) => (draft === null ? onWords(event.target.value) : setDraft(event.target.value))}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || composing(event)) return;
        event.preventDefault();
        event.stopPropagation();
        onEnter(event.shiftKey);
      }}
    />
  );
}
