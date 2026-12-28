// The HTML of a text as Typst, which lays it out on pages. Somebody may take the
// source away and go on in it, so it is written the way they would write it, and
// what it needs beside is said on top.

import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

import { withFootnotes } from '../../text/src/footnotes.ts';
import { wordsAround } from '../../text/src/numbering.ts';
import { attr, byClass, byTag, find, has, isElement, still, turned, whole, wordsOf, type Element } from './html.ts';
import { LOOKED } from './looks.ts';
import { MARGINS, PAPERS, placesOf, settled, type Font, type PageSetup } from './setup.ts';
import { mathsOf } from './write-maths.ts';

type Node = DefaultTreeAdapterMap['childNode'];

/** Something a text says of itself, such as which course it is for. */
export interface Fact { name: string; value: string }
export interface Page {
  title: string;
  /** What is in it, as HTML. */
  html: string;
  /** A language as HTML has it. English where nothing is said. */
  lang?: string;
  authors?: string[];
  /** The day, in words. */
  date?: string;
  /** The line under the title. Who wrote it and when, where it is left out. */
  about?: string;
  description?: string;
  /** The picture above the title. Its caption is HTML. */
  cover?: { src: string; alt?: string; caption?: string } | null;
  setup?: PageSetup | null;
  /** What stands under the title instead of `about`. */
  facts?: Fact[];
  /** How its headings count: `sections`, `questions`, or words with `{n}` in them. */
  numbering?: string;
}
/** A text in Typst. */
export interface Source { main: string; /** What its pictures are called in it, and where they are. */ pictures: Record<string, string> }

const quoted = (text: string) => `"${text.replace(/[\\"]/gu, '\\$&').replace(/\s+/gu, ' ')}"`;
/** Words that are only words. */
const plain = (text: string) => text.replace(/[\\#$*_`@<>[\]~"']/gu, '\\$&').replace(/\/(?=[/*])/gu, '\\/').replace(/-(?=[-?\d])/gu, '\\-').replace(/\.(?=\.\.)/gu, '\\.').replace(/^(\s*)([=+-]|\/|\d+\.)(?=\s|$)/u, (_, space: string, mark: string) => `${space}${mark.slice(0, -1)}\\${mark.at(-1)}`);
const label = (name: string) => (/^[\p{L}\p{N}_:.-]*[\p{L}\p{N}_-]$/u.test(name) ? `<${name}>` : `label(${quoted(name)})`);
const indented = (text: string, by = '  ') => text.replace(/\n(?=[^\n])/gu, `\n${by}`);
const letters = (text: string) => /[\p{L}\p{N}]/u.test(text);
/** Whether it ends in brackets that belong to code. What is between the first of them and the last can be anything. */
const isCode = (text: string) => /[)\]]$/u.test(text) && /(?:^|[^\\])#[\w.]+(?:\(.*(?:\)|\)\[.*\])|\[.*(?:\]|\]\(.*\)))$/su.test(text);
/** After code, what would be read as more of it. */
const joined = (parts: string[]) => parts.reduce((all, next) => `${all}${/^[([.;]/u.test(next) && isCode(all) ? ';' : ''}${next}`, '');
const fence = (text: string, least: number) => '`'.repeat(Math.max(least, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length + 1)));

const PX = 0.75;
const MM = 72 / 25.4;
const CALLED = { a4: 'a4', a5: 'a5', b5: 'iso-b5', letter: 'us-letter' };
const TINTS: Record<string, string> = { grey: '#f3f2f0', white: '#ffffff', blue: '#e9f1f8', green: '#eaf3ea', yellow: '#f9f2dc', red: '#faebe7', pink: '#f9ebf1', purple: '#f0ecf8', accent: '#f3f2f0' };
const BLOCKS = /^(?:p|h[1-6]|ul|ol|pre|blockquote|figure|table|div|details|hr|section|article)$/u;
/** Typst counts by itself. */
const isNumber = (node: Node) => isElement(node) && node.attrs.some(({ name }) => name === 'data-number');
/** One in a box, a quote or a list is counted by nobody. */
const counts = (heading: Element): boolean => { for (let at = heading.parentNode; at; at = 'parentNode' in at ? at.parentNode : null) if ('tagName' in at && (/^(?:blockquote|details|table|li|aside)$/u.test(at.tagName) || has(at, 'kg-callout-card'))) return false; return true; };
const isBlock = (node: Node) => isElement(node) && BLOCKS.test(node.tagName);

