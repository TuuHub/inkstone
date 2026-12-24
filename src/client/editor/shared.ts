// The text as everybody who writes in it shares it, in the editor.

import { Collaboration } from '@tiptap/extension-collaboration';
import { ySyncPluginKey } from '@tiptap/y-tiptap';

/**
 * Builds the text once. Tiptap adds a plugin of its own when the editor comes onto the page, every plugin starts over
 * then, and this one would build the whole text again. ProseMirror finds the new blocks equal to those it shows and
 * keeps showing the old ones, but at the next change it knows none of them: it takes blocks that are alike for one
 * another and draws others anew, and what somebody was asked in one of them loses its place.
 */
export const Shared = Collaboration.extend({
  addProseMirrorPlugins() {
    const { editor, options } = this;
    let isBuilt = false;
    // Whoever hands over what is built already has to build it.
    options.ySyncOptions = { ...options.ySyncOptions, mapping: new Map() };
    options.onFirstRender = () => {
      if (isBuilt) return;
      isBuilt = true;
      ySyncPluginKey.getState(editor.state)!.binding._forceRerender();
    };
    return this.parent?.() ?? [];
  },
});
