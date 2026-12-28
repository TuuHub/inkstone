// Chinese, Japanese and much else is typed as letters that become a word. While
// that goes on, whatever changes the lines around them makes the browser drop
// the word, so what others write is kept waiting for that moment.
// Whoever types fast begins the next word at once, and what the last one made
// Markdown of is seen to before that.

import { Extension } from '@tiptap/core';
import { Plugin, type TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

const LOOK_MS = 50;

export interface ComposingOptions {
  /** Called when a word is begun. Keep what others write waiting, and let go of it when what this gives back is called. */
  hold: (() => () => void) | null;
}

/**
 * Tiptap looks for Markdown a moment after a word is done, and only once. If the next one has begun by then it lets it be,
 * and a sign that has something behind it is never looked at again.
 */
function lateRules(): Plugin {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = (view: EditorView) => {
    for (const plugin of view.state.plugins) {
      const { $cursor } = view.state.selection as TextSelection;
      if (!$cursor) return;
      if ((plugin.spec as { isInputRules?: boolean }).isInputRules && plugin.props.handleTextInput?.call(plugin, view, $cursor.pos, $cursor.pos, '', () => view.state.tr)) return;
    }
  };
  return new Plugin({
    props: {
      handleDOMEvents: {
        compositionend: () => { clearTimeout(timer); timer = setTimeout(() => { timer = undefined; }); return false; },
        compositionstart: (view) => {
          if (timer === undefined) return false;
          clearTimeout(timer);
          timer = undefined;
          if (!view.composing) look(view);
          return false;
        },
      },
    },
    view: () => ({ destroy: () => clearTimeout(timer) }),
  });
}

export const Composing = Extension.create<ComposingOptions>({
  name: 'composing',
  addOptions: () => ({ hold: null }),
  addProseMirrorPlugins() {
    const { hold } = this.options;
    if (!hold) return [lateRules()];
    let end: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let quiet = 0;
    const stop = () => { clearInterval(timer); timer = undefined; end?.(); end = null; };
    return [lateRules(), new Plugin({
      props: {
        handleDOMEvents: {
          compositionstart: (view) => {
            quiet = 0;
            end ??= hold();
            // Not every keyboard says that it is done. The editor knows, and needs a moment to read the word.
            timer ??= setInterval(() => {
              quiet = view.composing ? 0 : quiet + 1;
              if (quiet > 1) stop();
            }, LOOK_MS);
            return false;
          },
        },
      },
      view: () => ({ destroy: stop }),
    })];
  },
});
