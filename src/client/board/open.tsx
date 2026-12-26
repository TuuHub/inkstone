// Where a board opens from, and what it opens in. The board itself, which is large,
// is only loaded once somebody draws. It stands over the whole page and belongs to
// no text: whatever happens to the text underneath, what was drawn stays on it.

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { t } from '#core/shared/words.ts';
import { insertBlock } from '../editor/blocks.ts';
import { openText } from '../editor/here.ts';
import { isDrawing, isSameFile } from '../sync/files.ts';
import { late } from '../sync/renew.ts';
import { Button, say } from '../ui/ui.tsx';

export interface Drawing {
  /** The picture to change, or null for a new board. */
  src: string | null;
  /** Puts what was drawn into the text. Throws where it cannot, in words for whoever is there. */
  save: (picture: Blob, w: number, h: number) => Promise<void>;
}

/** With the board it is drawn on, asked for anew each time: what failed to load once may load the next time. */
let now: { drawing: Drawing; Board: ReturnType<typeof load> } | null = null;
const load = () => React.lazy(() => late(() => import('./Board.tsx')));
const listeners = new Set<() => void>();
function show(drawing: Drawing | null): void {
  now = drawing && { drawing, Board: load() };
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const openBoard = (drawing: Drawing): void => show(drawing);
const close = () => show(null);

// --- Into the text ------------------------------------------------------------------------

/** The text as it is open now, which need not be the editor that the board was opened from. */
function textOf(from: Editor, body: string | null): () => Editor {
  return () => {
    const here = openText();
    const editor = body && here?.body === body ? here.editor : from;
    if (editor.isDestroyed || !editor.isEditable) throw Object.assign(new Error(t('This text can no longer be written in')), { name: 'Said' });
    return editor;
  };
}
const bodyOf = (editor: Editor) => { const here = openText(); return here?.editor === editor ? here.body : null; };

/** The pictures of a text, the nearest to `at` first: others may have written above meanwhile. */
function figures(editor: Editor, at: number): { src: string; pos: number }[] {
  const found: { src: string; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'figure') found.push({ src: String(node.attrs.src), pos }); });
  return found.toSorted((a, b) => Math.abs(a.pos - at) - Math.abs(b.pos - at));
}

/** A picture that is in the text at `at`, on a board. `keep` is where the files of that text go. */
export function redraw(from: Editor, at: number, src: string, keep: (picture: Blob) => Promise<string>): void {
  const text = textOf(from, bodyOf(from));
  openBoard({
    src,
    save: async (picture, w, h) => {
      let [was, drawn] = [src, { picture, w, h }];
      // Its picture is not there any more: it may be this board, changed by somebody else.
      if (!figures(text(), at).some((one) => isSameFile(one.src, src))) {
        const { meanwhile } = await late(() => import('./meanwhile.ts'));
        const both = await meanwhile(src, picture, figures(text(), at).map((one) => one.src).filter(isDrawing));
        if (both) [was, drawn] = [both.src, both];
      }
      const next = { src: await keep(drawn.picture), w: drawn.w, h: drawn.h };
      const editor = text();
      const { doc, tr } = editor.state;
      const pos = figures(editor, at).find((one) => isSameFile(one.src, was))?.pos;
      if (pos !== undefined) {
        editor.view.dispatch(tr.setNodeMarkup(pos, undefined, { ...doc.nodeAt(pos)!.attrs, ...next }));
        if (was !== src) say(t('The board was changed meanwhile. Both changes are in it'));
      }
      else {
        // Somebody gave it another picture, or took it out. Nothing of theirs is written over.
        const place = doc.resolve(Math.min(at, doc.content.size));
        editor.view.dispatch(tr.insert(place.depth ? place.after(1) : place.pos, editor.schema.nodes.figure!.create({ ...next, alt: '' })));
        say(t('The picture was changed or removed meanwhile, so yours was put in beside it'));
      }
    },
  });
}

/** An empty board, whose picture goes where the caret is. */
export function drawNew(from: Editor, keep: (picture: Blob) => Promise<string>): void {
  const text = textOf(from, bodyOf(from));
  openBoard({
    src: null,
    save: async (picture, w, h) => {
      text();
      const src = await keep(picture);
      const editor = text();
      editor.chain().command(insertBlock(editor.schema.nodes.figure!.create({ src, w, h, alt: '' }))).command(({ tr }) => {
        // Writing goes on under it.
        const { $from } = tr.selection;
        if ($from.parent.type.name !== 'figure') return true;
        const after = $from.after();
        if (tr.doc.nodeAt(after)?.type.name !== 'paragraph') tr.insert(after, editor.schema.nodes.paragraph!.create());
        tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
        return true;
      }).run();
    },
  });
}

// --- The screen it stands on ----------------------------------------------------------------

const saves = (event: KeyboardEvent | React.KeyboardEvent) => (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's';

/** All of the window. No key pressed on it is heard by the app or by the text behind it. */
function Screen({ children }: { children: React.ReactNode }) {
  const screen = React.useRef<HTMLDialogElement>(null);
  React.useLayoutEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    // Not `showModal`: what Excalidraw hangs on the page itself, such as its own dialogs, would lie under that and be dead.
    const behind = document.querySelector<HTMLElement>('#root > .app, #root > .guest');
    behind?.setAttribute('inert', '');
    screen.current!.focus({ preventScroll: true });
    // A key that nothing has the focus for, after a button that went away.
    const stray = (event: KeyboardEvent) => {
      if (event.target !== document.body) return;
      event.stopPropagation();
      if (saves(event)) event.preventDefault();
      (screen.current?.querySelector<HTMLElement>('.excalidraw-container') ?? screen.current)?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', stray, true);
    return () => {
      window.removeEventListener('keydown', stray, true);
      behind?.removeAttribute('inert');
      was?.focus({ preventScroll: true });
      // Who draws a text can put back what was chosen in it.
      was?.dispatchEvent(new Event('givenback', { bubbles: true }));
    };
  }, []);
  return (
    // `open` alone says to the app that something is over it (shortcuts.ts, undo.ts).
    <dialog
      open
      ref={screen}
      tabIndex={-1}
      className="board-screen"
      aria-label={t('Board')}
      onKeyDown={(event) => { event.stopPropagation(); if (saves(event)) event.preventDefault(); }}
    >
      {children}
    </dialog>
  );
}

/** While there is no board: on its way, or not to be had. */
function Instead({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="board-head">
        <h2>{t('Board')}</h2>
        <Button kind="plain" className="board-close" onClick={close}>{t('Close')}</Button>
      </header>
      <div className="board-instead">{children}</div>
    </>
  );
}
const Coming = () => <Instead><span className="spinner" role="status" aria-label={t('Reading')} /></Instead>;

class Caught extends React.Component<{ children: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError = () => ({ bad: true });
  render() { return this.state.bad ? <Instead><p role="alert">{t('Cannot open the board')}</p></Instead> : this.props.children; }
}

/** The board that is open, if one is. */
export function Boards() {
  const board = React.useSyncExternalStore(subscribe, () => now, () => null);
  if (!board) return null;
  return createPortal(
    <Screen>
      <Caught>
        <React.Suspense fallback={<Coming />}>
          <board.Board drawing={board.drawing} onClose={close} />
        </React.Suspense>
      </Caught>
    </Screen>,
    document.body,
  );
}
