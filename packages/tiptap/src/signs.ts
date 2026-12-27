// The signs of Markdown come back where the caret is: in **bold** words the
// stars, in a link its address, beside a heading its number signs. They are
// letters again: one can be taken away or written, and the words follow.
//
// The text itself has none of them. They are drawn, so that a caret passing by
// changes nothing for others who write in the same text.

import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { caretIn, eraseSign, goTo, hasSigns, leadTo, signOf, signsAt, spansAt, writeSign, type Sign, type Span } from './spans.ts';

export interface MarkdownSignsOptions {
  /** Whether they do, which can change while somebody writes. Without them the first sign of a pair may still be written last. */
  enabled: () => boolean;
  /** What somebody wrote as an address, as one. Null where it is none. */
  address: (written: string) => string | null;
  /** What a screen reader calls the field for it. */
  addressLabel: () => string;
  /** How long the signs take to make room for themselves, and to give it back. The words beside them glide instead of jumping. Nothing moves for who asked for less motion. */
  glideMs: number;
}

/** `awake`: somebody has moved the caret here or written, since it is not enough that the text has the focus. */
interface State {
  awake: boolean; held: boolean; drawn: DecorationSet;
  /** Signs the caret has left, as long as they take to go. */
  going: DecorationSet;
  /** Both of them. */
  shown: DecorationSet;
  /** The link the caret is in was written just now: what somebody types does not shrink under their hands. */
  fresh: boolean;
}
type Drawn = { key?: string; signs?: Sign[] };
const EASE = 'cubic-bezier(0.25, 0.8, 0.35, 1)';
const isSame = (one: Sign, other: Sign) => one.opens === other.opens && one.text === other.text;
/** Whether these signs could stand there. */
const fit = (doc: Node, at: number, signs: Sign[]) => {
  if (at > doc.content.size) return false;
  const there = signsAt(doc.resolve(at));
  return signs.every((sign) => there.some((one) => isSame(one, sign)));
};
const inLink = (state: EditorState) => { const caret = caretIn(state); return caret !== null && spansAt(caret.$at).some(({ mark }) => mark.type.name === 'link'); };
const key = new PluginKey<State>('markdownSigns');
/** An address longer than that is cut in its middle, or the line around it would jump. */
const LONGEST = 24;
const short = (address: string) => (address.length > LONGEST ? `${address.slice(0, LONGEST / 2)}…${address.slice(1 - LONGEST / 2)}` : address);
/** How long a composed word may take to be read. */
const READ_MS = 60;

const make = (name: string, className: string, text = '') => Object.assign(document.createElement(name), { className, textContent: text });

