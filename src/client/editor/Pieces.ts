// Blocks that are something of the site's own: a mark, a code block in one of
// its languages, a card there is no block for. Each shows as the site will show
// it. The source is there to edit while the caret is in it, with the result
// under it.

import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { checkDirective } from '../../shared/text/directives.ts';
import type { CodeRule, DirectiveGrammar } from '../../shared/text/grammar.ts';
import { changesShown } from './changes.ts';
import { cleanHtml } from './clean.ts';
import { PieceView } from './piece.ts';

export interface PieceOptions {
  /** Whether there is a site to ask. */
  on: boolean;
  lang: string;
  grammar: DirectiveGrammar;
  code: Record<string, CodeRule>;
}

interface Piece { id: number; from: number; to: number; node: ProseMirrorNode }
interface PiecesState { pieces: Piece[]; focused: boolean }

const bare = new WeakMap<ProseMirrorNode, boolean>();
/** A card of which nothing is left to see here once it is made safe. */
function isBare(node: ProseMirrorNode): boolean {
  let known = bare.get(node);
  if (known === undefined) {
    const box = document.createElement('div');
    box.innerHTML = cleanHtml(String(node.attrs.html));
    box.querySelectorAll('noscript').forEach((element) => element.remove());
    known = !box.textContent.trim() && !box.querySelector('img, video, audio, iframe, svg, canvas');
    bare.set(node, known);
  }
  return known;
}

function isPiece(node: ProseMirrorNode, { grammar, code }: PieceOptions): boolean {
  const type = node.type.name;
  if (type === 'codeBlock') return Object.hasOwn(code, String(node.attrs.language ?? '').toLowerCase());
  if (type === 'htmlBlock') return isBare(node);
  if (type !== 'paragraph' && type !== 'blockquote') return false;
  const first = type === 'paragraph' ? node : node.firstChild;
  if (!first?.isTextblock || !first.textContent.includes('[!')) return false;
  const check = checkDirective(first.textBetween(0, first.content.size, undefined, '\n'), grammar);
  // A mark that opens a line belongs to the quote it is in.
  return check.status === 'ok' && !grammar[check.directive.name]?.moves
    && (grammar[check.directive.name]?.kind === 'inline') === (type === 'blockquote');
}

const key = new PluginKey<PiecesState>('pieces');

let count = 0;
function findPieces(doc: ProseMirrorNode, before: Piece[], options: PieceOptions): Piece[] {
  const found: Omit<Piece, 'id'>[] = [];
  doc.forEach((node, from) => { if (isPiece(node, options)) found.push({ from, to: from + node.nodeSize, node }); });
  // The same piece keeps its view: by where it is now, or by what it says.
  const left = new Set(before);
  const take = (test: (piece: Piece) => boolean) => {
    for (const piece of left) if (test(piece)) { left.delete(piece); return piece.id; }
    return null;
  };
  const ids = found.map(({ from, node }) => take((piece) => piece.from === from && piece.node.type === node.type));
  return found.map((piece, index) => ({ ...piece, id: ids[index] ?? take((old) => old.node.eq(piece.node)) ?? (count += 1) }));
}

export const Pieces = Extension.create<PieceOptions>({
  name: 'pieces',

  addOptions() {
    return { on: false, lang: '', grammar: {}, code: {} };
  },

  addProseMirrorPlugins() {
    const { options, editor } = this;
    if (!options.on) return [];
    const views = new Map<number, PieceView>();
    const isOpen = ({ focused }: PiecesState, { selection }: EditorState, piece: Piece) =>
      focused && editor.isEditable && selection.from < piece.to && selection.to > piece.from;

    const draw = (view: EditorView, id: number) => {
      const known = views.get(id);
      if (known) return known.dom;
      const made = new PieceView(options.lang);
      views.set(id, made);
      made.dom.addEventListener('mousedown', (event) => {
        event.preventDefault();
        const piece = key.getState(view.state)?.pieces.find((one) => one.id === id);
        if (!piece || !editor.isEditable) return;
        const { doc, tr } = view.state;
        const code = Boolean(piece.node.type.spec.code);
        const at = code ? made.find(event, piece.node.textContent) : null;
        view.dispatch(tr.setSelection(piece.node.isAtom ? NodeSelection.create(doc, piece.from)
          : Selection.near(doc.resolve(code ? piece.from + 1 + (at ?? 0) : piece.to - 1), code ? 1 : -1)));
        view.focus();
      });
      return made.dom;
    };

    return [
      new Plugin<PiecesState>({
        key,
        state: {
          init: (_, { doc }) => ({ pieces: findPieces(doc, [], options), focused: false }),
          apply(tr, state) {
            const focused = (tr.getMeta(key) as { focused: boolean } | undefined)?.focused ?? state.focused;
            if (!tr.docChanged) return focused === state.focused ? state : { ...state, focused };
            const moved = state.pieces.map((piece) => ({ ...piece, from: tr.mapping.map(piece.from) }));
            return { focused, pieces: findPieces(tr.doc, moved, options) };
          },
        },
        view: (view) => {
          const settle = () => {
            const pieces = changesShown(view.state) ? [] : key.getState(view.state)?.pieces ?? [];
            for (const { id, node } of pieces) views.get(id)?.show(node.toJSON() as object);
            for (const [id, piece] of views) if (!pieces.some((one) => one.id === id)) { piece.destroy(); views.delete(id); }
          };
          settle();
          return {
            update: (_, before) => { if (before.doc !== view.state.doc || changesShown(before) !== changesShown(view.state)) settle(); },
            destroy: () => { for (const piece of views.values()) piece.destroy(); views.clear(); },
          };
        },
        props: {
          decorations(state) {
            const now = key.getState(state);
            if (!now?.pieces.length || changesShown(state)) return null;
            return DecorationSet.create(state.doc, now.pieces.flatMap((piece) => [
              Decoration.node(piece.from, piece.to, { class: isOpen(now, state, piece) ? 'ed-source-open' : 'ed-source' }),
              Decoration.widget(piece.to, (view) => draw(view, piece.id), { key: `piece-${piece.id}`, side: -1, ignoreSelection: true, stopEvent: () => true }),
            ]));
          },
          handleDOMEvents: {
            focus(view) {
              view.dispatch(view.state.tr.setMeta(key, { focused: true }).setMeta('addToHistory', false));
              return false;
            },
            blur(view) {
              // Going to another window is not leaving the text.
              if (document.hasFocus()) view.dispatch(view.state.tr.setMeta(key, { focused: false }).setMeta('addToHistory', false));
              return false;
            },
          },
          /** Escape closes the source again, and the caret goes on to the next line. */
          handleKeyDown(view, event) {
            if (event.key !== 'Escape' || view.composing) return false;
            const now = key.getState(view.state);
            const piece = now?.pieces.find((one) => isOpen(now, view.state, one));
            if (!piece) return false;
            const { tr, schema } = view.state;
            if (piece.to >= tr.doc.content.size) tr.insert(piece.to, schema.nodes.paragraph!.create());
            view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(piece.to), 1)).scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});
