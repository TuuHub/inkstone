import { Extension, type Editor } from '@tiptap/core';
import type { ResolvedPos } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import type { TextKeyName } from '#core/shared/keys.ts';
import { moveSentence } from '#tiptap/sentences.ts';
import { asLast } from '../prefs.ts';
import { isShownFirst, openPost, router } from '../route.ts';
import { handOn, meantInText } from '../shortcuts.ts';
import { alignAt, setAlign } from './align.ts';
import { addAlternative } from './asides.ts';
import { moveBlock } from './blocks.ts';

export interface KeysOptions {
  /** What is said of the words that are chosen, beside them. */
  onRemark: () => void;
  /** ⌘K. False hands the key back to the page, for its command menu. */
  onLink: () => boolean;
  /** The caret left through the top of the text. */
  onTop: () => void;
  /** ⌘S, though there is nothing to do. */
  onSave: () => void;
}

const heading = (level: 2 | 3 | 4) => (editor: Editor) => editor.commands.toggleHeading({ level });
const makesCode = (editor: Editor) => editor.commands.toggleCodeBlock(editor.isActive('codeBlock') ? undefined : asLast());
const langOf = ({ view }: Editor) => view.dom.lang || 'en';
/** A sentence that is chosen whole goes past the next one, anything else goes with its block. */
const move = (direction: -1 | 1) => (editor: Editor) => editor.commands.command(moveSentence(direction, langOf(editor))) || editor.commands.command(moveBlock(direction));
/** What each of them does here. By the usual keys the parts of the text do it themselves. */
const DOES: Record<Exclude<TextKeyName, 'link' | 'comment'>, (editor: Editor) => boolean> = {
  bold: (editor) => editor.commands.toggleBold(),
  italic: (editor) => editor.commands.toggleItalic(),
  underline: (editor) => editor.commands.toggleMark('underline'),
  highlight: (editor) => editor.commands.toggleMark('highlight'),
  strike: (editor) => editor.commands.toggleStrike(),
  inline: (editor) => editor.commands.toggleCode(),
  heading1: heading(2), heading2: heading(3), heading3: heading(4),
  bullets: (editor) => editor.commands.toggleBulletList(),
  numbers: (editor) => editor.commands.toggleOrderedList(),
  quote: (editor) => editor.commands.toggleBlockquote(),
  block: makesCode,
  raise: move(-1),
  lower: move(1),
  alternative: addAlternative,
};

/** Whether nothing stands above this line: in a list only its first item, in a table any cell of the first row. */
function isFirstLine($at: ResolvedPos): boolean {
  for (let depth = 0; depth < $at.depth; depth += 1) if ($at.node(depth).type.name !== 'tableRow' && $at.index(depth) > 0) return false;
  return true;
}

/** Where the text has the focus and the page's own caret is elsewhere, it goes back to where it was in the text. */
const caretBack = (view: EditorView): void => {
  if (view.hasFocus() && !view.dom.contains(view.dom.ownerDocument.getSelection()?.anchorNode ?? null)) view.focus();
};

export const Keys = Extension.create<KeysOptions>({
  name: 'keys',
  priority: 900,

  addOptions() {
    return { onRemark: () => undefined, onLink: () => false, onTop: () => undefined, onSave: () => undefined };
  },

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => DOES.raise(this.editor) || true,
      'Alt-ArrowDown': () => DOES.lower(this.editor) || true,
      'Mod-Shift-9': () => this.editor.commands.toggleOrderedList(),
      'Mod-Shift-x': () => this.editor.commands.toggleStrike(),
      'Mod-Shift-\\': () => makesCode(this.editor),
      // Everything is saved as it is typed; the key must not open the browser's dialog.
      'Mod-s': () => { this.options.onSave(); return true; },
      Backspace: () => {
        const { $from, empty } = this.editor.state.selection;
        if (!empty || $from.parentOffset > 0) return false;
        // One step at a time: a line goes back to the usual side, a heading becomes text, a quoted line leaves the quote.
        if (alignAt(this.editor.state) && !this.editor.isActive('table')) return setAlign(this.editor, null);
        if ($from.parent.type.name === 'heading') return this.editor.commands.setParagraph();
        if ($from.depth > 1 && $from.node(-1).type.name === 'blockquote' && $from.index(-1) === 0) {
          return this.editor.commands.lift('blockquote');
        }
        if ($from.depth === 1 && $from.index(0) === 0 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0) {
          this.options.onTop();
          return true;
        }
        return false;
      },
    };
  },

  addProseMirrorPlugins() {
    const { onLink, onRemark, onTop } = this.options;
    const { editor } = this;
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            // A dialog that closes gives the focus back, but not the caret, and ProseMirror (1.45) leaves it at that. A click has set it by then.
            focus(view) {
              setTimeout(() => { if (!view.isDestroyed) caretBack(view); });
              return false;
            },
            // Keys that were chosen anew, before any part of the text sees them.
            keydown(view, event) {
              // A browser that has much to do hands over what is typed before it gets to that, and it would go nowhere.
              caretBack(view);
              const meant = view.editable && !view.composing ? meantInText(event) : null;
              if (!meant) return false;
              if (meant === 'comment') onRemark();
              else if (meant === 'page' || (meant === 'link' && !onLink())) { handOn(event); return true; }
              else if (meant !== 'link') DOES[meant](editor);
              event.preventDefault();
              return true;
            },
          },
          handleKeyDown(view, event) {
            if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey) {
              if (!onLink()) return false;
              event.preventDefault();
              // The page listens for the same key.
              event.stopPropagation();
              return true;
            }
            const { selection } = view.state;
            if (event.key === 'ArrowUp' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey && !view.composing
              && selection.empty && isFirstLine(selection.$from) && view.endOfTextblock('up')) {
              onTop();
              return true;
            }
            return false;
          },
          // In code that is a line, as in any editor for it, and not all there is.
          handleTripleClick(view, pos, event) {
            const { doc, tr } = view.state;
            const $at = doc.resolve(pos);
            if (event.button !== 0 || $at.parent.type.name !== 'codeBlock') return false;
            const text = $at.parent.textContent;
            const from = $at.parentOffset ? text.lastIndexOf('\n', $at.parentOffset - 1) + 1 : 0;
            const end = text.indexOf('\n', $at.parentOffset);
            view.dispatch(tr.setSelection(TextSelection.create(doc, $at.start() + from, end < 0 ? $at.end() : $at.start() + end)).setMeta('pointer', true));
            return true;
          },
          handleClick(_view, _pos, event) {
            const link = (event.target as Element).closest?.('a[href]');
            // The post a demo begins with is there to be read as well.
            if (!link || !(event.metaKey || event.ctrlKey || isShownFirst(openPost()))) return false;
            const { href, origin, pathname } = link as HTMLAnchorElement;
            // Another text of this library opens here.
            if (origin === window.location.origin && pathname.startsWith('/p/')) void router.navigate({ to: pathname });
            else window.open(href, '_blank', 'noopener,noreferrer');
            return true;
          },
        },
      }),
    ];
  },
});

/** Escape, when nothing else wanted it: first what is selected is let go, then the text itself. */
export const Leave = Extension.create({
  name: 'leave',
  priority: 1,

  addKeyboardShortcuts() {
    return {
      Escape: () => {
        const { view, state } = this.editor;
        if (view.composing) return false;
        if (state.selection instanceof TextSelection && !state.selection.empty) view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, state.selection.head)));
        else view.dom.blur();
        return true;
      },
    };
  },
});
