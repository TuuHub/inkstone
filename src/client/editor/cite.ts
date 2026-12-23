// `@` in the text, or `[[` for whoever is used to that: the other posts, and the
// works, figures, tables and formulas there are to refer to.

import { Extension, type Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { PluginKey, type EditorState } from '@tiptap/pm/state';

import { kindOf, type Kind } from '#core/shared/text/maths.ts';
import { asBibtex, linkOf, looksLikeBibtex, placeOf, readBibtex, shortly, yearOf, type Work } from '#core/shared/text/works.ts';
import { t } from '#core/shared/words.ts';
import { api } from '../api.ts';
import { insertBlock } from './blocks.ts';
import { headsIn, named, paperOf } from './maths.ts';
import { glyph, icon, menuPlugin, type Asked, type SlashItem, type SlashOptions, type SlashState } from './Slash.tsx';

export const CITES = new PluginKey<SlashState>('cites');

function readAt(state: EditorState): { from: number; to: number; query: string } | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.parent.type.spec.content === 'text*') return null;
  if ($from.marks().some((mark) => mark.type.name === 'code')) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
  // Not the one in an address. One that is asked for by its address or DOI may be long.
  const match = text.match(/(?:^|[^\p{Script=Latin}\p{N}._%+-])([@＠]((?:https?:\/\/|doi:|arxiv:|10\.\d{4,9}\/)[^\s，。；、]{0,500}))$/iu)
    ?? text.match(/(?:^|[^\p{Script=Latin}\p{N}._%+-])([@＠]([^@＠\n，。；、]{0,40}))$/u);
  const pair = match ? null : text.match(/((?:\[\[|【【)([^[\]【】\n]{0,40}))$/u);
  if (pair) return { from: $from.pos - pair[1]!.length, to: $from.pos, query: pair[2]! };
  return match ? { from: $from.pos - match[1]!.length, to: $from.pos, query: match[2]! } : null;
}

export const Cites = Extension.create<SlashOptions>({
  name: 'cites',
  priority: 1000,
  addOptions: () => ({ onKey: () => false }),
  addProseMirrorPlugins() { return [menuPlugin(CITES, readAt, this.options.onKey)]; },
});

/** Beside another one it becomes a part of that: `[1, 2]`. */
function cite(editor: Editor, to: string): void {
  const { state, view } = editor;
  const { $from } = state.selection;
  const before = $from.nodeBefore;
  if (before?.type.name === 'cite' && !kindOf(to) && !kindOf(String(before.attrs.to))) {
    const keys = String(before.attrs.to).split(',');
    if (!keys.includes(to)) view.dispatch(state.tr.setNodeAttribute($from.pos - before.nodeSize, 'to', [...keys, to].join(',')));
    return;
  }
  editor.commands.insertContent({ type: 'cite', attrs: { to } });
}

/** Where the list is, or a new one at the end. */
function listIn(editor: Editor): number | null {
  let at: number | null = null;
  editor.state.doc.forEach((node, pos) => { if (at === null && node.type.name === 'references') at = pos; });
  return at;
}
export function addReferences(editor: Editor): void {
  const at = listIn(editor);
  if (at !== null) { editor.chain().setNodeSelection(at).scrollIntoView().run(); return; }
  editor.commands.command(insertBlock(editor.schema.nodes.references!.create()));
}

/** Takes BibTeX in. In the middle of a line it is cited there too, or `always`. False when it is not that. */
export function takeBibtex(editor: Editor, text: string, always = false): boolean {
  if (!looksLikeBibtex(text)) return false;
  const works = readBibtex(text);
  if (!works.length) return false;
  const { state } = editor;
  const known = paperOf(state).works;
  const fresh = works.filter(({ key }) => !known.has(key));
  const cites = (always || state.selection.$from.parent.content.size > 0) && state.selection.$from.parent.inlineContent;
  const at = listIn(editor);
  const { tr } = state;
  if (at === null) tr.insert(tr.doc.content.size, state.schema.nodes.references!.create({ bibtex: text.trim() }));
  else if (fresh.length) {
    const had = String(tr.doc.nodeAt(at)!.attrs.bibtex).trim();
    // One that is there already keeps what it says.
    const added = fresh.length === works.length ? text.trim() : fresh.map(asBibtex).join('\n');
    tr.setNodeAttribute(at, 'bibtex', [had, added].filter(Boolean).join('\n\n'));
  }
  editor.view.dispatch(tr.setMeta('paste', true));
  if (cites) for (const { key } of works) cite(editor, key);
  return true;
}

/** The work itself, whatever it is called here. */
const same = (one: Work, other: Work) => Boolean(linkOf(one)) && linkOf(one).toLowerCase() === linkOf(other).toLowerCase();
/** Cites a work that was looked up. One of another name but the same number is there already; another of its name gets a letter. */
export function citeWork(editor: Editor, work: Work): void {
  const { works } = paperOf(editor.state);
  const had = [...works.values()].find((one) => same(one, work));
  if (had) { cite(editor, had.key); return; }
  let { key } = work;
  for (let letter = 97; works.has(key); letter += 1) key = `${work.key}${String.fromCharCode(letter)}`;
  takeBibtex(editor, asBibtex({ ...work, key }), true);
}

/** `@` and an address, a DOI or a number at arXiv. */
export const LOOKUP: Asked = {
  meant: (query) => placeOf(query) !== null,
  find: async (query, signal) => {
    const [work] = readBibtex(await api.work(query.trim(), signal) ?? '');
    return work ? { id: 'found', label: [shortly(work), yearOf(work)].filter(Boolean).join(', '), hint: work.fields.title, words: [], icon: glyph('“'), run: (editor) => citeWork(editor, work) } : null;
  },
};

/** Where it is by now: the letters that asked for it are gone. */
function citePlace(editor: Editor, node: ProseMirrorNode, kind: Kind): void {
  let at: number | null = null;
  editor.state.doc.descendants((one, pos) => { if (one === node) at = pos; else if (at === null && one.eq(node)) at = pos; return at === null; });
  if (at !== null) cite(editor, named(editor.view, at, kind));
}

const ICONS = { figure: 'image', table: 'table', equation: 'sum' } as const;
export function citeItems(editor: Editor, posts: SlashItem[] = []): SlashItem[] {
  const paper = paperOf(editor.state);
  const works = [...paper.works.values()].map((work): SlashItem => ({
    id: `work-${work.key}`, label: [shortly(work), yearOf(work)].filter(Boolean).join(', '), hint: work.fields.title,
    words: [work.key, work.fields.title ?? '', work.fields.author ?? ''].map((word) => word.toLowerCase().replace(/[\s'’{}]/gu, '')),
    icon: glyph(paper.style === 'numbers' && paper.cited.includes(work.key) ? paper.refer(work.key).said : '“'), run: () => cite(editor, work.key),
  }));
  const places: SlashItem[] = [];
  type Other = Exclude<Kind, 'section'>;
  const counts: Record<Other, number> = { figure: 0, table: 0, equation: 0 };
  const kinds: Record<string, Other> = { figure: 'figure', gallery: 'figure', widget: 'figure', video: 'figure', table: 'table', equation: 'equation' };
  const signs: Record<Other, [string, string[]]> = { figure: [t('Figure@number'), ['figure', 'tu']], table: [t('Table'), ['table', 'biao']], equation: [t('Formula'), ['equation', 'formula', 'gongshi', 'gs']] };
  editor.state.doc.descendants((node) => {
    const kind = kinds[node.type.name];
    if (!kind) return true;
    counts[kind] += 1;
    const said = kind === 'equation' ? String(node.attrs.tex).replace(/\s+/gu, ' ') : String(node.attrs.caption || node.textContent || node.attrs.alt || node.attrs.title || '');
    const [sign, words] = signs[kind];
    places.push({
      id: `${kind}-${counts[kind]}`, label: paper.numberOf(node.attrs.label) || sign, hint: said, words: [...words, said.toLowerCase().replace(/\s/gu, ''), String(node.attrs.label ?? '')], icon: icon(ICONS[kind]),
      run: () => citePlace(editor, node, kind),
    });
    return kind === 'table';
  });
  const heads = paper.heads.map(({ words, said }, index) => ({ words: words.trim(), said, index, node: headsIn(editor.state.doc)[index]! }))
    .filter(({ words, said, node }) => (said || words) && node !== editor.state.selection.$from.node(1));
  const heading = ({ words, said, index, node }: (typeof heads)[number]): SlashItem => ({
    id: `heading-${index}`, label: said || words, ...(said ? { hint: words } : {}), words: ['heading', 'section', 'question', 'biaoti', 'bt', 'timu', 'tm', words.toLowerCase().replace(/\s/gu, ''), String(node.attrs.label ?? '')],
    icon: glyph(`H${Number(node.attrs.level) - 1}`), run: () => citePlace(editor, node, 'section'),
  });
  // Without a number it is there for whoever asks for it.
  return [...works, ...heads.filter(({ said }) => said).map(heading), ...places, ...posts, ...heads.filter(({ said }) => !said).map((head) => ({ ...heading(head), rest: true })), { id: 'references', label: paper.listed ? t('Edit references') : t('Add references'), hint: 'BibTeX', words: ['bibtex', 'references', 'wenxian', 'wx'], icon: icon('plus'), run: () => addReferences(editor) }];
}
