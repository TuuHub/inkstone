// What a text of several parts counts: its figures, tables and formulas that
// have a name, and the works it refers to in the order it does. None of these
// numbers is in the text itself, so they are right wherever something is moved.

import { Node, type JSONContent, type MarkdownToken } from '@tiptap/core';

import { kindOf, placed, plainTex, readDisplay, readInline, type Kind } from './maths.ts';
import { numbersOf, typedIn, type Numbered, type Numbering } from './numbering.ts';
import { lineOf, readBibtex, shortly, yearOf, type Work } from './works.ts';

/** An attribute that only the rules below read. */
const own = <T>(value: T) => ({ default: value, rendered: false, parseHTML: () => null });
const string = (value: unknown) => (typeof value === 'string' ? value : '');
const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);

export type Style = 'numbers' | 'authors';

// --- Counting ----------------------------------------------------------------------

/** What counts by itself, beside the headings. */
type Counted = Exclude<Kind, 'section'>;
const KINDS: Record<string, Counted> = { figure: 'figure', gallery: 'figure', widget: 'figure', video: 'figure', table: 'table', equation: 'equation' };
const NAMES: Record<string, Record<Counted, string>> = {
  zh: { figure: '图 {n}', table: '表 {n}', equation: '式 ({n})' }, ja: { figure: '図 {n}', table: '表 {n}', equation: '式 ({n})' }, ko: { figure: '그림 {n}', table: '표 {n}', equation: '식 ({n})' },
  de: { figure: 'Abbildung {n}', table: 'Tabelle {n}', equation: 'Gleichung ({n})' }, fr: { figure: 'Figure {n}', table: 'Tableau {n}', equation: 'Équation ({n})' }, es: { figure: 'Figura {n}', table: 'Tabla {n}', equation: 'Ecuación ({n})' },
  en: { figure: 'Figure {n}', table: 'Table {n}', equation: 'Equation ({n})' },
};
/** By the language of the text, not of the app. */
export const nameOf = (kind: Counted, n: number, lang = ''): string => (NAMES[lang.split('-')[0]!] ?? NAMES.en!)[kind].replace('{n}', String(n));

export interface Place { kind: Counted; n: number; caption: string }
/** A heading of the text itself, and not in a box or a quote within it. */
export interface Head extends Numbered { label: string; words: string }
export interface Reference { key: string; said: string; about: string; isLost: boolean }

let last: { source: string; works: Work[] } | null = null;
const worksIn = (source: string): Work[] => {
  if (last?.source !== source) last = { source, works: readBibtex(source) };
  return last.works;
};

export class Paper {
  readonly places = new Map<string, Place>();
  readonly works = new Map<string, Work>();
  /** The keys of what is referred to, the first first. */
  readonly cited: string[] = [];
  style: Style = 'numbers';
  /** Whether there is a list for what is referred to. */
  listed = false;
  /** In their order. */
  heads: Head[] = [];
  private counts: Record<Counted, number> = { figure: 0, table: 0, equation: 0 };

  constructor(readonly lang = '', readonly numbering: Numbering = '') {}

  /** All its headings at once: the highest among them is where counting begins. */
  count(heads: { level: number; label: string; words: string }[]): void {
    const numbers = numbersOf(heads.map(({ level }) => level), this.numbering, this.lang);
    this.heads = heads.map(({ label, words }, index) => ({ label, words, ...numbers[index]! }));
  }

  see(type: string, attrs: Record<string, unknown>, caption = ''): void {
    if (type === 'cite') {
      for (const key of keysOf(attrs.to)) if (!kindOf(key) && !this.cited.includes(key)) this.cited.push(key);
    } else if (type === 'references') {
      if (!this.listed) this.style = attrs.style === 'authors' ? 'authors' : 'numbers';
      this.listed = true;
      for (const work of worksIn(string(attrs.bibtex))) if (!this.works.has(work.key)) this.works.set(work.key, work);
    } else {
      const kind = KINDS[type];
      const label = string(attrs.label);
      if (!kind || !label || this.places.has(label)) return;
      this.places.set(label, { kind, n: (this.counts[kind] += 1), caption: caption || string(attrs.caption) });
    }
  }

  /** What the list has: only what the text refers to. */
  get list(): Work[] {
    const found = this.cited.flatMap((key) => this.works.get(key) ?? []);
    return this.style === 'numbers' ? found : found.sort((a, b) => shortly(a).localeCompare(shortly(b)) || yearOf(a).localeCompare(yearOf(b)));
  }