const LATIN: Record<Font, string[]> = { sans: ['Inter', 'Noto Sans SC', 'Noto Sans CJK SC'], serif: ['Source Serif 4', 'Noto Serif SC', 'Noto Serif CJK SC'], kai: ['Source Serif 4', 'LXGW WenKai', 'Noto Serif SC', 'Noto Serif CJK SC'], mono: ['Geist Mono', 'Noto Sans SC', 'Noto Sans CJK SC'] };
/** Quotation marks are as wide as a letter in Chinese and Japanese, and belong to the words elsewhere. */
const faces = ([latin, ...others]: string[], wide: boolean) => `(${wide ? `(name: ${quoted(latin!)}, covers: "latin-in-cjk")` : quoted(latin!)}, ${others.map(quoted).join(', ')})`;

/** Typst reads letters in a pattern as numbers, so the words stand beside it. */
function counting(numbering: string, lang: string): string {
  const words = wordsAround(numbering, lang);
  if (words === null) return '"1.1"';
  const around = words.split(/(\{(?:n|一)\})/u).filter(Boolean).map((part) => (part === '{n}' ? 'str(at.first())' : part === '{一}' ? 'numbering("一", at.first())' : quoted(part))).join(' + ');
  return `(..at) => {
  let at = at.pos()
  if at.len() == 1 { ${around} } else if at.len() == 2 { numbering(${/^(?:zh|ja)/iu.test(lang) ? '"（1）"' : '"(a)"'}, at.last()) }
}`;
}

