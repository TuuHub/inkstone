// Enter and Backspace in the one line a card has, and at the end of a toggle.
// And letters while a card is chosen: they go under it, not in its place.

import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

import { LINED } from '#text/cards.ts';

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
        handleDOMEvents: {
          mousedown(view, event) {
            const { selection } = view.state;
            if (!view.editable || event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return false;
            if (!(selection instanceof NodeSelection) || !LINED.has(selection.node.type.name)) return false;
            if (!(event.target instanceof Element) || !event.target.closest('[data-node-view-content]')) return false;
            // A selected card is still draggable to ProseMirror. Start its text selection at the press.
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (at && at.pos > selection.from && at.pos < selection.to) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at.pos)));
            return false;
          },
        },
        handleKeyDown(view, event) {
          const { selection, schema, tr } = view.state;
          if (!(selection instanceof NodeSelection) || !selection.node.isBlock || !(selection.node.isAtom || selection.node.type.name === 'figure')) return false;
          // With a keyboard for Chinese the key is not known yet, only where it is.
          const writes = event.key.length === 1 || (event.key === 'Process' && /^(?:Key|Digit)/u.test(event.code));
          if (!view.editable || !writes || event.metaKey || (event.ctrlKey !== event.altKey)) return false;
          const paragraph = schema.nodes.paragraph!;
          const { $to, to } = selection;
          const next = $to.nodeAfter;
          if (next?.type !== paragraph || next.content.size) {
            if (!$to.parent.canReplaceWith($to.index(), $to.index(), paragraph)) return false;
            tr.insert(to, paragraph.create());
          }
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, to + 1)).scrollIntoView());
          return false;
        },
        // Tells the card that the caret is in its line.
        decorations({ doc, selection: { $from, empty } }) {
          return empty && LINED.has($from.parent.type.name) ? DecorationSet.create(doc, [Decoration.node($from.before(), $from.after(), { class: 'ed-inside' })]) : null;
        },
      },
    })];
  },
});