  numberOf(label: unknown): string {
    const place = this.places.get(string(label));
    return place ? nameOf(place.kind, place.n, this.lang) : '';
  }

  refer(key: string): Reference {
    const place = this.places.get(key);
    if (place) return { key, said: nameOf(place.kind, place.n, this.lang), about: place.caption, isLost: false };
    const head = kindOf(key) === 'section' && this.heads.find(({ label }) => label === key);
    if (head) return { key, said: head.said || head.words.trim() || '?', about: head.words, isLost: false };
    const work = this.works.get(key);
    if (!work) return { key, said: '?', about: '', isLost: true };
    const { before, title, venue, after } = lineOf(work);
    const about = `${before}${title}. ${venue}${after}`;
    if (this.style === 'authors') return { key, said: [shortly(work), yearOf(work)].filter(Boolean).join(', '), about, isLost: false };
    return { key, said: String(this.cited.filter((one) => this.works.has(one)).indexOf(key) + 1), about, isLost: false };
  }

  /** As it reads in the text, with whatever `as` makes of each. */
  said(to: unknown, as: (reference: Reference) => string = ({ said }) => said): string {
    const all = keysOf(to).map((key) => this.refer(key));
    const works = all.filter(({ key }) => !kindOf(key));
    // `[1, 2]` and not `[2, 1]`. One that is lost comes last.
    if (this.style === 'numbers') works.sort((a, b) => (Number(a.said) || Infinity) - (Number(b.said) || Infinity) || 0);
    const places = all.filter(({ key }) => kindOf(key));
    const wide = /^(?:zh|ja)/u.test(this.lang);
    const [open, close] = this.style === 'authors' ? (wide ? ['（', '）'] : ['(', ')']) : ['[', ']'];
    return [places.map(as).join(wide ? '、' : ', '), works.length ? `${open}${works.map(as).join(this.style === 'authors' ? (wide ? '；' : '; ') : ', ')}${close}` : ''].filter(Boolean).join(' ');
  }
}

export const keysOf = (to: unknown): string[] => string(to).split(',').map((key) => key.trim()).filter(Boolean);

const wordsIn = (node: JSONContent): string => node.text ?? (node.content ?? []).map(wordsIn).join('');
/** The headings of the text itself. */
export const headsIn = (content: JSONContent[]) => content.filter(({ type }) => type === 'heading').map((node) => ({ level: Number(node.attrs?.level) || 2, label: string(node.attrs?.label), words: wordsIn(node) }));

/** A text whose headings count themselves, without the numbers somebody wrote before them. */
export function uncounted(content: JSONContent[], numbering: Numbering, lang: string): JSONContent[] {
  if (!numbering) return content;
  const heads = headsIn(content);
  const typed = typedIn(heads.map(({ words }) => words), numbersOf(heads.map(({ level }) => level), numbering, lang));
  let index = 0;
  return content.map((node) => {
    if (node.type !== 'heading') return node;
    let left = typed[index++]!;
    if (!left) return node;
    return { ...node, content: (node.content ?? []).flatMap((one) => {
      const text = one.text ?? '';
      const cut = Math.min(left, text.length);
      left -= cut;
      return cut === 0 ? [one] : cut < text.length ? [{ ...one, text: text.slice(cut) }] : [];
    }) };
  });
}

export function readPaper(content: JSONContent[], lang = '', numbering: Numbering = ''): Paper {
  const paper = new Paper(lang, numbering);
  paper.count(headsIn(content));
  const walk = (node: JSONContent) => {
    paper.see(node.type ?? '', node.attrs ?? {}, node.type === 'table' ? '' : KINDS[node.type ?? ''] ? wordsIn(node) : '');
    node.content?.forEach(walk);
  };
  content.forEach(walk);
  return paper;
}

// --- As HTML ------------------------------------------------------------------------

