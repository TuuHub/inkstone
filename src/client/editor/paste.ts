import { Extension, InputRule, type Editor, type JSONContent } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { DOMSerializer, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { yUndoPluginKey } from '@tiptap/y-tiptap';

import { markOf, type DirectiveGrammar } from '#core/shared/text/grammar.ts';
import { LINED } from '#text/cards.ts';
import { isTex } from '#text/maths.ts';
import { settle, teachMarkdown } from '#text/markdown.ts';
import { parseMusicDirective, type SongSource } from '#text/songs.ts';
import { bring, settleHeadings } from '#import/bring.ts';
import { pairedNotes } from '#import/notes.ts';
import { settleOffice, takePasted } from '#import/office.ts';
import { leadsOn, sharedIn, type Player } from '#import/embeds.ts';
import { closeGaps } from '#import/settle.ts';
import { whileWide } from '#tiptap/cjk.ts';
import { kindOf, runs } from '#widgets/code.ts';
import { excerptIn, hostOf, quoted, type Excerpt } from '../outside/excerpt.ts';
import { plainAs } from '../outside/plain.ts';
import { settleMarkdown, shownAs } from '../outside/text.ts';
import { prefs } from '../prefs.ts';
import { insertBlock } from './blocks.ts';
import { takeBibtex } from './cite.ts';
import { pendingPaste } from './pending.ts';
import { putLink, type Target } from './posts.ts';
import { typstHere } from './typst.ts';

const MARKDOWN_SIGNS = [
  /^#{1,6}\s\S/mu,
  /^\s{0,3}(?:[-*+]|\d{1,3}[.)])\s+\S/mu,
  /^\s{0,3}>\s/mu,
  /^\s{0,3}(?:```|~~~)/mu,
  /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/mu,
  /\*\*[^*\s][^*]*\*\*/u,
  /(?<!`)`[^`\n]+`(?!`)/u,
  /(?:!\[[^\]\n]*|\[[^\]\n]+)\]\((?:https?:|\/|mailto:)[^)\s]+(?:\s+"[^"\n]*")?\)/u,
  /^\s*\[(?:!|\^)[^\]]+\]/mu,
  // Formulas, and what a paper written in LaTeX has.
  /^\s*(?:\$\$|\\\[|\\begin\{(?:equation|align|gather|multline))/mu,
  /(?<![\\$\w])\$[^\s$\d][^$\n]*\$(?![\w$])/u,
  /\\\([^\n]+\\\)/u,
  // The line under the names of a table's columns.
  /^\s*\|?[^\n|]+\|[^\n]*\n\s*\|?\s*:?-+:?\s*\|[\s|:-]*$/mu,
];
export const looksLikeMarkdown = (text: string) => MARKDOWN_SIGNS.some((sign) => sign.test(text));

/** HTML with structure of its own beats guessing; a code editor's coloured spans do not count. The words beside it do not say what is in Typst. */
const isRichHtml = (html: string) => /<(?:h[1-6]|ul|ol|li|strong|b|em|i|a|table|blockquote|img|figure|pre|iframe)\b|\bdata-typst=/iu.test(html);

/** What a Chinese keyboard sends for the signs a formula is written with. */
const SENT: Record<string, string> = { '……': '^', '——': '_', '（': '(', '）': ')', '【': '[', '】': ']', '「': '{', '」': '}', '『': '{', '』': '}', '、': '\\', '，': ',', '；': ';', '：': ':', '｜': '|', '《': '<', '》': '>' };
const plainSigns = (text: string) => text.replace(/……|——|[（）【】「」『』、，；：｜《》]/gu, (sign) => SENT[sign]!);

const isWide = () => prefs().wide;

const mathOf = (schema: Schema, said: string) => {
  const typst = prefs().maths === 'typst' && !/\\[a-z]/iu.test(said) ? typstHere() : null;
  return schema.nodes.math!.create(typst ? { tex: typst.texOf(said), typst: said } : { tex: said });
};

/** Ends a step in the history here, so that one undo gives back what came before. */
export const endStep = (view: EditorView) =>
  (yUndoPluginKey.getState(view.state) as { undoManager?: { stopCapturing: () => void } } | undefined)?.undoManager?.stopCapturing();

/** A list pasted into a list goes on there: in place of an empty item, or under one whose end the caret is at. */
function goOn(view: EditorView, { type, content = [] }: JSONContent): boolean {
  const { selection: { $from, empty }, schema, tr } = view.state;
  const item = $from.depth > 2 ? $from.node(-1) : null;
  if (!empty || !/^(?:bullet|ordered|task)List$/u.test(type ?? '') || !item || !/^(?:list|task)Item$/u.test(item.type.name) || item.childCount !== 1 || $from.parentOffset !== $from.parent.content.size) return false;
  const items = content.map((one) => {
    const { content: said, attrs } = schema.nodeFromJSON(one);
    return item.type.create(item.type.name === 'taskItem' ? { checked: Boolean(attrs.checked) } : null, said);
  });
  if (!items.every((one) => item.type.validContent(one.content))) return false;
  const from = $from.parent.content.size ? $from.after(-1) : $from.before(-1);
  tr.replaceWith(from, $from.after(-1), items);
  const end = from + items.reduce((size, { nodeSize }) => size + nodeSize, 0);
  view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(end - 1), -1)).setMeta('paste', true).scrollIntoView());
  return true;
}

