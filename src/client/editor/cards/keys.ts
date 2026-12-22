// Enter and Backspace in the one line a card has, and at the end of a toggle.

import { Extension } from '@tiptap/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import { LINED } from '../../../shared/text/cards.ts';

export const CardKeys = Extension.create({
  name: 'cardKeys',
  priority: 950,

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || !$from.depth) return false;
        const paragraph = editor.schema.nodes.paragraph!;
        const goTo = (at: number) => editor.commands.command(({ tr, dispatch }) => {
          if (!dispatch) return true;
          const next = tr.doc.nodeAt(at);
          if (next?.type !== paragraph || next.content.size) tr.insert(at, paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView();
          return true;
        });
        if (LINED.has($from.parent.type.name)) return goTo($from.after());
        // An empty last line in a toggle is the way out of it.
        const box = $from.depth > 1 ? $from.node(-1) : null;
        if (box?.type.name !== 'toggle' || $from.parent.type !== paragraph || $from.parent.content.size || $from.indexAfter(-1) < box.childCount || box.childCount < 2) return false;
        const after = $from.after(-1) - $from.parent.nodeSize;
        return editor.chain().deleteRange({ from: $from.before(), to: $from.after() }).command(({ tr }) => {
          tr.insert(after, paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
          return true;
        }).run();
      },
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        const { name } = $from.parent.type;
        if (!empty || $from.parentOffset > 0 || !LINED.has(name)) return false;
        // These are their words, so without the box they are a line of text.
        if (name === 'callout' || name === 'button') return editor.commands.setNode('paragraph');
        return editor.commands.setNodeSelection($from.before());
      },
    };
  },

  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        // Tells the card that the caret is in its line.
        decorations({ doc, selection: { $from, empty } }) {
          return empty && LINED.has($from.parent.type.name) ? DecorationSet.create(doc, [Decoration.node($from.before(), $from.after(), { class: 'ed-here' })]) : null;
        },
      },
    })];
  },
});