/** Its pages, in Typst. `font` is for one that does not say which. */
export function toTypst({ title, html, lang = 'en', authors = [], date = '', about = [...authors, date].filter(Boolean).join(' · '), description = '', cover = null, setup = null, facts = [], numbering = '' }: Page, { font: usual = 'sans' }: { font?: Font } = {}): Source {
  const set = settled(setup);
  const font = set.font ?? usual;
  const [across, down] = PAPERS[set.paper];
  const edge = MARGINS[set.margins];
  /** What a picture may take, in points. */
  const room = (across - 2 * edge) * MM;
  const WIDE = set.columns === 2 ? (room - 18) / 2 : room;
  const TALL = (down - 2 * edge) * MM * (set.columns === 2 ? 0.4 : 0.6);
  const pictures: Record<string, string> = {};
  const called = new Map<string, string>();
  const notes = new Map<string, Element>();
  const said = new Set<string>();
  const uses = new Set<string>();

  const picture = (element: Element, width?: string): string => {
    const src = attr(element, 'src');
    if (!src) return '';
    let name = called.get(src);
    if (!name) {
      const ending = src.startsWith('data:image/svg') ? 'svg' : src.split(/[?#]/u)[0]!.match(/\.(png|jpe?g|gif|webp|svg)$/iu)?.[1]!.toLowerCase() ?? 'png';
      name = `pictures/${called.size + 1}.${ending}`;
      called.set(src, name);
      pictures[name] = src;
    }
    const [w, h] = [Number(attr(element, 'width')) * PX, Number(attr(element, 'height')) * PX];
    const by = w && h ? Math.min(WIDE, w, TALL * w / h) : 0;
    const size = width ?? (!by ? '' : by >= WIDE - 1 ? '100%' : `${Math.round(by)}pt`);
    const alt = attr(element, 'alt').trim();
    return `image(${quoted(name)}${size && `, width: ${size}`}${alt && `, alt: ${quoted(alt)}`})`;
  };

  const inline = (nodes: Node[]): string => joined(nodes.map((node, index) => {
    if (!isElement(node)) return 'value' in node && node.nodeName === '#text' ? plain(node.value.replace(/[\t\n\r ]+/gu, ' ')) : '';
    const { tagName, childNodes } = node;
    const inside = () => inline(childNodes);
    const around = (mark: string, name: string) => {
      const text = inside();
      if (!text.trim()) return text;
      const before = nodes[index - 1] ? wordsOf(nodes[index - 1]!).slice(-1) : '';
      const after = nodes[index + 1] ? wordsOf(nodes[index + 1]!).slice(0, 1) : '';
      return letters(before) || letters(after) || /^\s|\s$/u.test(text) || /^[*_]|[*_]$/u.test(text) ? `#${name}[${text}]` : `${mark}${text}${mark}`;
    };
    switch (tagName) {
      case 'strong': case 'b': return around('*', 'strong');
      case 'em': case 'i': return around('_', 'emph');
      case 'u': return `#underline[${inside()}]`;
      case 'mark': return `#highlight[${inside()}]`;
      case 'del': case 's': return `#strike[${inside()}]`;
      case 'sub': return `#sub[${inside()}]`;
      case 'sup': {
        const to = byTag(node, 'a');
        const name = to && attr(to, 'href').slice(1);
        const note = name && notes.get(name);
        if (!note) return `#super[${inside()}]`;
        if (said.has(name)) return `#footnote(<${name}>)`;
        said.add(name);
        // A gap before its name would be one in the line.
        return `#footnote[${inline(note.childNodes.filter((one) => !isElement(one) || !attr(one, 'aria-label'))).trim()}]<${name}>`;
      }
      case 'code': { const text = wordsOf(node); return !text ? '' : /^`|`$|^\s|\s$/u.test(text) || text.includes('`') ? `#raw(${JSON.stringify(text)})` : `\`${text}\``; }
      case 'br': return ' \\\n';
      case 'img': return `#box(${picture(node, attr(node, 'width') ? undefined : '1em')})`;
      case 'svg': {
        const drawn = whole({ ...node, attrs: node.attrs.some(({ name }) => name === 'xmlns') ? node.attrs : [...node.attrs, { name: 'xmlns', value: 'http://www.w3.org/2000/svg' }] });
        return `#box(${picture({ tagName: 'img', attrs: [{ name: 'src', value: `data:image/svg+xml,${encodeURIComponent(drawn)}` }, ...node.attrs.filter(({ name }) => /^(?:width|height)$/u.test(name))], childNodes: [] } as unknown as Element)})`;
      }
      case 'math': return attr(node, 'display') === 'block' ? `$ ${mathsOf(node)} $` : `$${mathsOf(node)}$`;
      case 'a': {
        const href = attr(node, 'href');
        if (/^#(?:fig|tbl|eq):/u.test(href)) { const name = decodeURI(href.slice(1)); return `#ref(${label(name)})`; }
        if (href.startsWith('#sec:') || href.startsWith('#ref-')) return `#link(${label(decodeURI(href.slice(1)))})[${inside()}]`;
        if (!/^(?:https?:|mailto:|tel:)/u.test(href)) return inside();
        const words = inside();
        return words.trim() ? wordsOf(node) === href ? `#link(${quoted(href)})` : `#link(${quoted(href)})[${words}]` : '';
      }
      case 'input': case 'style': case 'script': case 'template': return '';
      // KaTeX says each formula twice.
      default: return has(node, 'katex-html') ? '' : inside();
    }
  }));

  const caption = (element: Element | null, number: boolean): string => {
    if (!element) return '';
    // What counts it is said by Typst.
    const text = inline(element.childNodes.filter((one) => !isNumber(one))).trim();
    return text || number ? `, caption: [${text}]` : '';
  };
  const figure = (body: string, under: Element | null, id: string, kind = ''): string => {
    const name = /^(?:fig|tbl|eq):/u.test(id) ? id : '';
    const more = `${caption(under, Boolean(name))}${kind && `, kind: ${kind}`}${name ? '' : ', numbering: none'}`;
    return `#figure(${body}${more})${name && ` ${label(name)}`}`;
  };

  const list = (element: Element): string => {
    const items = element.childNodes.filter(isElement);
    const loose = items.some((item) => item.childNodes.filter((node) => isElement(node) && node.tagName === 'p').length > 1);
    let number = Number(attr(element, 'start')) || 1;
    return items.map((item, index) => {
      const box = byTag(item, 'input');
      const text = indented(blocks(item.childNodes) || '#[]');
      if (box) { uses.add('task'); return `#task(done: ${box.attrs.some(({ name }) => name === 'checked')})[${text}]`; }
      const mark = element.tagName === 'ul' ? '-' : index === 0 && number !== 1 ? `${number++}.` : '+';
      return `${mark} ${text}`;
    }).join(loose ? '\n\n' : '\n');
  };

  const table = (element: Element): string => {
    const rows: Element[] = [];
    const seek = (one: Element) => { for (const child of one.childNodes) if (isElement(child)) { if (child.tagName === 'tr') rows.push(child); else if (child.tagName !== 'caption') seek(child); } };
    seek(element);
    const cells = rows.map((row) => row.childNodes.filter(isElement));
    const count = Math.max(1, ...cells.map((row) => row.reduce((sum, cell) => sum + (Number(attr(cell, 'colspan')) || 1), 0)));
    const sideOf = (cell?: Element) => (cell ? attr(cell, 'style').match(/text-align:\s*(left|center|right)/u)?.[1] : undefined);
    const sides = Array.from({ length: count }, (_, at) => sideOf(cells[0]?.[at]) ?? 'start');
    const say = (cell: Element, at: number): string => {
      const text = blocks(cell.childNodes);
      const [across, down, side] = [Number(attr(cell, 'colspan')) || 1, Number(attr(cell, 'rowspan')) || 1, sideOf(cell)];
      const more = [across > 1 && `colspan: ${across}`, down > 1 && `rowspan: ${down}`, side && side !== sides[at] && `align: ${side}`].filter(Boolean);
      return `${more.length ? `table.cell(${more.join(', ')})` : ''}[${text}]`;
    };
    const lines = cells.map((row) => row.map(say).join(', '));
    const isHead = cells[0]?.length && cells[0].every(({ tagName }) => tagName === 'th');
    const head = isHead ? [`  table.header(${lines.shift()}),`] : [];
    const same = new Set(sides).size === 1 ? sides[0]! : `(${sides.join(', ')},)`;
    const id = attr(element, 'id');
    const under = byTag(element, 'caption');
    const body = `table(\n  columns: ${count},\n  align: ${same},\n${[...head, ...lines.map((line) => `  ${line},`)].join('\n')}\n)`;
    const drawn = count > 7 ? `{\n  set text(0.8em)\n  set table(inset: (x: 3pt, y: 4pt))\n  ${body}\n}` : body;
    return under || id ? figure(drawn, under, id, 'table') : `#align(center, ${drawn})`;
  };

  const leads = (element: Element) => `#align(center, text(0.9em)[${inline(element.childNodes).trim()}])`;
  const card = (fill: string, inside: string) => { uses.add('card'); return `#card(${fill === '#ffffff' ? '' : `fill: rgb(${quoted(fill)})`})[\n  ${indented(inside)}\n]`; };
  const part = (element: Element, name: string) => { const one = byClass(element, name); return one ? wordsOf(one).trim() : ''; };

  const block = (element: Element): string => {
    const { tagName, childNodes } = element;
    const side = /^(?:p|h[1-6])$/u.test(tagName) ? attr(element, 'style').match(/text-align:\s*(center|right)/u)?.[1] : undefined;
    if (side) {
      const text = block({ ...element, attrs: element.attrs.filter(({ name }) => name !== 'style') });
      return text && `#align(${side})[\n  ${indented(text)}\n]`;
    }
    if (/^h[1-6]$/u.test(tagName)) {
      const id = attr(element, 'id');
      const own = childNodes.filter((one) => !isNumber(one));
      const [level, words, name] = [Math.max(1, Number(tagName[1]) - highest + 1), inline(own).trim(), id.startsWith('sec:') ? ` ${label(id)}` : ''];
      return numbering && !(marked.length ? own.length < childNodes.length : counts(element)) ? `#heading(level: ${level}, numbering: none)[${words}]${name}` : `${'='.repeat(level)} ${words}${name}`;
    }
    if (tagName === 'p' && has(element, 'leads')) return leads(element);
    if (tagName === 'p') {
      const text = inline(childNodes).trim().replace(/^\\\n/u, '');
      // Lines that were broken by hand begin where the others do.
      return set.indent && find(element, (one) => one.tagName === 'br') ? `#par(first-line-indent: 0pt)[\n  ${indented(text)}\n]` : text;
    }
    if (tagName === 'hr') return '#line(length: 100%, stroke: 0.5pt + luma(210))';
    if (has(element, 'references')) {
      uses.add('work');
      const numbers = tagName === 'ol';
      return childNodes.filter(isElement).map((work, index) => `#work(${numbers ? `[\\[${index + 1}\\]]` : 'none'})[${inline(work.childNodes).trim()}] ${label(attr(work, 'id'))}`).join('\n');
    }
    if (has(element, 'notes')) return '';
    if (tagName === 'ul' || tagName === 'ol') return list(element);
    if (tagName === 'pre') {
      const code = byTag(element, 'code') ?? element;
      const text = wordsOf(code).replace(/\n$/u, '');
      const marks = fence(text, 3);
      const language = attr(code, 'class').match(/language-([\w+-]+)/u)?.[1] ?? '';
      return `${marks}${language}\n${text}\n${marks}`;
    }
    if (tagName === 'blockquote') return `#quote(block: true)[\n  ${indented(blocks(childNodes))}\n]`;
    if (tagName === 'table') return table(element);
    if (tagName === 'details') {
      const head = byTag(element, 'summary');
      return [head && `*${inline(head.childNodes).trim()}*`, blocks(childNodes.filter((node) => node !== head))].filter(Boolean).join('\n\n');
    }
    if (tagName === 'div' && has(element, 'math')) {
      const math = byTag(element, 'math');
      const id = attr(element, 'id');
      if (!math) return `#align(center, raw(${quoted(wordsOf(element))}))`;
      return id ? `#math.equation(block: true, numbering: "(1)", $ ${mathsOf(math)} $) ${label(id)}` : `$ ${mathsOf(math)} $`;
    }
    if (has(element, 'kg-gallery-row') || has(element, 'kg-gallery-container')) {
      const rows = has(element, 'kg-gallery-row') ? [element] : childNodes.filter(isElement);
      return `#stack(spacing: 5pt, ${rows.map((row) => {
        const all = row.childNodes.filter(isElement).map((cell) => ({ cell, img: cell.tagName === 'img' ? cell : byTag(cell, 'img') })).filter(({ img }) => img);
        const wides = all.map(({ img }) => { const [w, h] = [Number(attr(img!, 'width')), Number(attr(img!, 'height'))]; return `${w && h ? (w / h).toFixed(3) : 1}fr`; });
        const under = all.map(({ cell }) => part(cell, 'kg-gallery-caption'));
        return `grid(columns: (${wides.join(', ')},), gutter: 5pt, ${all.map(({ img }) => picture(img!, '100%')).join(', ')}${under.some(Boolean) ? `, ${under.map((words) => `align(center, text(0.85em, fill: luma(100))[${plain(words)}])`).join(', ')}` : ''})`;
      }).join(', ')})`;
    }
    if (tagName === 'figure' && !find(element, (one) => /\bkg-(?:bookmark|file-card)-container\b/u.test(attr(one, 'class')))) {
      const under = byTag(element, 'figcaption');
      const id = attr(element, 'id');
      const rest = childNodes.filter((node) => node !== under);
      const [img, more] = [byTag(element, 'img'), find(element, (one) => has(one, 'kg-gallery-row') || has(one, 'kg-gallery-container') || (one.tagName !== 'img' && one.tagName !== 'figcaption' && isBlock(one)))];
      if (img && !more) {
        const link = find(element, (one) => one.tagName === 'a' && Boolean(byTag(one, 'img')));
        const drawn = picture(img);
        return figure(link && /^https?:/u.test(attr(link, 'href')) ? `link(${quoted(attr(link, 'href'))}, ${drawn})` : drawn, under, id);
      }
      const body = blocks(rest);
      return under || id ? figure(`[\n  ${indented(body)}\n]`, under, id, 'image') : body;
    }
    if (has(element, 'kg-callout-card')) {
      const emoji = part(element, 'kg-callout-emoji');
      const text = blocks(byClass(element, 'kg-callout-text')?.childNodes ?? []);
      return card(TINTS[attr(element, 'class').match(/kg-callout-card-(\w+)/u)?.[1] ?? 'grey'] ?? TINTS.grey!, emoji ? `${plain(emoji)} ${text}` : text);
    }
    const below = byTag(element, 'figcaption');
    const under = below ? `\n\n#align(center, text(0.88em, fill: luma(90))[${inline(below.childNodes).trim()}])` : '';
    const mark = byClass(element, 'kg-bookmark-container') ?? (has(element, 'kg-bookmark-container') ? element : null);
    if (mark) {
      const from = [part(mark, 'kg-bookmark-author'), part(mark, 'kg-bookmark-publisher')].filter(Boolean).join(' · ');
      const more = [part(mark, 'kg-bookmark-description'), from].filter(Boolean).map((words) => `#text(0.85em, fill: luma(100))[${plain(words)}]`);
      return card('#ffffff', [`#link(${quoted(attr(mark, 'href'))})[*${plain(part(mark, 'kg-bookmark-title'))}*]`, ...more].join(' \\\n')) + under;
    }
    const file = byClass(element, 'kg-file-card-container') ?? (has(element, 'kg-file-card-container') ? element : null);
    if (file) {
      const size = part(file, 'kg-file-card-filesize');
      const name = plain(part(file, 'kg-file-card-title') || attr(file, 'download') || attr(file, 'href'));
      return `#align(center, text(0.9em)[${/^https?:/u.test(attr(file, 'href')) ? `#link(${quoted(attr(file, 'href'))})[${name}]` : name}${size && ` (${plain(size)})`}])`;
    }
    if (has(element, 'kg-button-card')) return leads(element);
    return blocks(childNodes);
  };

  /** Paragraphs of what stands loose between them. */
  function blocks(nodes: Node[]): string {
    const all: string[] = [];
    let loose: Node[] = [];
    let before = '';
    const settle = () => { const text = inline(loose).trim(); if (text) { all.push(text); before = ''; } loose = []; };
    for (const node of nodes) {
      const holds = isElement(node) && !isBlock(node) && node.childNodes.some(isBlock);
      if (holds) { settle(); all.push(blocks((node as Element).childNodes)); before = ''; continue; }
      if (!isBlock(node)) { loose.push(node); continue; }
      settle();
      const element = node as Element;
      const text = block(element);
      if (!text) continue;
      // Two lists that touch are one to Typst.
      if (/^[uo]l$/u.test(element.tagName) && before === element.tagName) all.push('#[]');
      all.push(text);
      before = element.tagName;
    }
    settle();
    return all.filter(Boolean).join('\n\n');
  }

  /** Headings that have their number already say with it which of them count. */
  const marked = [...html.matchAll(/<h([1-6])\b[^>]*><span data-number>/gu)].map(([, level]) => Number(level));
  /** Where nothing counts, a heading that begins further down stays there. */
  const highest = marked.length ? Math.min(...marked) : /<h1\b/u.test(html) ? 1 : 2;
  const root = parseFragment(withFootnotes(turned(html, still)));
  const end = root.childNodes.filter(isElement).find((one) => has(one, 'notes'));
  for (const note of end?.childNodes.filter(isElement) ?? []) notes.set(attr(note, 'id'), note);
  if (cover) uses.add('cover');
  const top = cover ? figure(picture({ tagName: 'img', attrs: [{ name: 'src', value: cover.src }, { name: 'alt', value: cover.alt ?? '' }], childNodes: [] } as unknown as Element).replace(/^image/u, 'cover'), cover.caption ? { childNodes: parseFragment(cover.caption).childNodes } as Element : null, '') : '';
  const body = blocks(root.childNodes);

  const [code = 'en', place = ''] = lang.toLowerCase().split('-');
  const region = code === 'zh' ? (/hant|tw|hk|mo/u.test(lang.toLowerCase()) ? 'tw' : 'cn') : /^[a-z]{2}$/u.test(place) ? place : '';
  const wide = /^(?:zh|ja|ko)$/u.test(code);
  const list_ = (all: string[]) => `(${all.map(quoted).join(', ')}${all.length === 1 ? ',' : ''})`;
  const helpers: Record<string, string> = {
    cover: `#let cover(..given) = layout(room => {
  let whole = image(..given, width: room.width)
  if measure(whole).height > 95mm { image(..given, height: 95mm) } else { whole }
})`,
    card: '#let card(fill: white, body) = block(width: 100%, fill: fill, stroke: 0.5pt + luma(225), radius: 3pt, inset: (x: 11pt, y: 9pt), above: 1.4em, below: 1.4em, body)',
    task: `#let task(done: false, body) = grid(columns: (1.4em, 1fr),
  box(width: 0.8em, height: 0.8em, baseline: 0.08em, stroke: 0.6pt + luma(120), radius: 1.5pt, fill: if done { luma(60) }, if done { place(center + horizon, curve(stroke: 1pt + white, curve.move((0pt, 0.22em)), curve.line((0.17em, 0.4em)), curve.line((0.48em, 0pt)))) }),
  body)`,
    work: `#let work(number, body) = figure(kind: "work", supplement: none, numbering: none, {
  set text(0.9em)
  if number == none { par(hanging-indent: 1.6em, body) } else { grid(columns: (2em, 1fr), number, body) }
})
#show figure.where(kind: "work"): it => align(start, block(above: 0.7em, below: 0.7em, it.body))`,
  };
  const pitch = (wide ? 1.3 : 1.2) * set.spacing - 0.7;
  const gap = set.indent ? pitch : pitch + 0.42;
  const em = (size: number) => `${Number(size.toFixed(3))}em`;
  /** A line at an edge of the page. */
  const edgeOf = (line: string): string => {
    const [left, middle, right] = placesOf(line).map((pieces) => joined(pieces.map((piece) => (typeof piece === 'string' ? plain(piece)
      : piece.blank === 'page' ? '#counter(page).display("1")' : piece.blank === 'pages' ? '#counter(page).final().first()' : plain({ title, author: authors.join(', '), date }[piece.blank])))));
    if (!left && !middle && !right) return 'none';
    const said = !left && !right ? `align(center)[${middle}]` : `grid(columns: (1fr, auto, 1fr), align: (left, center, right), [${left}], [${middle}], [${right}])`;
    return `context { set text(0.86em, fill: luma(100)); ${said} }`;
  };
  // On the page with the title it would say the same twice.
  const header = edgeOf(set.header);
  const told = facts.filter(({ value }) => value.trim()).map(({ name, value }) => ({ name: plain(name), value: plain(value) }));
  const look = LOOKED[set.look]({ title: plain(title), about: plain(about), authors: authors.map(plain), date: about && plain(date), description: plain(description), facts: told, picture: top, wide, size: set.size, isAsking: Boolean(numbering && wordsAround(numbering, lang) !== null) });
  const opening = set.cover ? `${look.cover}\n#pagebreak()` : [set.indent && '#set par(first-line-indent: 0pt)', look.opening].filter(Boolean).join('\n\n');
  // Over both columns.
  const over = set.cover ? opening : set.columns === 1 ? (set.indent ? `#block(width: 100%)[\n${opening}\n]` : opening) : `#place(top, scope: "parent", float: true, clearance: 1.6em, block(width: 100%)[\n${opening}\n])`;
  // For whatever reads it again: all above it is told here, and the text begins below.
  const itself = [set.look !== 'plain' && `look: ${quoted(set.look)}`, facts.length > 0 && `facts: (${facts.map(({ name, value }) => `(${quoted(name)}, ${quoted(value)}), `).join('').trimEnd()})`].filter(Boolean).join(', ');
  const main = `#set document(title: ${quoted(title)}${authors.length ? `, author: ${list_(authors)}` : ''}${description ? `, description: ${quoted(description)}` : ''})
#set page(paper: ${quoted(CALLED[set.paper])}, margin: (${look.beside ? `left: ${edge + look.beside}mm, right: ${edge}mm` : `x: ${edge}mm`}, y: ${edge + 2}mm)${set.columns === 2 ? ', columns: 2' : ''}, header: ${header === 'none' ? header : header.replace('context {', 'context if counter(page).get().first() > 1 {')}, footer: ${edgeOf(set.footer)})${set.columns === 2 ? '\n#set columns(gutter: 18pt)' : ''}
#set text(font: ${faces(LATIN[font], wide)}, size: ${set.size}pt, lang: ${quoted(code)}${region ? `, region: ${quoted(region)}` : ''})
#set par(justify: true, leading: ${em(pitch)}, spacing: ${em(gap)}${set.indent ? ', first-line-indent: (amount: ' + (wide ? '2em' : '1.5em') + ', all: true)' : ''})${numbering ? `\n#set heading(numbering: ${counting(numbering, lang)})` : ''}${set.indent ? '\n#show selector.or(align, enum, figure, footnote.entry, grid, list, table): set par(first-line-indent: 0pt)' : ''}
#set list(indent: 0.5em, marker: ([•], [◦], [–]))
#set enum(indent: 0.5em)
#set table(stroke: none, inset: (x: 7pt, y: 5.5pt))
#set table.hline(stroke: 0.5pt)
#show table: set text(0.92em)
#show table: set par(justify: false)
#set table(stroke: (_, y) => (top: if y == 0 { 0.9pt } else if y == 1 { 0.6pt } else { 0.4pt + luma(215) }, bottom: 0.9pt))
#show table.cell.where(y: 0): strong
${look.headings}
#show math.equation: set text(font: ("STIX Two Math", "New Computer Modern Math", ${quoted(LATIN[font][1]!)}))
#show raw: set text(1.12em, font: ("Geist Mono", "DejaVu Sans Mono", ${LATIN.sans.slice(1).map(quoted).join(', ')}))
#show raw.where(block: true): it => block(width: 100%, fill: luma(247), radius: 3pt, inset: 10pt, {
  set text(0.92em)
  set par(justify: false, leading: 0.7em)
  it
})
${look.quotes}
#show quote.where(block: true): set block(spacing: ${em(pitch + 0.42)})
#show figure: set block(above: 1.6em, below: 1.6em)
#show figure.where(kind: table): set block(breakable: true)
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.where(kind: table): it => { show figure.caption: block.with(sticky: true); it }
#show figure.caption: set text(0.88em, fill: luma(90))
#set highlight(fill: rgb("#fbeeb4"))
#show link: set text(fill: rgb("#2f5d8a"))
#show link: it => if type(it.dest) == str { it } else { text(fill: black, it) }
#show emph: set text(font: ${faces([LATIN[font][0]!, 'LXGW WenKai', ...LATIN[font].slice(1)], wide)})${wide ? `\n#show regex("[A-Za-z]’[A-Za-z]"): set text(font: ${quoted(LATIN[font][0]!)})` : ''}
${[...uses].map((name) => helpers[name]).join('\n')}

${[over, set.contents && `#outline()${set.cover ? '\n#pagebreak()' : '\n#v(1.5em)'}`, itself && `#metadata((${itself})) <paper>`, body].filter(Boolean).join('\n\n')}
`;
  return { main, pictures };
}