/** A quote with where it is from under it. In two steps: one undo gives back what was pasted. */
function putExcerpt(editor: Editor, excerpt: Excerpt, text: string, faceOf: (address: string) => Promise<string | null>): void {
  const { view } = editor;
  endStep(view);
  const from = view.state.selection.from;
  view.dispatch(view.state.tr.insertText(text.trim()).setMeta('paste', true));
  endStep(view);
  const { tr, schema } = view.state;
  tr.delete(from, view.state.selection.from);
  const quote = schema.nodeFromJSON(quoted(excerpt));
  const { $from } = tr.selection;
  // In a quote that is there already it is only more of it.
  if ($from.depth > 1 && $from.node(-1).type === quote.type && !$from.parent.content.size) tr.replaceWith($from.before(), $from.after(), quote.content);
  else insertBlock(quote)({ tr, dispatch: () => undefined } as never);
  view.dispatch(tr.setMeta('paste', true).scrollIntoView());
  endStep(view);
  if (!excerpt.address || excerpt.title) return;
  const source = quote.lastChild!;
  const link = source.lastChild!;
  if (link.text !== hostOf(excerpt.address)) return;
  // A trailing paragraph may have been added after the quote.
  let start: number | null = null;
  tr.doc.descendants((node, pos) => {
    if (node === source) start = pos;
    return start === null && !node.isTextblock;
  });
  if (start === null || view.state.doc.nodeAt(start) !== source) return;
  void pendingPaste(editor, start, faceOf(excerpt.address), (at, title) => {
    const end = at + source.nodeSize - 1;
    endStep(view);
    view.dispatch(view.state.tr.replaceWith(end - link.nodeSize, end, schema.text(title, link.marks)));
    endStep(view);
  });
}

/** A block in place of a line that has only words in it. Whoever wrote on elsewhere stays there. */
function putOver(view: EditorView, before: number, block: ProseMirrorNode): void {
  const { tr, schema } = view.state;
  const line = tr.doc.nodeAt(before)!;
  const { from } = tr.selection;
  const isHere = from > before && from < before + line.nodeSize;
  tr.replaceWith(before, before + line.nodeSize, block);
  const after = before + block.nodeSize;
  if (!tr.doc.nodeAt(after)) tr.insert(after, schema.nodes.paragraph!.create());
  if (isHere) tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1)).scrollIntoView();
  endStep(view);
  view.dispatch(tr);
  endStep(view);
}

