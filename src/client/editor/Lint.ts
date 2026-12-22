import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import type { DirectiveGrammar } from '../../shared/text/grammar.ts';
import { findProblems, type Finding } from '../../shared/text/problems.ts';

// Says what is wrong with a hand-written `[!…]` or `[^1]` where it is written.
// The paragraph the caret is in is left alone: half a directive is not a
// mistake yet, it is someone typing. Footnotes that are right look like ones.

const NOTE = /^\s*\[\^[^\]\r\n]+\]:/u;
const REFERENCE = /\[\^[^\]\r\n]+\]/gu;

function footnotes(doc: ProseMirrorNode): Decoration[] {
  const marks: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    if (!text.includes('[^')) return false;
    const label = text.match(NOTE)?.[0].length ?? 0;
    if (label) {
      marks.push(Decoration.node(pos, pos + node.nodeSize, { class: 'ed-note' }));
      marks.push(Decoration.inline(pos + 1, pos + 1 + label, { class: 'ed-note-label' }));
    }
    for (const match of text.matchAll(REFERENCE)) {
      if (match.index >= label) marks.push(Decoration.inline(pos + 1 + match.index, pos + 1 + match.index + match[0].length, { class: 'ed-reference' }));
    }
    return false;
  });
  return marks;
}

export const Lint = Extension.create<{ grammar: () => DirectiveGrammar }>({
  name: 'directiveLint',

  addOptions() {
    return { grammar: () => ({}) };
  },

  addProseMirrorPlugins() {
    const { grammar } = this.options;
    let last: { doc: ProseMirrorNode; rules: DirectiveGrammar; found: Finding[]; notes: Decoration[] } | null = null;
    return [
      new Plugin({
        key: new PluginKey('directiveLint'),
        props: {
          decorations(state) {
            const rules = grammar();
            if (last?.doc !== state.doc || last.rules !== rules) last = { doc: state.doc, rules, found: findProblems(state.doc, rules), notes: footnotes(state.doc) };
            const { from: caretFrom, to: caretTo } = state.selection;
            const seen = new Set<number>();
            const decorations = last.found.flatMap(({ from, to, message, shown }) => {
              if (shown || (caretFrom >= from && caretTo <= to) || seen.has(from)) return [];
              seen.add(from);
              return [
                Decoration.node(from - 1, to + 1, { class: 'ed-lint', 'data-issue': message }),
                Decoration.inline(from, to, { class: 'ed-lint-text' }),
              ];
            });
            return DecorationSet.create(state.doc, [...last.notes, ...decorations]);
          },
        },
      }),
    ];
  },
});
