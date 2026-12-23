// The carets of the others in the text, each with the name of whose it is, and
// what they have picked. Drawn over the text: the text itself holds none of it.

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { absolutePositionToRelativePosition, relativePositionToAbsolutePosition, ySyncPluginKey } from '@tiptap/y-tiptap';
import { fromBase64, toBase64 } from 'lib0/buffer';
import * as Y from 'yjs';

import type { Caret } from '#core/shared/protocol.ts';

export interface Shown { line: string; name: string; hue: number; caret: Caret; moves: number }
export interface CaretHost {
  list: () => Shown[];
  subscribe: (listener: () => void) => () => void;
  /** Where the caret is here, or nothing when the text is left. */
  move: (caret: Caret | undefined) => void;
}

const key = new PluginKey<DecorationSet>('carets');
interface Shared { doc: Y.Doc; type: Y.XmlFragment; binding?: { mapping: Parameters<typeof relativePositionToAbsolutePosition>[3] } }
const sharedOf = (state: EditorState) => ySyncPluginKey.getState(state) as Shared | undefined;

/** A place in the text that stays with the words around it, whoever writes before them. */
export function toPlace(state: EditorState, pos: number): string | null {
  const shared = sharedOf(state);
  if (!shared?.binding) return null;
  return toBase64(Y.encodeRelativePosition(absolutePositionToRelativePosition(pos, shared.type, shared.binding.mapping) as Y.RelativePosition));
}
/** Nothing where the words are gone, or for what is no place in this text. */
export function fromPlace(state: EditorState, place: string): number | null {
  const shared = sharedOf(state);
  if (!shared?.binding) return null;
  try { return relativePositionToAbsolutePosition(shared.doc, shared.type, Y.decodeRelativePosition(fromBase64(place)), shared.binding.mapping); } catch { return null; }
}

function caretOf(state: EditorState): Caret | undefined {
  const [anchor, head] = [toPlace(state, state.selection.anchor), toPlace(state, state.selection.head)];
  return anchor && head ? [anchor, head] : undefined;
}

function flag({ name, hue }: Shown): HTMLElement {
  const caret = document.createElement('span');
  caret.className = 'ed-caret';
  caret.style.setProperty('--hue', String(hue));
  caret.contentEditable = 'false';
  caret.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = name;
  caret.append(label);
  return caret;
}

function draw(state: EditorState, shown: Shown[]): DecorationSet {
  if (!shown.length) return DecorationSet.empty;
  const most = state.doc.content.size;
  const all = shown.flatMap((one) => {
    const [anchor, head] = one.caret.map((place) => fromPlace(state, place));
    if (anchor == null || head == null) return [];
    const [from, to, at] = [Math.min(anchor, head, most), Math.min(Math.max(anchor, head), most), Math.min(head, most)];
    return [
      // Moving makes it anew, which shows the name again for a moment.
      Decoration.widget(at, () => flag(one), { key: `${one.line}:${one.moves}`, side: 10, ignoreSelection: true }),
      ...(to > from ? [Decoration.inline(from, to, { class: 'ed-picked', style: `--hue: ${one.hue}` })] : []),
    ];
  });
  return DecorationSet.create(state.doc, all);
}

export const Carets = Extension.create<{ host: CaretHost | null }>({
  name: 'carets',
  addOptions: () => ({ host: null }),
  addProseMirrorPlugins() {
    const { host } = this.options;
    if (!host) return [];
    return [new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, set, _, now) => {
          const synced = tr.getMeta(ySyncPluginKey) as { isChangeOrigin?: boolean } | undefined;
          if (tr.getMeta(key) || synced?.isChangeOrigin) return draw(now, host.list());
          return tr.docChanged ? set.map(tr.mapping, tr.doc) : set;
        },
      },
      props: {
        decorations: (state) => key.getState(state),
        handleDOMEvents: {
          focus: (view) => { tell(view, host); return false; },
          blur: () => { host.move(undefined); return false; },
        },
      },
      view: (view) => {
        let waiting = 0;
        const again = () => {
          window.clearTimeout(waiting);
          // Not into words that are still being composed.
          waiting = window.setTimeout(() => {
            if (view.composing) return again();
            // An arrow key moves the caret on the page a moment before the editor hears of it. Drawing in between would put it back.
            (view as unknown as { domObserver: { flush: () => void } }).domObserver.flush();
            view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false));
          }, view.composing ? 300 : 0);
        };
        const off = host.subscribe(again);
        again();
        return {
          update: (_, before) => { if (!view.state.selection.eq(before.selection) || view.state.doc !== before.doc) tell(view, host); },
          destroy: () => { off(); window.clearTimeout(waiting); host.move(undefined); },
        };
      },
    })];
  },
});

function tell(view: EditorView, host: CaretHost): void {
  if (!view.hasFocus() || !view.editable) return;
  // The shared text is brought up to this change right after it.
  queueMicrotask(() => { if (!view.isDestroyed) host.move(caretOf(view.state)); });
}