const linesOf = (node: ProseMirrorNode) => node.textBetween(0, node.content.size, '\n', '\n');

/** An address whose player has to be asked for. It is a link until then, and stays one when there is none. */
function putLater(editor: Editor, text: string, address: string, playerAt: (address: string) => Promise<Player | null>): void {
  const { view } = editor;
  const { schema, tr, selection } = view.state;
  const [before, after] = [text.slice(0, text.indexOf(address)), text.slice(text.indexOf(address) + address.length)];
  const words = (said: string) => said.split('\n').flatMap((line, index) => [...(index ? [schema.nodes.hardBreak!.create()] : []), ...(line ? [schema.text(line)] : [])]);
  endStep(view);
  view.dispatch(tr.insert(tr.selection.from, [...words(before), schema.text(address, [schema.marks.link!.create({ href: address })]), ...words(after)]).setMeta('paste', true).scrollIntoView());
  endStep(view);
  const pos = selection.$from.before();
  const line = tr.doc.nodeAt(pos);
  if (!line || view.state.doc.nodeAt(pos) !== line || linesOf(line) !== text) return;
  void pendingPaste(editor, pos, playerAt(address), (at, player) => {
    const here = view.state.doc.resolve(at);
    if (here.parent.canReplaceWith(here.index(), here.index() + 1, schema.nodes[player.type]!)) putOver(view, at, schema.nodeFromJSON(player));
  });
}

