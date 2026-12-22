import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import type { DirectiveGrammar } from '../../shared/text/grammar.ts';
import { findProblems, type Finding } from '../../shared/text/problems.ts';

// Says what is wrong with a hand-written `[!…]` or `[^1]` where it is written.
// The paragraph the caret is in is left alone: half a directive is not a
// mistake yet, it is someone typing.

export const Lint = Extension.create<{ grammar: DirectiveGrammar }>({
  name: 'directiveLint',

  addOptions() {
    return { grammar: {} };
  },

  addProseMirrorPlugins() {
    const { grammar } = this.options;
    let last: { doc: ProseMirrorNode; found: Finding[] } | null = null;
    return [
      new Plugin({
        key: new PluginKey('directiveLint'),
        props: {
          decorations(state) {
            if (last?.doc !== state.doc) last = { doc: state.doc, found: findProblems(state.doc, grammar) };
            const { from: caretFrom, to: caretTo } = state.selection;
            const seen = new Set<number>();
            const decorations = last.found.flatMap(({ from, to, message }) => {
              if ((caretFrom >= from && caretTo <= to) || seen.has(from)) return [];
              seen.add(from);
              return [
                Decoration.node(from - 1, to + 1, { class: 'ed-lint', 'data-issue': message }),
                Decoration.inline(from, to, { class: 'ed-lint-text' }),
              ];
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