/** An address inside the page. */
const anchor = (key: string) => (kindOf(key) ? key : `ref-${key}`);
export const citeHtml = (paper: Paper, to: unknown): string => `<span class="cite">${paper.said(to, ({ key, said, isLost }) => (isLost ? escape(said) : `<a href="#${escape(encodeURI(anchor(key)))}">${escape(said)}</a>`))}</span>`;
export function lineHtml(work: Work): string {
  const { before, title, href, venue, after } = lineOf(work);
  return `${escape(before)}${href ? `<a href="${escape(href)}">${escape(title)}</a>` : escape(title)}.${venue ? ` <em>${escape(venue)}</em>` : ''}${escape(venue ? after : after ? ` ${after.replace(/^, /u, '')}` : '')}${venue || after ? '.' : ''}`;
}
export const listHtml = (paper: Paper): string => {
  const { list, style } = paper;
  if (!list.length) return '';
  const tag = style === 'numbers' ? 'ol' : 'ul';
  return `<${tag} class="references">${list.map((work) => `<li id="${escape(anchor(work.key))}">${lineHtml(work)}</li>`).join('')}</${tag}>`;
};
/** Told apart from the words after it, for when it comes back from a page. */
export const numberHtml = (said: string): string => `<strong data-number>${said}</strong>`;
/** Before a heading, with what stands between them. A browser that takes the text back in leaves it out, since it counts by itself. */
export const countHtml = ({ number, after }: Numbered, more: boolean): string => (number ? `<span data-number>${escape(number)}${more ? after : ''}</span>` : '');
/** The number before what a figure says. */
export const numbered = (html: string, paper: Paper): string =>
  html.replace(/(<figure [^>]*?\bid="(fig:[^"]+)"(?:(?!<\/figure>)[\s\S])*?<figcaption>)/gu, (whole, _, label: string) => { const said = paper.numberOf(label); return said ? `${whole}${numberHtml(said)} ` : whole; });

// --- The nodes ----------------------------------------------------------------------

/** What TeX some markup from elsewhere was drawn from. */
const texIn = (element: Element): string => element.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() || element.getAttribute('data-tex') || (element.matches('math') ? element.getAttribute('alttext') ?? '' : '');
const nothing = (element: globalThis.Node): HTMLElement => element.ownerDocument!.createElement('div');

/**
 * What a formula was written as, where that was Typst. `tex` always says the
 * same in LaTeX, and is what everything but the editor reads. Where the two no
 * longer agree, because somebody changed the LaTeX, only that counts.
 */
const inTypst = (typst: unknown) => (typeof typst === 'string' ? { 'data-typst': typst } : {});

