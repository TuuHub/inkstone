// The editor a text is written in as Markdown: lines of plain words, with the
// signs stepped back so that the words can still be read. Loaded only when
// somebody asks for it.

import { Extension, Node, type Editor } from '@tiptap/core';
import { Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import type { TextKeyName } from '#core/shared/keys.ts';
import { pressed } from '#ui/keys.ts';
import { KEYS } from '../shortcuts.ts';
import { fenceIn, LEAD } from './source.ts';

export const Lines = Node.create({ name: 'doc', topNode: true, content: 'line+' });
export const Line = Node.create({
  name: 'line',
  content: 'text*',
  marks: '',
  whitespace: 'pre',
  parseHTML: () => [{ tag: 'div' }, { tag: 'p' }],
  renderHTML: () => ['div', 0],
});

export const Letters = Node.create({ name: 'text', group: 'inline' });

export const linesOf = (markdown: string) => ({ type: 'doc', content: markdown.split('\n').map((text) => ({ type: 'line', ...(text && { content: [{ type: 'text', text }] }) })) });
export const markdownOf = (doc: ProseMirrorNode): string => doc.textBetween(0, doc.content.size, '\n');

/** Where a letter of the Markdown is in the editor: every line has a place before it and one behind it. */
export function posOf(doc: ProseMirrorNode, offset: number): number {
  let [left, pos] = [offset, 0];
  for (let index = 0; index < doc.childCount; index += 1) {
    const { size } = doc.child(index).content;
    if (left <= size) return pos + 1 + left;
    left -= size + 1;
    pos += size + 2;
  }
  return Math.max(1, pos - 1);
}
export const offsetOf = (doc: ProseMirrorNode, pos: number): number => doc.textBetween(0, pos, '\n').length;

/** Puts other words in place of these, whatever lines they are on. */
export function replaceWords(tr: Transaction, from: number, to: number, put: string): Transaction {
  const { doc } = tr;
  const { schema } = doc.type;
  const lines = put.split('\n').map((text) => schema.nodes.line!.create(null, text ? schema.text(text) : null));
  return tr.replace(posOf(doc, from), posOf(doc, to), new Slice(schema.topNodeType.create(null, lines).content, 1, 1));
}

// --- How it looks ------------------------------------------------------------------

interface Drawn { from: number; to: number; class: string }
/** Bold words, code, where a link leads, and all else that is a sign. */
const PARTS = /(`+)(?!`)(.+?)(?<!`)\1(?!`)|(\*\*|__)(?=\S)(.+?)(?<=\S)\3|(!?\[)([^\]]*)(\]\([^)\n]*\))|~~|==|<\/?[a-z][^>]*>|\\(?=[!-/:-@[-`{-~])|(?<![\p{L}\p{N}])[*_](?=\S)|(?<=\S)[*_](?![\p{L}\p{N}])/gu;
const SIGN = 'src-sign';

function draw(line: string): Drawn[] {
  if (/^(?:-{3,}\s*|\|?[\s:|-]+\|[\s:|-]*)$/u.test(line)) return [{ from: 0, to: line.length, class: SIGN }];
  // A block by its name. What it is called is read, and what else is said of it is not.
  const block = /^(:{3,}\s*[\w-]*)([^{]*)(.*)$/u.exec(line);
  if (block) return [{ from: 0, to: block[1]!.length, class: SIGN }, { from: block[1]!.length + block[2]!.length, to: line.length, class: SIGN }].filter(({ from, to }) => to > from);
  const lead = LEAD.exec(line)?.[0].length ?? 0;
  const all: Drawn[] = lead ? [{ from: 0, to: lead, class: SIGN }] : [];
  const read = (text: string, start: number) => {
    for (const part of text.matchAll(PARTS)) {
      const from = start + part.index;
      const to = from + part[0].length;
      const [whole, tick, code, star, bold, opens, words] = part;
      const sign = tick ?? star ?? opens;
      if (sign === undefined) { all.push({ from, to, class: SIGN }); continue; }
      const [first, last] = [from + sign.length, from + sign.length + (code ?? bold ?? words)!.length];
      all.push({ from, to: first, class: SIGN }, { from: last, to: from + whole.length, class: SIGN });
      if (code) all.push({ from: first, to: last, class: 'src-code' });
      else { if (bold) all.push({ from: first, to: last, class: 'src-strong' }); read((bold ?? words)!, first); }
    }
    if (line.startsWith('|')) for (const { index } of text.matchAll(/(?<!\\)\|/gu)) all.push({ from: start + index, to: start + index + 1, class: SIGN });
  };
  read(line.slice(lead), lead);
  return all;
}

interface Look { set: DecorationSet; /** The lines that are in code. */ code: Set<ProseMirrorNode> }
const look = new PluginKey<Look>('source-look');
/** A line that is as it was looks as it did. */
const drawn = new WeakMap<ProseMirrorNode, Drawn[]>();

function lookOf(doc: ProseMirrorNode): Look {
  const all: Decoration[] = [];
  const code = new Set<ProseMirrorNode>();
  let open: string | null = null;
  doc.forEach((line, pos) => {
    const text = line.textContent;
    const fence = fenceIn(text, open);
    const inCode = open !== null || fence !== null;
    if (fence !== null) open = open === null ? fence : null;
    if (inCode) {
      code.add(line);
      all.push(Decoration.node(pos, pos + line.nodeSize, { class: fence === null ? 'src-fenced' : 'src-fenced src-sign' }));
      return;
    }
    if (/^#{1,6} /u.test(text)) all.push(Decoration.node(pos, pos + line.nodeSize, { class: 'src-heading' }));
    let parts = drawn.get(line);
    if (!parts) drawn.set(line, parts = draw(text));
    for (const part of parts) all.push(Decoration.inline(pos + 1 + part.from, pos + 1 + part.to, { class: part.class }));
  });
  return { set: DecorationSet.create(doc, all), code };
}
const inCode = (state: EditorState): boolean => look.getState(state)?.code.has(state.selection.$from.parent) ?? false;
/** Whether what is typed after this is code or leads somewhere, where a quote stays as it is. */
export const isCode = (editor: Editor, before = ''): boolean => inCode(editor.state) || /\]\([^)]*$|<[a-z][^>]*$/iu.test(before);

const READ_MS = 30;
export const Looks = Extension.create({
  name: 'source-look',
  addProseMirrorPlugins() {
    let view: EditorView | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // While a word is composed nothing is drawn anew around it.
    const settle = () => {
      if (!view || view.isDestroyed) return;
      if (view.composing) timer = setTimeout(settle, READ_MS); else view.dispatch(view.state.tr.setMeta(look, true).setMeta('addToHistory', false));
    };
    return [new Plugin<Look>({
      key: look,
      view: (made) => { view = made; return { destroy: () => { view = null; clearTimeout(timer); } }; },
      state: {
        init: (_, { doc }) => lookOf(doc),
        apply(tr, before) {
          if (!tr.docChanged && !tr.getMeta(look)) return before;
          return view?.composing && !tr.getMeta(look) ? { ...before, set: before.set.map(tr.mapping, tr.doc) } : lookOf(tr.doc);
        },
      },
      props: {
        decorations: (state) => look.getState(state)?.set,
        handleDOMEvents: { compositionend: () => { clearTimeout(timer); timer = setTimeout(settle, READ_MS); return false; } },
      },
    })];
  },
});

// --- What the keys do ----------------------------------------------------------------

/** What stands around words that are bold, or whatever else a key makes of them. */
const AROUND: Partial<Record<TextKeyName, [string, string]>> = { bold: ['**', '**'], italic: ['*', '*'], underline: ['<u>', '</u>'], highlight: ['==', '=='], strike: ['~~', '~~'], inline: ['`', '`'], link: ['[', ']()'] };
/** Typed over chosen words these go around them. */
const TYPED = new Set(['*', '_', '~', '=', '`']);

/** Puts signs around what is chosen, or takes them away again. The words stay chosen. */
function wrap(view: EditorView, [before, after]: [string, string]): boolean {
  const { state } = view;
  const { from, to, $from, $to } = state.selection;
  if (!$from.sameParent($to)) return false;
  const { tr, doc } = state;
  const has = doc.textBetween(Math.max($from.start(), from - before.length), from) === before && doc.textBetween(to, Math.min($to.end(), to + after.length)) === after;
  if (has) tr.delete(to, to + after.length).delete(from - before.length, from);
  else {
    tr.insertText(after, to).insertText(before, from);
    // Where a link leads is still to be said.
    const at = after === ']()' && from !== to ? to + before.length + after.length - 1 : null;
    tr.setSelection(TextSelection.create(tr.doc, at ?? from + before.length, at ?? to + before.length));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

/** The next line of a list or a quote begins as this one does, and one with nothing in it ends it. */
function goOn(view: EditorView): boolean {
  const { state } = view;
  const { $from, empty } = state.selection;
  if (!empty || inCode(state)) return false;
  const line = $from.parent.textContent;
  const [lead = ''] = /^[ \t]*(?:> ?)*(?:[-*+] (?:\[[ xX]\] )?|\d+[.)] )?/u.exec(line) ?? [];
  if (!lead.trim() || $from.parentOffset < lead.length) return false;
  if (line.length === lead.length) { view.dispatch(state.tr.delete($from.start(), $from.end()).scrollIntoView()); return true; }
  const next = lead.replace(/\d+/u, (n) => String(Number(n) + 1)).replace(/\[[xX]\]/u, '[ ]');
  view.dispatch(state.tr.split($from.pos).insertText(next, $from.pos + 2).scrollIntoView());
  return true;
}

/** Every line that is chosen goes in by two spaces, or out. */
function shift(view: EditorView, by: 1 | -1): boolean {
  const { state } = view;
  const { $from, $to, empty } = state.selection;
  const { tr } = state;
  if (empty && by > 0 && !/^\s*(?:[-*+]|\d+[.)]) /u.test($from.parent.textContent)) { view.dispatch(tr.insertText('  ').scrollIntoView()); return true; }
  for (let index = $to.index(0); index >= $from.index(0); index -= 1) {
    const at = state.doc.resolve(0).posAtIndex(index, 0) + 1;
    const spaces = /^(?: {1,2}|\t)/u.exec(state.doc.child(index).textContent)?.[0].length ?? 0;
    if (by > 0) tr.insertText('  ', at); else if (spaces) tr.delete(at, at + spaces);
  }
  view.dispatch(tr);
  return true;
}

export interface SourceKeysOptions { onTop: () => void; onSave: () => void; take: (file: File) => string | null }
export const SourceKeys = Extension.create<SourceKeysOptions>({
  name: 'source-keys',
  priority: 900,
  addOptions: () => ({ onTop: () => undefined, onSave: () => undefined, take: () => null }),
  addKeyboardShortcuts() {
    const { editor, options } = this;
    return {
      Enter: () => goOn(editor.view),
      Tab: () => shift(editor.view, 1),
      'Shift-Tab': () => shift(editor.view, -1),
      'Mod-s': () => { options.onSave(); return true; },
    };
  },
  addProseMirrorPlugins() {
    const { onTop, take } = this.options;
    const words = (view: EditorView, text: string) => {
      const { from, to } = view.state.selection;
      const { doc } = view.state;
      view.dispatch(replaceWords(view.state.tr, offsetOf(doc, from), offsetOf(doc, to), text.replace(/\r\n?/gu, '\n')).setMeta('paste', true).scrollIntoView());
    };
    const files = (view: EditorView, given: DataTransfer | null): boolean => {
      const pictures = [...given?.files ?? []].filter(({ type }) => type.startsWith('image/'));
      if (!pictures.length) return false;
      // Record local names now, before decoding or switching back to the visual editor.
      const said = pictures.map(take).filter(Boolean).join('\n\n');
      if (said) words(view, said);
      return true;
    };
    const copy = (view: EditorView, event: ClipboardEvent, cuts: boolean): boolean => {
      const { state } = view;
      if (state.selection.empty || !event.clipboardData) return false;
      event.preventDefault();
      event.clipboardData.setData('text/plain', state.doc.textBetween(state.selection.from, state.selection.to, '\n'));
      if (cuts) view.dispatch(state.tr.deleteSelection().scrollIntoView().setMeta('uiEvent', 'cut'));
      return true;
    };
    return [new Plugin({
      props: {
        handleDOMEvents: { copy: (view, event) => copy(view, event, false), cut: (view, event) => copy(view, event, true) },
        handlePaste(view, event) {
          const text = event.clipboardData?.getData('text/plain');
          if (text) { words(view, text); return true; }
          return files(view, event.clipboardData);
        },
        handleDrop(view, event) {
          if (!event.dataTransfer?.files.length) return false;
          event.preventDefault();
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
          if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
          files(view, event.dataTransfer);
          return true;
        },
        handleTextInput: (view, from, to, text) => from !== to && !view.composing && TYPED.has(text) && wrap(view, [text, text]),
        handleKeyDown(view, event) {
          if (view.composing) return false;
          const name = (Object.keys(AROUND) as TextKeyName[]).find((one) => pressed(KEYS[one], event));
          // With nothing chosen ⌘K is the search, as in the text.
          if (name && !(name === 'link' && view.state.selection.empty)) { event.stopPropagation(); return wrap(view, AROUND[name]!); }
          const { selection } = view.state;
          if (event.key !== 'ArrowUp' || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || !selection.empty || selection.$from.index(0) > 0 || !view.endOfTextblock('up')) return false;
          onTop();
          return true;
        },
      },
    })];
  },
});