export const MarkdownSigns = Extension.create<MarkdownSignsOptions>({
  name: 'markdownSigns',
  // Before a rule or a key of anybody else.
  priority: 950,

  addOptions: () => ({ enabled: () => true, address: (written) => written.trim() || null, addressLabel: () => 'Link address', glideMs: 130 }),

  addProseMirrorPlugins() {
    const { editor, options: { enabled, address: read, addressLabel, glideMs } } = this;
    if (!hasSigns(editor.schema)) return [];
    const levels = (editor.extensionManager.extensions.find(({ name }) => name === 'heading')?.options as { levels?: number[] } | undefined)?.levels ?? [];
    let isComposing = false;
    /** Which end of a line a key has just led to. */
    let edge: 'start' | 'end' | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sweep: ReturnType<typeof setTimeout> | undefined;
    const glides = () => glideMs > 0 && typeof Element === 'function' && typeof Element.prototype.animate === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const running = new WeakMap<Element, { way: 'in' | 'out'; run: Animation }>();
    /** Just drawn, and not on the page yet. */
    const coming: HTMLElement[] = [];
    const named = new WeakMap<Element, string>();
    /** From no width to its own, or back. A margin does that and leaves the line the height it has. */
    const glide = (box: HTMLElement, way: 'in' | 'out') => {
      const was = running.get(box);
      if (was?.way === way) return;
      const width = [...box.getClientRects()].reduce((all, rect) => all + rect.width, 0);
      const { marginInlineEnd, opacity } = getComputedStyle(box);
      const [none, whole] = [{ marginInlineEnd: `${-width}px`, opacity: 0 }, { marginInlineEnd: '0px', opacity: 1 }];
      was?.run.cancel();
      const run = box.animate([was ? { marginInlineEnd, opacity } : way === 'in' ? none : whole, way === 'in' ? whole : none], { duration: glideMs, easing: EASE, fill: way === 'out' ? 'forwards' : 'none' });
      running.set(box, { way, run });
    };

    /** Takes away what has gone. Not in the middle of a word that is composed: it takes no room any more, and can wait. */
    const clear = (view: EditorView) => {
      sweep = undefined;
      if (view.isDestroyed) return;
      const { going } = key.getState(view.state)!;
      const late = [...view.dom.querySelectorAll('.md-signs')].filter((box) => { const one = running.get(box); return one?.way === 'out' && one.run.playState !== 'finished'; });
      if (view.composing || late.length) sweep = setTimeout(clear, READ_MS, view);
      else if (going.find().length) tell(view, { going: DecorationSet.empty });
    };

    /** The address of a link, which is a field once somebody goes there. */
    const field = (view: EditorView, box: HTMLElement, span: Span) => {
      const input = make('input', 'md-address') as HTMLInputElement;
      const was = String(span.mark.attrs.href ?? '');
      Object.assign(input, { value: was, spellcheck: false, autocomplete: 'off', inputMode: 'url' });
      input.setAttribute('aria-label', addressLabel());
      const fit = () => { input.size = Math.max(4, input.value.length); };
      let isDone = false;
      const end = (keep: boolean, past?: 'before' | 'after') => {
        if (isDone || view.isDestroyed) return;
        isDone = true;
        const href = keep && input.value.trim() !== was ? (input.value.trim() ? read(input.value) : '') : null;
        const { tr } = view.state;
        // The words may have moved since.
        const now = signsAt(tr.doc.resolve(Math.min(view.posAtDOM(box, 0), tr.doc.content.size))).find(({ opens, span: { mark } }) => !opens && mark.eq(span.mark));
        if (now && href !== null) leadTo(tr, now.span, href || null);
        if (now && past) goTo(tr, now.span.to, past === 'after' ? signsAt(tr.doc.resolve(now.span.to)).findIndex(({ span: { mark } }) => mark.type === span.mark.type) + 1 : 0);
        input.replaceWith(face(view, box, span, false));
        view.dispatch(tr);
        if (past) view.focus();
      };
      input.addEventListener('input', fit);
      input.addEventListener('blur', () => end(true));
      input.addEventListener('keydown', (event) => {
        if (event.isComposing) return;
        const [start, stop, size] = [input.selectionStart, input.selectionEnd, input.value.length];
        const out = event.key === 'Enter' || event.key === 'Tab' || (event.key === 'ArrowRight' && start === size) ? 'after' : event.key === 'Escape' || (event.key === 'ArrowLeft' && stop === 0) ? 'before' : null;
        if (!out) return;
        event.preventDefault();
        event.stopPropagation();
        end(event.key !== 'Escape', out);
      });
      fit();
      return input;
    };
    /** In passing it is only told that there is one: with all of it the rest of the line would be pushed away, and the lines below with it. */
    const face = (view: EditorView, box: HTMLElement, span: Span, whole: boolean) => {
      const words = make('span', 'md-address', whole ? short(String(span.mark.attrs.href ?? '')) : '…');
      words.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !view.editable) return;
        event.preventDefault();
        event.stopPropagation();
        const input = field(view, box, span);
        words.replaceWith(input);
        input.focus({ preventScroll: true });
        input.select();
      });
      return words;
    };

    const draw = (signs: Sign[], left: boolean, how: { key: string; whole: boolean; comes: boolean }) => (view: EditorView) => {
      const box = make('span', 'md-signs');
      named.set(box, how.key);
      if (how.comes) { how.comes = false; coming.push(box); }
      box.contentEditable = 'false';
      box.translate = false;
      for (const { span, opens, text } of signs) {
        const sign = make('span', 'md-sign', span.mark.type.name === 'link' && !opens ? '' : text);
        sign.dataset.sign = span.mark.type.name;
        if (span.mark.type.name === 'link' && !opens) sign.append('](', face(view, sign, span, how.whole), ')');
        else sign.setAttribute('aria-hidden', 'true');
        box.append(sign);
      }
      // The caret goes to the side of them that was pressed.
      box.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !view.editable) return;
        event.preventDefault();
        const { left: from, width } = box.getBoundingClientRect();
        const at = view.posAtDOM(box, 0);
        const { length } = signsAt(view.state.doc.resolve(at));
        const own = caretIn(view.state);
        const before = own?.$at.pos === at && !left ? own.past : 0;
        view.focus();
        view.dispatch(goTo(view.state.tr, at, event.clientX > from + width / 2 ? Math.min(length, before + signs.length) : before));
      });
      return box;
    };
    /** `comes`: whether these were not there a moment ago. */
    const drawnIn = (state: EditorState, whole: boolean, comes: (at: number, signs: Sign[]) => boolean): DecorationSet => {
      const widget = (at: number, signs: Sign[], left: boolean) => {
        const name = `md ${left} ${whole} ${signs.map(({ text, opens }) => `${opens} ${text}`).join(' ')}`;
        return signs.length ? [Decoration.widget(at, draw(signs, left, { key: name, whole, comes: comes(at, signs) }), { side: left ? -1 : 1, marks: [], ignoreSelection: true, stopEvent: () => true, signs, key: name })] : [];
      };
      const caret = caretIn(state);
      const { $from } = state.selection;
      const all: Decoration[] = [];
      if ($from.parent.type.name === 'heading') {
        const level = Number($from.parent.attrs.level);
        all.push(Decoration.node($from.before(), $from.after(), { 'data-signs': '#'.repeat(level), style: `--signs: ${level}` }));
      }
      if (caret) {
        const { $at: { pos }, signs, past, waiting } = caret;
        // Switched on, and nothing written yet: the caret is between the two.
        const none = waiting.flatMap((mark): Sign[] => { const sign = signOf(mark.type.name); return sign ? [{ span: { mark, from: pos, to: pos, open: sign, close: sign }, opens: true, text: sign }] : []; });
        all.push(...widget(pos, [...signs.slice(0, past), ...none], true), ...widget(pos, [...none.toReversed(), ...signs.slice(past)], false));
        const elsewhere = new Map<number, Sign[]>();
        for (const span of spansAt(caret.$at)) for (const at of [span.from, span.to]) if (at !== pos) {
          const opens = at === span.from;
          elsewhere.set(at, [...elsewhere.get(at) ?? [], { span, opens, text: opens ? span.open : span.close }]);
        }
        for (const [at, there] of elsewhere) {
          // In the order they are read, and only of the words the caret is in.
          const order = signsAt(state.doc.resolve(at));
          all.push(...widget(at, order.filter(({ span, opens }) => there.some((one) => one.opens === opens && one.span.mark.eq(span.mark))), at < pos));
        }
      }
      return DecorationSet.create(state.doc, all);
    };

    const tell = (view: EditorView, meta: Partial<State>) => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(key, meta).setMeta('addToHistory', false)); };
    const wake = (view: EditorView) => { if (enabled() && !view.isDestroyed && view.hasFocus() && !key.getState(view.state)?.awake) tell(view, { awake: true }); };
    /** An arrow stops at each side of a sign. */
    const step = (view: EditorView, by: -1 | 1): boolean => {
      const caret = caretIn(view.state);
      if (!caret || /[\u0590-\u08FF]/u.test(caret.$at.parent.textContent)) return false;
      const { $at, signs, past, waiting } = caret;
      const { tr } = view.state;
      const go = (at: number, to: number) => { view.dispatch(goTo(tr, at, to).scrollIntoView()); return true; };
      if (waiting.length) return go($at.pos, past);
      if (signs[by < 0 ? past - 1 : past]) return go($at.pos, past + by);
      const beside = by < 0 ? $at.nodeBefore : $at.nodeAfter;
      if (!beside?.isText) return false;
      const letters = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(beside.text!)];
      const next = $at.pos + by * (by < 0 ? letters.at(-1)! : letters[0]!).segment.length;
      const there = signsAt(tr.doc.resolve(next)).length;
      return there > 0 && go(next, by < 0 ? there : 0);
    };
    /** One number sign more or fewer. */
    const deepen = (view: EditorView, by: -1 | 1): boolean => {
      const { $from, empty } = view.state.selection;
      if (!empty || $from.parentOffset || $from.parent.type.name !== 'heading' || !levels.length) return false;
      const level = Number($from.parent.attrs.level) + by;
      // There is none so deep, and no letter either: the signs are not words.
      if (by > 0 && !levels.includes(level)) return true;
      if (!levels.includes(level)) return false;
      view.dispatch(view.state.tr.setNodeMarkup($from.before(), null, { ...$from.parent.attrs, level }));
      return true;
    };

    const drawn = (tr: Transaction, now: State, kept: DecorationSet, old: EditorState, state: EditorState): State => {
      if (!now.awake || !editor.isEditable || !enabled()) return { ...now, fresh: false, drawn: DecorationSet.empty };
      // A line that changes while a word is composed drops the word, and one that moves under a pointer chooses others.
      if (isComposing || now.held) return { ...now, drawn: kept };
      const { selection } = state;
      if (!(selection instanceof TextSelection)) return { ...now, fresh: false, drawn: DecorationSet.empty };
      if (!selection.empty) return { ...now, fresh: false, drawn: kept.find(selection.from, selection.to).length || selection.$from.sameParent(selection.$to) ? kept : DecorationSet.empty };
      const fresh = inLink(state) && (now.fresh || (tr.docChanged && !inLink(old)));
      const there = kept.find();
      const back = tr.docChanged ? tr.mapping.invert() : null;
      // Letters that have just become signs stand where they stood.
      const comes = (at: number, signs: Sign[]) => glides() && !there.some(({ from, spec }) => from === at && (spec as Drawn).signs?.some((one) => signs.some((sign) => isSame(one, sign)))) && (!back || fit(old.doc, back.map(at), signs));
      return { ...now, fresh, drawn: drawnIn(state, fresh, comes) };
    };

    return [new Plugin<State>({
      key,
      state: {
        init: () => ({ awake: false, held: false, drawn: DecorationSet.empty, going: DecorationSet.empty, shown: DecorationSet.empty, fresh: false }),
        apply(tr, prev, old, state) {
          const kept = prev.drawn.map(tr.mapping, tr.doc);
          const now = { ...prev, going: prev.going.map(tr.mapping, tr.doc), ...tr.getMeta(key) as Partial<State> | undefined };
          const next = drawn(tr, now, kept, old, state);
          if (!glides() || !editor.isEditable || !enabled()) return { ...next, going: DecorationSet.empty, shown: next.drawn };
          // What is still a sign of the text and only no longer shown goes slowly. What has become letters, or was taken away, is simply not one any more.
          const shown = next.drawn.find();
          const goes = [...now.going.find(), ...next.drawn === kept ? [] : kept.find()].filter(({ from, spec }) => {
            const { signs } = spec as Drawn;
            return signs && fit(tr.doc, from, signs) && !shown.some((one) => one.from === from && (one.spec as Drawn).signs?.some((sign) => signs.some((own) => isSame(own, sign))));
          });
          // Both take what they are given apart.
          return { ...next, going: DecorationSet.create(tr.doc, [...goes]), shown: goes.length ? next.drawn.add(tr.doc, [...goes]) : next.drawn };
        },
      },
      // At the edge of a line one is outside of all signs, by the key as by a click.
      appendTransaction(transactions: readonly Transaction[], _old, state) {
        if (!edge || !transactions.some(({ selectionSet }) => selectionSet)) return null;
        const was = edge;
        edge = null;
        const caret = caretIn(state);
        if (!caret?.signs.length || caret.$at.parentOffset !== (was === 'end' ? caret.$at.parent.content.size : 0)) return null;
        return goTo(state.tr, caret.$at.pos, was === 'end' ? caret.signs.length : 0);
      },
      props: {
        decorations: (state) => key.getState(state)?.shown,
        handleTextInput(view, from, to, text) {
          if (from !== to || view.composing) return false;
          if (text === '#' && enabled() && deepen(view, 1)) return true;
          const tr = writeSign(view.state, text, enabled());
          if (tr) view.dispatch(tr.scrollIntoView());
          return tr !== null;
        },
        handleKeyDown(view, event) {
          if (!enabled() || view.composing || event.isComposing || event.shiftKey) return false;
          edge = event.key === 'End' || (event.key === 'ArrowRight' && event.metaKey) ? 'end' : event.key === 'Home' || (event.key === 'ArrowLeft' && event.metaKey) ? 'start' : null;
          if (event.altKey || event.ctrlKey || event.metaKey) return false;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') return step(view, event.key === 'ArrowLeft' ? -1 : 1);
          if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
          const tr = eraseSign(view.state, event.key === 'Backspace');
          if (tr) view.dispatch(tr.scrollIntoView());
          return tr !== null || (event.key === 'Backspace' && deepen(view, -1));
        },
        handleDOMEvents: {
          blur: (view, event) => { if (!(event.relatedTarget instanceof window.Node && view.dom.contains(event.relatedTarget))) setTimeout(() => { if (!view.isDestroyed && !view.dom.contains(document.activeElement) && key.getState(view.state)?.awake) tell(view, { awake: false }); }); return false; },
          keydown: (view, event) => { if (!/^(?:Shift|Control|Alt|Meta|Escape)$/u.test(event.key)) wake(view); return false; },
          beforeinput: (view) => { if (!view.composing) wake(view); return false; },
          touchend: (view) => { setTimeout(() => wake(view)); return false; },
          mousedown(view, event) {
            if (!enabled() || event.button !== 0) return false;
            tell(view, { held: true });
            const up = ({ clientX, clientY }: MouseEvent) => {
              window.removeEventListener('mouseup', up, true);
              setTimeout(() => {
                if (view.isDestroyed) return;
                const caret = caretIn(view.state);
                const end = caret?.signs.length && caret.$at.parentOffset === caret.$at.parent.content.size ? view.coordsAtPos(caret.$at.pos, -1) : null;
                const { tr } = view.state;
                if (end && clientX > end.right + 2 && clientY > end.top) goTo(tr, caret!.$at.pos, caret!.signs.length);
                view.dispatch(tr.setMeta(key, { held: false, awake: view.hasFocus() }).setMeta('addToHistory', false));
              });
            };
            window.addEventListener('mouseup', up, true);
            return false;
          },
          compositionstart: () => { isComposing = true; clearTimeout(timer); return false; },
          compositionend: (view) => {
            const settle = () => { if (view.isDestroyed) return; if (view.composing) { timer = setTimeout(settle, READ_MS); return; } isComposing = false; tell(view, {}); };
            clearTimeout(timer);
            timer = setTimeout(settle, READ_MS);
            return false;
          },
        },
      },
      view: () => ({
        update(view, was) {
          for (const box of coming.splice(0)) if (box.isConnected) glide(box, 'in');
          const going = key.getState(view.state)!.going.find();
          if (!going.length && !key.getState(was)!.going.find().length) return;
          for (const box of view.dom.querySelectorAll<HTMLElement>('.md-signs')) {
            const goes = going.some(({ from, spec }) => (spec as Drawn).key === named.get(box) && view.posAtDOM(box, 0) === from);
            // Come back to before they were gone, they are the same ones.
            if (goes || running.get(box)?.way === 'out') glide(box, goes ? 'out' : 'in');
          }
          if (going.length) sweep ??= setTimeout(clear, glideMs + 20, view);
        },
        destroy: () => { clearTimeout(timer); clearTimeout(sweep); },
      }),
    })];
  },
});
