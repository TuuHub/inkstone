// Formulas as they are shown in the text, and the numbers of everything that
// has one. What draws formulas comes with the first there is.

import { Extension, InputRule } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

import { AROUND, MATHS } from '#core/shared/text/maths-style.ts';
import { drawMaths, hasMaths, isMaths, kindOf, SIGNS, type Kind } from '#core/shared/text/maths.ts';
import { askedIn, typedIn, wordsAround, type Numbering } from '#core/shared/text/numbering.ts';
import { EquationNode, keysOf, MathNode, Paper } from '#core/shared/text/paper.ts';
import { t } from '#core/shared/words.ts';
import { late } from '../sync/renew.ts';

// --- Drawing ------------------------------------------------------------------------

const shown = new Set<() => void>();
let coming: Promise<void> | null = null;
const fetchMaths = () => {
  coming ??= late(() => import('#core/shared/text/temml.ts')).then(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`@layer maths{${MATHS}${AROUND.replace(/(?<=^|\})(?=[a-z]*\.math)/gu, '.prose ')}}`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    for (const draw of shown) draw();
  }, () => { coming = null; });
};

const viewOf = (display: boolean) => ({ node }: { node: ProseMirrorNode }) => {
  let now = node;
  const dom = document.createElement(display ? 'div' : 'span');
  dom.className = display ? 'ed-block math ed-equation' : 'math ed-math';
  const draw = () => {
    const tex = String(now.attrs.tex);
    const blank = !tex.trim();
    const wrong = !blank && hasMaths() && !isMaths(tex);
    dom.toggleAttribute('data-blank', blank);
    dom.toggleAttribute('data-bad', wrong);
    dom.title = wrong ? t('This formula cannot be drawn') : '';
    if (blank) dom.textContent = t('Formula');
    // Drawn from a tree in which every word is escaped.
    else dom.innerHTML = display ? `<span class="math-box">${drawMaths(tex, true)}</span>` : drawMaths(tex, false);
  };
  shown.add(draw);
  draw();
  if (!hasMaths()) fetchMaths();
  return {
    dom,
    update: (next: ProseMirrorNode) => {
      if (next.type !== now.type) return false;
      const same = next.attrs.tex === now.attrs.tex;
      now = next;
      if (!same) draw();
      return true;
    },
    ignoreMutation: () => true,
    destroy: () => { shown.delete(draw); },
  };
};
export const Maths = MathNode.extend({ addNodeView: () => viewOf(false) as never });
export const Equation = EquationNode.extend({ addNodeView: () => viewOf(true) as never });

// --- Numbers ------------------------------------------------------------------------

/** Those of the text itself, which are the ones that count. */
export const headsIn = (doc: ProseMirrorNode) => doc.children.filter(({ type }) => type.name === 'heading');
export function paperIn(doc: ProseMirrorNode, lang: string, numbering: Numbering = ''): Paper {
  const paper = new Paper(lang, numbering);
  paper.count(headsIn(doc).map((node) => ({ level: Number(node.attrs.level), label: String(node.attrs.label ?? ''), words: node.textContent })));
  doc.descendants((node) => { paper.see(node.type.name, node.attrs, node.type.name === 'table' ? '' : node.textContent); return !node.type.spec.code; });
  return paper;
}

interface Counted { paper: Paper; set: DecorationSet }
const key = new PluginKey<Counted>('numbers');
export const paperOf = (state: EditorState): Paper => key.getState(state)!.paper;

function numbers(doc: ProseMirrorNode, lang: string, numbering: Numbering): Counted {
  const paper = paperIn(doc, lang, numbering);
  const all: Decoration[] = [];
  let index = 0;
  doc.forEach((node, pos) => {
    if (node.type.name !== 'heading') return;
    const { number, after } = paper.heads[index++]!;
    if (number) all.push(Decoration.node(pos, pos + node.nodeSize, { 'data-count': number + after }));
  });
  doc.descendants((node, pos) => {
    const to = pos + node.nodeSize;
    if (node.type.name === 'cite') {
      const about = keysOf(node.attrs.to).map((one) => paper.refer(one));
      const lost = about.some(({ isLost }) => isLost);
      all.push(Decoration.node(pos, to, { class: 'ed-cite', 'data-said': paper.said(node.attrs.to), title: about.map((one) => (one.isLost ? t('“{key}” is not in this text', { key: one.key }) : one.about)).join('\n'), ...(lost ? { 'data-bad': '' } : {}) }));
    } else if (node.attrs.label) {
      const said = paper.numberOf(node.attrs.label);
      if (said) all.push(Decoration.node(pos, to, node.type.name === 'equation' ? { 'data-number': `(${paper.places.get(String(node.attrs.label))!.n})` } : { style: `--number: "${said}"; --numbered: 1`, 'data-numbered': '' }));
    }
    return !node.type.spec.code;
  });
  return { paper, set: DecorationSet.create(doc, all) };
}

