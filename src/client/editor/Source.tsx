// The whole text as Markdown, for whoever would rather see that. What is typed
// goes into the text everybody shares right away, and what others write comes
// in here. The usual editor stays under it all the while and only is not seen,
// so ⌘Z there knows what was done here.

import { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { UndoRedo } from '@tiptap/extensions';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import * as React from 'react';
import type * as Y from 'yjs';

import { dirOf } from '#core/shared/model.ts';
import { own } from '#core/shared/text/nodes.ts';
import { t } from '#core/shared/words.ts';
import { Texts } from '#text/texts.ts';
import { Composing } from '#tiptap/index.ts';
import { KIND } from '../screen.ts';
import { frameOf, scrollerOf } from '../scroll.ts';
import { useLatest } from '../ui/ui.tsx';
import { Find } from './find.ts';
import { inHand } from './hand.ts';
import { useHost } from './host.ts';
import { Leave } from './keys.ts';
import { isCode, Letters, Line, Lines, linesOf, Looks, markdownOf, offsetOf, posOf, SourceKeys } from './source-lines.ts';
import { linkSource } from './source-shared.ts';
import { piecesOf, samePlace, toSource, toText } from './source.ts';
import { followTaps } from './tap.ts';

/** After the last letter, and at the latest while somebody types on. */
const REST_MS = 300;
const MOST_MS = 1500;
/** What others wrote. */
const HEAR_MS = 100;

export interface SourceProps {
  /** The usual one, on the same text. */
  editor: Editor;
  doc: Y.Doc;
  lang: string;
  spell: boolean;
  /** Keeps what others write waiting while a word is composed. */
  hold: () => () => void;
  /** Keeps a picture and says where it is. */
  take: (file: File) => Promise<string | null>;
  onEditor: (editor: Editor | null) => void;
  onTop: () => void;
  onSave: () => void;
}

/** A place that is seen, and how high on the screen: where the caret is, or else where the page is read. */
function seenIn(view: EditorView): { pos: number; top: number } | null {
  const frame = frameOf(view.dom);
  const at = (pos: number) => ({ pos, top: view.coordsAtPos(pos).top });
  const caret = at(view.state.selection.head);
  if (caret.top >= frame.top && caret.top < frame.bottom) return caret;
  const { left, top, right } = view.dom.getBoundingClientRect();
  // Under the title all is where it was as long as nothing scrolls.
  const read = top > frame.top ? null : view.posAtCoords({ left: Math.min(left + 8, right), top: frame.top + frame.height / 4 });
  return read && at(read.pos);
}
function scrollTo(view: EditorView, pos: number, top: number): void {
  scrollerOf(view.dom).scrollTop += view.coordsAtPos(pos).top - top;
}

export default function Source({ editor: usual, doc, lang, spell, hold, take, onEditor, onTop, onSave }: SourceProps) {
  const { songSources } = useHost();
  const place = React.useRef<HTMLDivElement>(null);
  const holds = useLatest(hold);
  const takes = useLatest(take);
  const top = useLatest(onTop);
  const save = useLatest(onSave);
  const tell = useLatest(onEditor);

  React.useLayoutEffect(() => {
    const element = place.current!;
    const host = element.parentElement!;
    const texts = new Texts(own(songSources));
    const known = new WeakMap<ProseMirrorNode, string>();
    const write = (block: ProseMirrorNode) => {
      let said = known.get(block);
      if (said === undefined) known.set(block, said = texts.blockMarkdown(block.toJSON()));
      return said;
    };
    const there = () => piecesOf(usual.state.doc, write);

    // --- Into the shared text and out of it ---

    const link = linkSource(doc, texts, () => there().markdown);

    const editor: Editor = new Editor({
      element,
      content: linesOf(link.start),
      extensions: [
        Lines, Line, Letters, UndoRedo, Looks, Find, Leave,
        ...inHand(lang, (before) => isCode(editor, before)),
        Composing.configure({ hold: () => holds() }),
        SourceKeys.configure({ onTop: top, onSave: save, take: takes }),
      ],
      editorProps: { attributes: { class: 'prose', lang, dir: dirOf(lang), role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Markdown source'), spellcheck: String(spell && !/^(?:zh|ja)/u.test(lang)) } },
    });
    const { view } = editor;

    let timer = 0;
    let since = 0;
    const soon = (wait: number) => {
      const now = performance.now();
      since ||= now;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (view.composing) { soon(HEAR_MS); return; }
        since = 0;
        link.settle(view);
      }, Math.max(0, Math.min(wait, since + MOST_MS - now)));
    };
    editor.on('update', () => { if (link.says(view)) soon(REST_MS); });
    const heard = () => { if (!link.writing) soon(HEAR_MS); };
    const left = () => { if (!view.composing) link.settle(view); };
    usual.on('update', heard);
    window.addEventListener('pagehide', left);
    document.addEventListener('visibilitychange', left);
    (yUndoPluginKey.getState(usual.state) as { undoManager?: { stopCapturing: () => void } } | undefined)?.undoManager?.stopCapturing();

    // --- At the same place on the screen ---

    const { pieces } = there();
    const seen = seenIn(usual.view);
    const { anchor, head } = usual.state.selection;
    const comes = KIND === 'desk' || usual.view.hasFocus();
    host.dataset.source = '';
    const here = (pos: number) => posOf(view.state.doc, toSource(pieces, pos));
    view.dispatch(closeHistory(view.state.tr.setSelection(TextSelection.create(view.state.doc, here(anchor), here(head)))));
    if (seen) scrollTo(view, here(seen.pos), seen.top);
    if (comes) view.focus();
    // A menu that closes gives the focus back to where it was opened.
    const frame = comes ? requestAnimationFrame(() => { if (!view.isDestroyed && !document.querySelector('dialog[open]')) view.focus(); }) : 0;
    const untap = followTaps(editor);
    tell(editor);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      untap();
      usual.off('update', heard);
      window.removeEventListener('pagehide', left);
      document.removeEventListener('visibilitychange', left);
      link.settle(view, true);
      tell(null);
      if (!usual.isDestroyed && host.isConnected) {
        const { pieces: now, markdown } = there();
        const mine = markdownOf(view.state.doc);
        const back = (pos: number) => toText(now, samePlace(mine, markdown, offsetOf(view.state.doc, pos)));
        const was = seenIn(view);
        const goes = view.hasFocus() || (KIND === 'desk' && !document.activeElement?.closest('input, textarea, [role="dialog"]'));
        delete host.dataset.source;
        const { tr } = usual.state;
        const size = tr.doc.content.size;
        const at = (pos: number) => tr.doc.resolve(Math.min(size, back(pos)));
        usual.view.dispatch(tr.setSelection(TextSelection.between(at(view.state.selection.anchor), at(view.state.selection.head))).setMeta('addToHistory', false));
        if (was) scrollTo(usual.view, at(was.pos).pos, was.top);
        if (goes) usual.view.focus();
      }
      editor.destroy();
    };
  // It is there for as long as it is shown, and hears of all else by itself.
  }, [usual, doc, lang]);

  return <div ref={place} className="ed-source" />;
}