export const MathNode = Node.create({
  name: 'math',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({ tex: own(''), typst: own(null as string | null) }),
  parseHTML: () => [
    { tag: 'span[data-tex]', priority: 90, getAttrs: (element) => ({ tex: element.getAttribute('data-tex'), typst: element.getAttribute('data-typst') }) },
    ...['span.math', 'span.katex', 'span.mwe-math-element', 'mjx-container', 'math'].map((tag) => ({
      tag, priority: 85, getAttrs: (element: HTMLElement) => { const tex = texIn(element); return tex ? { tex } : false; },
    })),
  ],
  renderHTML: ({ node }) => ['span', { class: 'math', 'data-tex': String(node.attrs.tex), ...inTypst(node.attrs.typst) }, `$${String(node.attrs.tex)}$`],
  renderText: ({ node }) => `$${String(node.attrs.tex)}$`,

  markdownTokenName: 'math',
  markdownTokenizer: {
    name: 'math',
    level: 'inline',
    start: (source: string) => source.search(/\$|\\\(/u),
    tokenize(source: string) {
      const found = readInline(source);
      return found ? { type: 'math', raw: found.raw, text: found.tex } as MarkdownToken : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('math', { tex: String(token.text ?? '') }),
  renderMarkdown: (node) => `$${String(node.attrs?.tex ?? '').replace(/\s*\n\s*/gu, ' ')}$`,
});

export const EquationNode = Node.create({
  name: 'equation',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes: () => ({ tex: own(''), typst: own(null as string | null), /** Its name here. With one it has a number. */ label: own('') }),
  parseHTML: () => [
    { tag: 'div[data-tex]', priority: 90, getAttrs: (element) => ({ tex: element.getAttribute('data-tex'), typst: element.getAttribute('data-typst'), label: string(element.getAttribute('data-label')) }) },
    ...['div.math', 'span.katex-display', 'mjx-container[display="true"]', 'math[display="block"]'].map((tag) => ({
      tag, priority: 88, contentElement: nothing, getAttrs: (element: HTMLElement) => { const tex = texIn(element); return tex ? { tex, label: kindOf(element.id) ? element.id : '' } : false; },
    })),
  ],
  renderHTML: ({ node }) => ['div', { class: 'math', 'data-tex': String(node.attrs.tex), ...inTypst(node.attrs.typst), ...(node.attrs.label ? { 'data-label': String(node.attrs.label) } : {}) }, `$$${String(node.attrs.tex)}$$`],
  renderText: ({ node }) => `$$\n${String(node.attrs.tex)}\n$$`,

  markdownTokenName: 'equation',
  markdownTokenizer: {
    name: 'equation',
    level: 'block',
    // At the start of a line, and the first one here is not.
    start: (source: string) => { const at = source.search(/\n {0,3}(?:\$\$|\\\[|\\begin\{)/u); return at < 0 ? at : at + 1; },
    tokenize(source: string) {
      const found = readDisplay(source);
      return found ? { type: 'equation', raw: found.raw, text: found.tex, label: found.label } as MarkdownToken : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('equation', { tex: String(token.text ?? ''), label: token.label ? placed(String(token.label), 'equation') : '' }),
  renderMarkdown: (node) => `$$\n${plainTex(String(node.attrs?.tex ?? '')).tex}\n$$${node.attrs?.label ? ` {#${String(node.attrs.label)}}` : ''}`,
});

const CITE = /^\[(@[^\s;,[\]()]+(?:\s*[;,]\s*@[^\s;,[\]()]+)*)\](?!\()/u;
const LATEX_CITE = /^\\(?:cite[pt]?|parencite|textcite|autocite|ref|cref|Cref|eqref|autoref)\*?(?:\[[^\]\n]*\])*\{([^{}\n]+)\}/u;

export const CiteNode = Node.create({
  name: 'cite',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes: () => ({ /** Keys of works, or names of figures, tables and formulas, with commas between them. */ to: own('') }),
  parseHTML: () => [{ tag: ':is(strong, span)[data-number]', priority: 200, ignore: true }, { tag: 'span[data-cite]', priority: 90, getAttrs: (element) => ({ to: element.getAttribute('data-cite') }) }],
  renderHTML: ({ node }) => ['span', { class: 'cite', 'data-cite': String(node.attrs.to) }],
  renderText: ({ node }) => `[${keysOf(node.attrs.to).map((key) => `@${key}`).join('; ')}]`,

  markdownTokenName: 'cite',
  markdownTokenizer: {
    name: 'cite',
    level: 'inline',
    start: (source: string) => source.search(/\[@|\\(?:cite|parencite|textcite|autocite|ref|cref|Cref|eqref|autoref)/u),
    tokenize(source: string) {
      const [raw, keys] = source.match(CITE) ?? source.match(LATEX_CITE) ?? [];
      return raw ? { type: 'cite', raw, text: keys!.split(/[;,]/u).map((key) => key.trim().replace(/^@/u, '')).filter(Boolean).map((key) => placed(key)).join(',') } as MarkdownToken : undefined;
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('cite', { to: String(token.text ?? '') }),
  renderMarkdown: (node) => `[${keysOf(node.attrs?.to).map((key) => `@${key}`).join('; ')}]`,
});

export const REFERENCES = /^bibtex\s+references(\s+authors)?$/u;
export const ReferencesNode = Node.create({
  name: 'references',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes: () => ({ bibtex: own(''), style: own<Style>('numbers') }),
  parseHTML: () => [{ tag: 'pre[data-bibtex]', priority: 100, getAttrs: (element) => ({ bibtex: element.getAttribute('data-bibtex'), style: element.getAttribute('data-style') === 'authors' ? 'authors' : 'numbers' }) }],
  renderHTML: ({ node }) => ['pre', { 'data-bibtex': String(node.attrs.bibtex), 'data-style': String(node.attrs.style) }, String(node.attrs.bibtex)],
  renderText: ({ node }) => String(node.attrs.bibtex),
  renderMarkdown: (node) => `\`\`\`bibtex references${node.attrs?.style === 'authors' ? ' authors' : ''}\n${string(node.attrs?.bibtex).trim()}\n\`\`\``,
});

export const paperNodes = () => [MathNode, EquationNode, CiteNode, ReferencesNode];

/** Dollar signs in plain words, so that they are not read as a formula again. To be called on whatever writes Markdown. */
export function keepDollars(manager: unknown): void {
  const writer = manager as { escapeMarkdownSyntax: (text: string) => string };
  const usual = writer.escapeMarkdownSyntax.bind(writer);
  writer.escapeMarkdownSyntax = (text) => {
    // One that is left alone could end what the next begins.
    const signs = [...text.matchAll(/\$/gu)].some(({ index }) => text[index + 1] === '$' || readInline(text.slice(index)));
    const said = signs ? usual(text).replaceAll('$', '\\$') : usual(text);
    // An escaped bracket would begin a formula.
    return readDisplay(said) ? said.replace('\\[', '&#91;') : said;
  };
}
