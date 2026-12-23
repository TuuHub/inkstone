// Chinese, Japanese and much else is typed as letters that become a word. While
// that goes on, whatever changes the lines around them makes the browser drop
// the word, so what others write is kept waiting for that moment.

import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';

const LOOK_MS = 50;

export interface ComposingOptions {
  /** Called when a word is begun. Keep what others write waiting, and let go of it when what this gives back is called. */
  hold: (() => () => void) | null;
}

export const Composing = Extension.create<ComposingOptions>({
  name: 'composing',
  addOptions: () => ({ hold: null }),
  addProseMirrorPlugins() {
    const { hold } = this.options;
    if (!hold) return [];
    let end: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let quiet = 0;
    const stop = () => { clearInterval(timer); timer = undefined; end?.(); end = null; };
    return [new Plugin({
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
