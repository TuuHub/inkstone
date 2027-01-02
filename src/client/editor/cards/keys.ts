// Enter and Backspace in the one line a card has, and at the end of a toggle.
// And letters while a card is chosen: they go under it, not in its place.

import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { LINED } from '#text/cards.ts';

/** A keyboard, an input method or a direct text insertion may be the first to speak. */
function writeBelow(view: EditorView): void {
  const { selection, schema } = view.state;
  if (!view.editable || !(selection instanceof NodeSelection) || !selection.node.isBlock) return;
  if (!selection.node.isAtom && !LINED.has(selection.node.type.name)) return;
  const { $to, to } = selection;
  const { tr } = view.state;
  const paragraph = schema.nodes.paragraph!;
  const next = $to.nodeAfter;
  if (next?.type !== paragraph || next.content.size) {
    if (!$to.parent.canReplaceWith($to.index(), $to.index(), paragraph)) return;
    tr.insert(to, paragraph.create());
  }
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, to + 1)).scrollIntoView());
}

export const CardKeys = Extension.create({
  name: 'cardKeys',
  priority: 950,

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, $to, empty } = editor.state.selection;
        if (!$from.depth || !$from.sameParent($to)) return false;
        const paragraph = editor.schema.nodes.paragraph!;
        const goTo = (at: number) => editor.commands.command(({ tr, dispatch }) => {
          if (!dispatch) return true;
          const next = tr.doc.nodeAt(at);
          if (next?.type !== paragraph || next.content.size) tr.insert(at, paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView();
          return true;
        });
        if (LINED.has($from.parent.type.name)) return goTo($from.after());
        if (!empty) return false;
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
        if (name === 'callout' || name === 'button') return editor.chain().setMeta('wholeCard', true).setNode('paragraph').run();
        return editor.commands.setNodeSelection($from.before());
      },
    };
  },

  addProseMirrorPlugins() {
    let composingAt: number | null = null;
    return [new Plugin({
      // A caption is a textblock to ProseMirror. A block command must not turn its owner
      // into a heading, wrap it in a list or split it into two copies of the same picture.
      filterTransaction(tr, state) {
        if (!tr.docChanged || tr.getMeta(ySyncPluginKey) || tr.getMeta('wholeCard') || tr.getMeta('preventUpdate') !== undefined) return true;
        const { $from, $to } = state.selection;
        if (!$from.sameParent($to) || !LINED.has($from.parent.type.name)) return true;
        const start = tr.doc.resolve(tr.mapping.map($from.start(), -1));
        const end = tr.mapping.map($from.end(), 1);
        return start.depth === $from.depth && start.parent.type === $from.parent.type && start.end() === end;
      },
      props: {
        handleDOMEvents: {
          compositionstart(view) {
            const before = view.state.selection;
            writeBelow(view);
            composingAt = before !== view.state.selection ? view.state.selection.from : null;
            return false;
          },
          compositionend() { composingAt = null; return false; },
          input(view, event) {
            if (composingAt === null) return false;
            const start = composingAt;
            composingAt = null;
            // Moving off a selected card can leave the browser's composition range behind.
            // The first syllable in the new paragraph is still for the IME to replace.
            const { selection: { $from }, doc } = view.state;
            if (event.inputType === 'insertCompositionText' && event.data && $from.start() === start && $from.parent.textContent === event.data) {
              view.dispatch(view.state.tr.setSelection(TextSelection.create(doc, start, $from.end())));
            }
            return false;
          },
          beforeinput(view, event) {
            if (event.inputType !== 'insertText' && event.inputType !== 'insertCompositionText') return false;
            const before = view.state.selection;
            writeBelow(view);
            // WebKit still replaces the old target range after the selection has moved.
            if (before !== view.state.selection && event.inputType === 'insertText' && event.cancelable && event.data) {
              event.preventDefault();
              view.dispatch(view.state.tr.insertText(event.data).scrollIntoView());
              return true;
            }
            return false;
          },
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
          // With a keyboard for Chinese the key is not known yet, only where it is.
          const writes = event.key.length === 1 || (event.key === 'Process' && /^(?:Key|Digit)/u.test(event.code));
          if (writes && !event.metaKey && event.ctrlKey === event.altKey) writeBelow(view);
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
