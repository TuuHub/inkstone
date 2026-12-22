import { Extension, InputRule, type JSONContent } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { yUndoPluginKey } from '@tiptap/y-tiptap';

import { settle, teachMarkdown } from '../../shared/text/markdown.ts';
import { musicFromAddress, parseMusicDirective, type SongSource } from '../../shared/text/music-input.ts';
import { insertBlock } from './blocks.ts';

const MARKDOWN_SIGNS = [
  /^#{1,6}\s\S/mu,
  /^\s{0,3}(?:[-*+]|\d{1,3}[.)])\s+\S/mu,
  /^\s{0,3}>\s/mu,
  /^\s{0,3}(?:```|~~~)/mu,
  /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/mu,
  /\*\*[^*\s][^*]*\*\*/u,
  /(?<!`)`[^`\n]+`(?!`)/u,
  /\[[^\]\n]+\]\((?:https?:|\/|mailto:)[^)\s]+\)/u,
  /^\s*\[(?:!|\^)[^\]]+\]/mu,
];
export const looksLikeMarkdown = (text: string) => MARKDOWN_SIGNS.some((sign) => sign.test(text));

/** HTML with structure of its own beats guessing; a code editor's coloured spans do not count. */
const isRichHtml = (html: string) => /<(?:h[1-6]|ul|ol|li|strong|b|em|i|a|table|blockquote|img|figure|pre|iframe)\b/iu.test(html);

/** Ends a step in the history here, so that one undo gives back what came before. */
export const endStep = (view: EditorView) =>
  (yUndoPluginKey.getState(view.state) as { undoManager?: { stopCapturing: () => void } } | undefined)?.undoManager?.stopCapturing();

export const Paste = Extension.create<{ sources: SongSource[]; takesSongs: () => boolean }>({
  name: 'markdownPaste',
  // Before the link extension, which would take a bare address first.
  priority: 1100,

  addOptions() {
    return { sources: [], takesSongs: () => true };
  },

  onCreate() {
    if (this.editor.markdown) teachMarkdown(this.editor.markdown.instance);
  },

  addInputRules() {
    const { sources } = this.options;
    return [
      // A whole `[!music …]` becomes the song at its closing bracket.
      new InputRule({
        find: /^\[!music\s[^\]]*\]$/iu,
        handler: ({ state, range, match }) => {
          const ref = parseMusicDirective(match[0], sources);
          if (!ref) return null;
          const { tr } = state;
          tr.delete(range.from, range.to);
          insertBlock(state.schema.nodes.music!.create(ref))({ tr, dispatch: () => undefined } as never);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const { editor, options: { sources, takesSongs } } = this;
    return [
      new Plugin({
        key: new PluginKey('markdownPaste'),
        props: {
          // A title there is a heading here: the post's own title stands above it.
          transformPastedHTML: (html) => html.replace(/(<\/?)h1(?=[\s>])/giu, '$1h2').replace(/(<\/?)h[56](?=[\s>])/giu, '$1h4'),
          handlePaste(view, event) {
            const data = event.clipboardData;
            const text = data?.getData('text/plain') ?? '';
            const { selection } = view.state;
            // ⇧⌘V asks for the text as it is.
            const asIs = Boolean((view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey);
            if (!text.trim() || asIs || selection.$from.parent.type.spec.code) return false;

            const song = takesSongs() ? musicFromAddress(text) : null;
            if (song && selection.empty && selection.$from.parent.isTextblock && !selection.$from.parent.content.size) {
              // Two steps in the history: one undo gives the address back as text.
              endStep(view);
              view.dispatch(view.state.tr.insertText(text.trim()).setMeta('paste', true));
              endStep(view);
              const { tr } = view.state;
              const { $from } = tr.selection;
              tr.delete($from.start(), $from.end());
              insertBlock(view.state.schema.nodes.music!.create(song))({ tr, dispatch: () => undefined } as never);
              tr.setSelection(TextSelection.near(tr.doc.resolve(tr.selection.to), 1));
              view.dispatch(tr.scrollIntoView());
              endStep(view);
              return true;
            }

            if (isRichHtml(data?.getData('text/html') ?? '') || !looksLikeMarkdown(text) || !editor.markdown) return false;
            let content: JSONContent[];
            try {
              content = settle(editor.markdown.parse(text).content ?? [], sources);
            } catch {
              return false;
            }
            if (!content.length) return true;
            const inline = content.length === 1 && content[0]!.type === 'paragraph';
            return editor.chain()
              .insertContent(inline ? content[0]!.content ?? [] : content)
              .setMeta('paste', true)
              .scrollIntoView()
              .run();
          },
        },
      }),
    ];
  },
});