export const Numbers = Extension.create<{ lang: string; numbering: () => Numbering }>({
  name: 'numbers',
  addOptions: () => ({ lang: '', numbering: () => '' }),
  addProseMirrorPlugins() {
    const { lang, numbering } = this.options;
    return [new Plugin<Counted>({
      key,
      state: { init: (_, { doc }) => numbers(doc, lang, numbering()), apply: (tr, before) => (tr.docChanged || tr.getMeta(key) ? numbers(tr.doc, lang, numbering()) : before) },
      props: {
        decorations: (state) => key.getState(state)?.set,
        // What comes between a number and the words of a heading comes with the number.
        handleTextInput: ({ state }, _from, _to, text) => {
          const { $from, empty } = state.selection;
          if (!empty || !/^[\s.:：、]$/u.test(text) || $from.parent.type.name !== 'heading' || $from.parent.content.size) return false;
          return Boolean(paperOf(state).heads[headsIn(state.doc).indexOf($from.parent)]?.number);
        },
      },
    })];
  },
  addInputRules() {
    // Whoever is used to writing the number of a question themselves has it twice for a moment.
    return [new InputRule({
      find: (text) => (askedIn(text) === null ? null : { index: 0, text }),
      handler: ({ state, range, match: [typed] }) => {
        const { $from } = state.selection;
        const { heads, numbering, lang } = paperOf(state);
        const head = $from.depth === 1 && heads[headsIn(state.doc).indexOf($from.parent)];
        if (!head || head.at !== String(askedIn(typed)) || wordsAround(numbering, lang) === null) return null;
        state.tr.delete(range.from, range.to);
        return undefined;
      },
    })];
  },
});

/** Its headings count another way from now on. */
export function countAgain(view: EditorView): void { view.dispatch(view.state.tr.setMeta(key, true).setMeta('addToHistory', false)); }

/** Takes out the numbers somebody wrote before the headings of a text that counts them itself now. Says whether there were any. */
export function clearNumbers(view: EditorView, numbering: Numbering, lang: string): boolean {
  const { tr, doc } = view.state;
  const { heads } = paperIn(doc, lang, numbering);
  const typed = typedIn(heads.map(({ words }) => words), heads);
  let index = 0;
  doc.forEach((node, pos) => {
    if (node.type.name !== 'heading') return;
    const much = typed[index++]!;
    if (much) tr.delete(tr.mapping.map(pos + 1), tr.mapping.map(pos + 1 + much));
  });
  if (tr.docChanged) view.dispatch(tr);
  return tr.docChanged;
}

/** A name nobody has yet for a thing that others are to refer to. */
export function nameFor(kind: Kind, words: string, paper: Paper): string {
  const said = words.toLowerCase().match(/[a-z][a-z0-9]+/gu)?.slice(0, 2).join('-') ?? '';
  for (let n = 1; ; n += 1) {
    const name = `${SIGNS[kind]}:${said ? (n > 1 ? `${said}-${n}` : said) : n}`;
    if (!paper.places.has(name) && !paper.heads.some(({ label }) => label === name)) return name;
  }
}
export { kindOf };

/** Gives the thing at `pos` a name, if it has none. */
export function named(view: EditorView, pos: number, kind: Kind): string {
  const node = view.state.doc.nodeAt(pos)!;
  if (node.attrs.label) return String(node.attrs.label);
  const label = nameFor(kind, node.type.name === 'equation' ? '' : String(node.attrs.caption || node.textContent), paperOf(view.state));
  view.dispatch(view.state.tr.setNodeAttribute(pos, 'label', label));
  return label;
}
