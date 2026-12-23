import { Extension } from '@tiptap/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';

import { asLast } from '../prefs.ts';
import { isShownFirst, openPost, router } from '../route.ts';
import { alignAt, setAlign } from './align.ts';
import { moveBlock } from './blocks.ts';

export interface KeysOptions {
  /** ⌘K. False hands the key back to the page, for its command menu. */
  onLink: () => boolean;
  /** The caret left through the top of the text. */
  onTop: () => void;
  /** ⌘S, though there is nothing to do. */
  onSave: () => void;
}

export const Keys = Extension.create<KeysOptions>({
  name: 'keys',
  priority: 900,

  addOptions() {
    return { onLink: () => false, onTop: () => undefined, onSave: () => undefined };
  },

  addKeyboardShortcuts() {
    return {
      'Alt-ArrowUp': () => this.editor.commands.command(moveBlock(-1)) || true,
      'Alt-ArrowDown': () => this.editor.commands.command(moveBlock(1)) || true,
      'Mod-Shift-9': () => this.editor.commands.toggleOrderedList(),
      'Mod-Shift-x': () => this.editor.commands.toggleStrike(),
      'Mod-Shift-\\': () => this.editor.commands.toggleCodeBlock(this.editor.isActive('codeBlock') ? undefined : asLast()),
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
    const { onLink, onTop } = this.options;
    return [
      new Plugin({
        props: {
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
              && selection.empty && selection.$from.index(0) === 0 && view.endOfTextblock('up')) {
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