export const Paste = Extension.create<{ /** What a page elsewhere calls itself. */ faceOf: (address: string) => Promise<string | null>; /** What plays behind an address that does not say so itself. */ playerAt: (address: string) => Promise<Player | null>; sources: SongSource[]; takesSongs: () => boolean; grammar: () => DirectiveGrammar; /** Code for the widget that is about to be there. */ hand: (node: ProseMirrorNode, code: string) => void; /** The post of this library an address is of. */ leadsTo: (address: string) => Target | null; /** Keeps a picture that is on the clipboard and says where. Empty when there is no room for one. */ takePicture: (picture: Blob) => string }>({
  name: 'markdownPaste',
  // Before the link extension, which would take a bare address first.
  priority: 1100,

  addOptions() {
    return { sources: [], takesSongs: () => true, grammar: () => ({}), hand: () => undefined, leadsTo: () => null, takePicture: () => '', faceOf: async () => null, playerAt: async () => null };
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
      // `![what it shows](address)` alone on its line. The quotes around a caption are curly by then.
      new InputRule({
        find: /^[!！][[【]([^\]】\n]*)[\]】][(（](https?:\/\/[^\s)）]+|\/[^\s)）]+)(?:\s+["“]([^"“”]*)["”])?[)）]$/u,
        handler: ({ state, range, match }) => {
          if (/^！|^.【/u.test(match[0]) && !prefs().wide) return null;
          const { tr, schema } = state;
          tr.delete(range.from, range.to);
          insertBlock(schema.nodes.figure!.create({ src: match[2], alt: match[1] }, match[3] ? schema.text(match[3]) : null))({ tr, dispatch: () => undefined } as never);
        },
      }),
      // `$…$` at its second sign.
      new InputRule({
        // `US$` is money. Chinese and Japanese have no blank before a formula.
        find: /(?<![\\$\p{N}]|(?=[^\u2E80-\u9FFF\uF900-\uFAFF])\p{L})\$([^\s$](?:[^$]*[^\s$\\])?)\$$/u,
        handler: ({ state, range, match }) => {
          const said = match[1]!;
          if (!isTex(said, true)) return null;
          state.tr.replaceWith(range.from, range.to, mathOf(state.schema, said));
        },
      }),
      // `￥…￥`, as a Chinese keyboard has it. Nearly always that is money, so a formula it is only with nothing left open.
      whileWide(isWide, new InputRule({
        find: /(?<![\\￥¥\p{N}])[￥¥]([^\s￥¥](?:[^￥¥]*[^\s￥¥+\-*/=<>~])?)[￥¥]$/u,
        handler: ({ state, range, match }) => {
          const said = plainSigns(match[1]!);
          if (!isTex(said, true)) return null;
          state.tr.replaceWith(range.from, range.to, mathOf(state.schema, said));
        },
      })),
      // `【……1】` is `[^1]` there, and before a full-width colon at the beginning of its line it is the note.
      whileWide(isWide, new InputRule({
        find: /[【[](?:……|…|\^)([^\s…^【】[\]]{1,40})[】\]]$/u,
        handler: ({ state, range, match }) => { if (match[0].startsWith('[^') && match[0].endsWith(']')) return null; state.tr.insertText(`[^${match[1]!}]`, range.from, range.to); },
      })),
      whileWide(isWide, new InputRule({
        find: /^\[\^[^\]\s]+\]：$/u,
        handler: ({ state, range, match }) => { state.tr.insertText(`${match[0].slice(0, -1)}: `, range.from, range.to); },
      })),
      // `$$` alone on its line.
      new InputRule({
        find: /^(?:\$\$|[￥¥]{2})\s$/u,
        handler: ({ state, range, match }) => {
          if (!match[0].startsWith('$') && !prefs().wide) return null;
          const { tr } = state;
          tr.delete(range.from, range.to);
          insertBlock(state.schema.nodes.equation!.create())({ tr, dispatch: () => undefined } as never);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const { editor, options: { sources, takesSongs, grammar, hand, leadsTo, takePicture, faceOf, playerAt } } = this;
    /** What came along with the words, for the pictures in it. */
    let rtf = '';
    return [
      new Plugin({
        key: new PluginKey('markdownPaste'),
        props: {
          handleDOMEvents: { paste: (_view, event) => { rtf = event.clipboardData?.getData('text/rtf') ?? ''; return false; } },
          // A title there is a heading here: the post's own title stands above it.
          transformPastedHTML: (html, view) => {
            // From this editor: it is what it is.
            if (/data-pm-slice/u.test(html)) return html;
            const page = new DOMParser().parseFromString(html, 'text/html');
            takePasted(page.body, rtf, takePicture);
            rtf = '';
            settleOffice(page.body);
            // A note that comes along does not take the name of one that is here.
            pairedNotes(page.body, page, view.state.doc.textContent.matchAll(/\[\^([^\]]+)\]/gu).map(([, name]) => name!));
            bring(page.body, { mark: (address) => markOf(address, grammar()) });
            closeGaps(page.body);
            settleHeadings(page.body, page);
            return page.body.innerHTML;
          },
          handlePaste(view, event, slice) {
            const data = event.clipboardData;
            const text = data?.getData('text/plain') ?? '';
            const { selection } = view.state;
            // ⇧⌘V asks for the text as it is.
            const asIs = Boolean((view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey);
            // Only the words belong to this field. Leave a single rich line and links to
            // the normal inline paste handlers, but never send a block through insertContent.
            const { $from, $to } = selection;
            if ($from.sameParent($to) && LINED.has($from.parent.type.name)) {
              if (!text && data?.files.length) return false;
              const block = slice.content.firstChild;
              if (slice.content.childCount === 1 && block?.isTextblock && slice.openStart === 1 && slice.openEnd === 1 && !/[\r\n]/u.test(text)) {
                if (!asIs && !isRichHtml(data?.getData('text/html') ?? '') && editor.markdown && looksLikeMarkdown(text)) {
                  try {
                    const parts = editor.markdown.parse(text).content;
                    if (parts?.length === 1 && parts[0]?.type === 'paragraph' && parts[0].content?.every((part) => part.type === 'text')) {
                      return editor.commands.insertContent(parts[0].content);
                    }
                  } catch { return false; }
                }
                return false;
              }
              const words = text || slice.content.textBetween(0, slice.content.size, ' ');
              if (words) view.dispatch(view.state.tr.insertText(words.replace(/\s*[\r\n]+\s*/gu, ' ')).setMeta('paste', true).scrollIntoView());
              return true;
            }
            if (!text.trim() || asIs || selection.$from.parent.type.spec.code) return false;

            const code = runs(text);
            if (code) {
              // Two steps here too: one undo leaves it as code to be read.
              const { codeBlock, widget } = view.state.schema.nodes;
              const put = (node: ProseMirrorNode, over: boolean) => {
                const { tr } = view.state;
                if (over) tr.setSelection(TextSelection.create(tr.doc, tr.selection.$from.start(), tr.selection.$from.end())).deleteSelection().setBlockType(tr.selection.from, tr.selection.from, view.state.schema.nodes.paragraph!);
                insertBlock(node)({ tr, dispatch: () => undefined } as never);
                view.dispatch(tr.setMeta('paste', true).scrollIntoView());
                endStep(view);
              };
              endStep(view);
              put(codeBlock!.create({ language: kindOf(code) === 'jsx' ? 'jsx' : 'html' }, view.state.schema.text(code)), false);
              const created = widget!.create();
              hand(created, code);
              put(created, true);
              return true;
            }

            if (takeBibtex(editor, text)) return true;

            const post = selection.empty && selection.$from.parent.type.spec.marks !== '' ? leadsTo(text.trim()) : null;
            if (post) { putLink(editor, post); return true; }

            const excerpt = selection.empty ? excerptIn(text) : null;
            // An address in the middle of a line is meant as a link.
            if (excerpt && (excerpt.title || !selection.$from.parent.content.size)) { putExcerpt(editor, excerpt, text, faceOf); return true; }

            // The apps of NetEase and QQ Music copy a sentence with the address in it.
            const address = sharedIn(text) ?? text.trim();
            const shown = shownAs(address, grammar(), takesSongs());
            if (shown && selection.empty && selection.$from.parent.isTextblock && !selection.$from.parent.content.size) {
              // Two steps in the history: one undo gives the address back as text.
              endStep(view);
              view.dispatch(view.state.tr.insertText(text.trim()).setMeta('paste', true));
              endStep(view);
              const { tr } = view.state;
              const { $from } = tr.selection;
              tr.delete($from.start(), $from.end());
              const at = tr.selection.$from.before();
              insertBlock(view.state.schema.nodeFromJSON(shown))({ tr, dispatch: () => undefined } as never);
              const after = at + tr.doc.nodeAt(at)!.nodeSize;
              if (!tr.doc.nodeAt(after)) tr.insert(after, view.state.schema.nodes.paragraph!.create());
              tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1));
              view.dispatch(tr.scrollIntoView());
              endStep(view);
              return true;
            }

            if (selection.empty && $from.parent.type.name === 'paragraph' && !selection.$from.parent.content.size && selection.$from.parent.type.allowsMarkType(view.state.schema.marks.link!) && leadsOn(address)) {
              putLater(editor, text.trim().replace(/\r\n?/gu, '\n'), address, playerAt);
              return true;
            }

            if (isRichHtml(data?.getData('text/html') ?? '') || !editor.markdown) return false;
            const marked = looksLikeMarkdown(text);
            const plain = plainAs(text, !marked);
            if (!marked && !plain) return false;
            // In a table, rows go into the cells that are there.
            if (plain?.[0]!.type === 'table' && editor.isActive('table')) {
              const box = document.createElement('div');
              box.append(DOMSerializer.fromSchema(view.state.schema).serializeNode(view.state.schema.nodeFromJSON(plain[0])));
              return view.pasteHTML(box.innerHTML);
            }
            let content: JSONContent[];
            try {
              content = plain ?? settleMarkdown(settle(editor.markdown.parse(text).content ?? [], sources), view.state.schema, grammar(), takesSongs());
            } catch {
              return false;
            }
            if (!content.length) return true;
            if (content.length === 1 && goOn(view, content[0]!)) return true;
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
