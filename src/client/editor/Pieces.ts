// Blocks that are something of their own: a mark, a code block in one of the
// languages for them, a quote that begins with a name, a card there is no block
// for. Each shows as readers will see it. The source is there to edit while the
// caret is in it, with the result under it; one with fields has a form instead.

import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { blockIn, drawFound } from '#core/shared/blocks/draw.ts';
import { pairsIn } from '#text/directives.ts';
import { checkDirective } from '#core/shared/text/directives.ts';
import { changesShown, editedIn } from '#tiptap/index.ts';
import { rise } from '../keyboard.ts';
import { cleanHtml } from './clean.ts';
import type { EditorHost } from './host.ts';
import { PieceView, type Drawing } from './piece.ts';

export interface PieceHost extends EditorHost {
  /** What the site this goes to draws in a way of its own. */
  draws: ReadonlySet<string>;
}
export interface PieceOptions {
  lang: string;
  host: () => PieceHost | null;
}

interface Piece {
  id: number;
  from: number;
  to: number;
  node: ProseMirrorNode;
  name: string;
  /** Asks the site how it looks. */
  asks: boolean;
}
interface PiecesState {
  pieces: Piece[];
  focused: boolean;
  /** Where the block is whose form is open. */
  asking: number | null;
}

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

const wordsOf = (node: ProseMirrorNode) => node.textBetween(0, node.content.size, undefined, '\n');
const nameOf = (text: string) => text.match(/^\s*\[!([a-z][a-z0-9-]*)/iu)?.[1]?.toLowerCase() ?? null;

type Way = Pick<Piece, 'name' | 'asks'>;
/** What a block of the text is drawn as, if it is something of its own. */
export function wayOf(node: ProseMirrorNode, host: PieceHost, asked = false): Way | null {
  const { grammar, code, blocks: { all, theirs }, previews, draws } = host;
  const type = node.type.name;
  const way = (name: string): Way | null => {
    const asks = previews && (theirs.has(name) || draws.has(name));
    return asks || all.has(name) ? { name, asks } : null;
  };
  if (type === 'codeBlock') {
    const name = String(node.attrs.language ?? '').toLowerCase();
    return Object.hasOwn(code, name) ? way(name) : null;
  }
  if (type === 'htmlBlock') return previews && isBare(node) ? { name: '', asks: true } : null;
  if (type !== 'paragraph' && type !== 'blockquote') return null;
  const first = type === 'paragraph' ? node : node.firstChild;
  if (!first?.isTextblock || !first.textContent.includes('[!')) return null;
  const text = wordsOf(first);
  const check = checkDirective(text, grammar);
  if (check.status !== 'ok') {
    // Half filled in is still itself while somebody fills it in.
    const name = asked && type === 'paragraph' ? nameOf(text) : null;
    return name && all.get(name)?.form === 'mark' ? { name, asks: false } : null;
  }
  // A mark that opens a line belongs to the quote it is in.
  const rule = grammar[check.directive.name];
  return !rule?.moves && (rule?.kind === 'inline') === (type === 'blockquote') ? way(check.directive.name) : null;
}

const key = new PluginKey<PiecesState>('pieces');

/** Those that are drawn. Of one that was edited the source is shown, as the edits are in that. */
const seenIn = (state: EditorState): Piece[] => {
  const pieces = key.getState(state)?.pieces ?? [];
  return changesShown(state) ? pieces.filter(({ from, to }) => !editedIn(state, from, to)) : pieces;
};

let count = 0;
function findPieces(doc: ProseMirrorNode, before: Piece[], host: PieceHost | null, asking: number | null): Piece[] {
  if (!host) return [];
  const found: Omit<Piece, 'id'>[] = [];
  doc.descendants((node, from) => {
    if (!node.isBlock) return false;
    const way = wayOf(node, host, asking === from);
    if (way) found.push({ ...way, from, to: from + node.nodeSize, node });
    return !way && !node.isTextblock;
  });
  // The same piece keeps its view: by where it is now, or by what it says.
  const left = new Set(before);
  const take = (test: (piece: Piece) => boolean) => {
    for (const piece of left) if (test(piece)) { left.delete(piece); return piece.id; }
    return null;
  };
  const ids = found.map(({ from, node }) => take((piece) => piece.from === from && piece.node.type === node.type));
  return found.map((piece, index) => ({ ...piece, id: ids[index] ?? take((old) => old.node.eq(piece.node)) ?? (count += 1) }));
}

/** What Inkstone makes of a piece by itself. One with nothing filled in yet is only its name. */
export function drawn({ node, name }: Pick<Piece, 'node' | 'name'>, { blocks, markup }: EditorHost): Drawing | null {
  const block = blocks.all.get(name);
  if (!block) return null;
  const css = new Map<string, string>();
  const found = blockIn(node.toJSON(), blocks) ?? { name, given: pairsIn(wordsOf(node)) };
  const own = drawFound(found, blocks, { markup, css, clean: (html) => cleanHtml(html, true) });
  return { ...own, css: [...css.values()].join(''), name: block.label || name, isBlank: block.form === 'mark' && block.fields.length > 0 && !Object.values(found.given).some(Boolean) };
}

// --- The form of one ------------------------------------------------------------------

type Meta = { focused?: boolean; asking?: number | null; again?: true };
export const PIECES = key;
/** Set on a transaction: opens the form of the block at this place in the new text, or closes it. */
export const asking = (at: number | null): Meta => ({ asking: at });
const views = new WeakMap<EditorView, Map<number, PieceView>>();

export interface Asked { id: number; from: number; name: string; text: string }
export function askedIn(state: EditorState): Asked | null {
  const now = key.getState(state);
  const piece = now && now.asking !== null ? now.pieces.find(({ from }) => from === now.asking) : null;
  return piece ? { id: piece.id, from: piece.from, name: piece.name, text: wordsOf(piece.node) } : null;
}
export const elementOf = (view: EditorView, id: number): HTMLElement | null => views.get(view)?.get(id)?.dom ?? null;
/** The kinds of blocks there are have changed. */
export const drawAgain = (editor: Editor) => { editor.view.dispatch(editor.state.tr.setMeta(key, { again: true } satisfies Meta).setMeta('addToHistory', false)); };

export const Pieces = Extension.create<PieceOptions>({
  name: 'pieces',

  addOptions() {
    return { lang: '', host: () => null };
  },

  addProseMirrorPlugins() {
    const { options: { lang, host }, editor } = this;
    const mine = new Map<number, PieceView>();
    // Nodes never change, so one that is still there needs no drawing again.
    const shown = new WeakMap<PieceView, { node: ProseMirrorNode; host: PieceHost; asks: boolean }>();
    const isOpen = ({ focused, asking: at }: PiecesState, { selection }: EditorState, piece: Piece) =>
      focused && at !== piece.from && editor.isEditable && selection.from < piece.to && selection.to > piece.from;

    const draw = (view: EditorView, id: number) => {
      const known = mine.get(id);
      if (known) return known.dom;
      const made = new PieceView(lang);
      mine.set(id, made);
      const now = () => key.getState(view.state)?.pieces.find((one) => one.id === id);
      // Its words are for reading, not for picking apart: what it says is in its form.
      const hasForm = ({ name }: Piece) => { const block = host()?.blocks.all.get(name); return block?.form === 'mark' && block.fields.length > 0; };
      /** Its source, with the caret where the pointer is. */
      const open = ({ node, from, to }: Piece, pointer: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
        const at = node.type.spec.code ? from + 1 + (made.find(pointer, node.textContent) ?? 0) : to - 1;
        return () => {
          const { doc, tr } = view.state;
          view.dispatch(tr.setSelection(node.isAtom ? NodeSelection.create(doc, from) : Selection.near(doc.resolve(at), node.type.spec.code ? 1 : -1)));
          view.focus();
        };
      };
      made.dom.addEventListener('mousedown', (event) => {
        event.preventDefault();
        const piece = now();
        if (!piece || !editor.isEditable) return;
        if (!hasForm(piece)) return open(piece, event)();
        const { asking: at } = key.getState(view.state)!;
        view.dispatch(view.state.tr.setMeta(key, asking(at === piece.from ? null : piece.from)).setMeta('addToHistory', false));
      });
      made.dom.addEventListener('touchend', (event) => {
        const piece = now();
        if (piece && editor.isEditable && !hasForm(piece)) rise(event, view.dom, made.dom.getBoundingClientRect(), open(piece, event.changedTouches[0]!));
      }, { passive: false });
      return made.dom;
    };

    return [
      new Plugin<PiecesState>({
        key,
        state: {
          init: (_, { doc }) => ({ pieces: findPieces(doc, [], host(), null), focused: false, asking: null }),
          apply(tr, state) {
            const meta = (tr.getMeta(key) ?? {}) as Meta;
            const focused = meta.focused ?? state.focused;
            const place = state.asking === null ? null : tr.mapping.mapResult(state.asking, 1);
            const at = meta.asking === undefined ? (place && !place.deleted ? place.pos : null) : meta.asking;
            if (!tr.docChanged && !meta.again && at === state.asking) return focused === state.focused ? state : { ...state, focused };
            const moved = state.pieces.map((piece) => ({ ...piece, from: tr.mapping.map(piece.from) }));
            const pieces = findPieces(tr.doc, moved, host(), at);
            return { focused, pieces, asking: pieces.some(({ from }) => from === at) ? at : null };
          },
        },
        view: (view) => {
          views.set(view, mine);
          const settle = () => {
            const pieces = seenIn(view.state);
            const now = host();
            for (const piece of pieces) {
              const at = mine.get(piece.id);
              const last = at && shown.get(at);
              if (!at || !now || (last?.node === piece.node && last.host === now && last.asks === piece.asks)) continue;
              shown.set(at, { node: piece.node, host: now, asks: piece.asks });
              at.show(piece.node.toJSON() as object, piece.asks, drawn(piece, now));
            }
            for (const [id, piece] of mine) if (!pieces.some((one) => one.id === id)) { piece.destroy(); mine.delete(id); }
          };
          settle();
          return {
            update: (_, before) => {
              const [was, is] = [seenIn(before), seenIn(view.state)];
              if (was.length !== is.length || is.some((piece, index) => piece !== was[index])) settle();
            },
            // Also when another plugin joins, and then what is drawn stays in the text and has to go on listening.
            destroy: () => queueMicrotask(() => { if (!view.isDestroyed) return; for (const piece of mine.values()) piece.destroy(); mine.clear(); }),
          };
        },
        props: {
          decorations(state) {
            const now = key.getState(state);
            const pieces = seenIn(state);
            if (!now || !pieces.length) return null;
            return DecorationSet.create(state.doc, pieces.flatMap((piece) => [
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
