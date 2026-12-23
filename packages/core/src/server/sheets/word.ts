// A text as a Word document: headings that Word knows as headings, notes at the
// foot of the page, formulas that can be edited there. The `docx` package
// writes it, and reads HTML by itself; what is done here is to say in plain
// HTML what the blocks of a text are, and how it all looks.

import { AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, LineRuleType, Packer, PageBreak, PageNumber, Paragraph, SectionType, TableOfContents, TabStopType, TextRun, type IParagraphStyleOptions } from 'docx';
import { htmlToContent, type HtmlImage } from 'docx/html';

import { dirOf, type Fact, type SettingsFields } from '../../shared/model.ts';
import { withFootnotes } from '../../../../text/src/footnotes.ts';
import { coloured } from '../coloured.ts';
import { attr, byClass, byTag, escape, find, has, isElement, link, opened, still, turned, whole, wordsOf, type Element, type Turn } from '../../../../typst/src/html.ts';
import { MARGINS, PAPERS, placesOf, settled, type PageSetup } from '../../../../typst/src/setup.ts';

/** What stands in a file, whichever kind it is. */
export interface Sheet {
  title: string;
  /** Who wrote it and when, in the words of its language. */
  about: string;
  /** The day in it. */
  date: string;
  authors: string[];
  description: string;
  lang: string;
  cover: { src: string; alt: string; caption: string } | null;
  html: string;
  setup: PageSetup | null;
  /** What it says of itself under its title, instead of `about`. */
  facts?: Fact[];
  /** How its headings count, which `html` has done already. */
  numbering?: string;
}
export interface Picture { data: Uint8Array; w: number; h: number }

const CM = 567;
/** The highest a picture gets, in pixels of 96 to the inch. */
const TALL = 560;
const INK = '262523';
const SOFT = '6E6B65';

type Face = SettingsFields['font'];
/** Faces that come with Word, or with the machines it is on. */
function facesFor(font: Face, lang: string) {
  const [code] = lang.split('-');
  const old = /^zh-(?:hant|tw|hk|mo)/iu.test(lang);
  const far = code === 'ja' ? { sans: 'Yu Gothic', serif: 'Yu Mincho', kai: 'Yu Mincho' } : code === 'ko' ? { sans: 'Malgun Gothic', serif: 'Batang', kai: 'Batang' }
    : old ? { sans: 'Microsoft JhengHei', serif: 'PMingLiU', kai: 'DFKai-SB' } : { sans: 'Microsoft YaHei', serif: 'SimSun', kai: 'KaiTi' };
  const near = { sans: 'Calibri', serif: 'Cambria', kai: 'Cambria', mono: 'Consolas' }[font];
  const of = (latin: string, asian: string) => ({ ascii: latin, hAnsi: latin, cs: latin === 'Cambria' ? 'Times New Roman' : 'Arial', eastAsia: asian });
  // SimSun has no bold of its own; a heading in Chinese print is black letters.
  return { text: of(near, font === 'mono' ? far.sans : far[font]), heads: of(near, font === 'serif' && code === 'zh' ? (old ? far.sans : 'SimHei') : font === 'mono' ? far.sans : far[font]) };
}

const TINTS: Record<string, string> = { grey: '#f3f2f0', white: '#ffffff', blue: '#e9f1f8', green: '#eaf3ea', yellow: '#f9f2dc', red: '#faebe7', pink: '#f9ebf1', purple: '#f0ecf8', accent: '#f3f2f0' };
/** Word makes one table of two that touch. */
const GAP = '<p class="gap">&nbsp;</p>';
const box = (tint: string, inside: string) => `<table class="box"><tbody><tr><td style="background-color:${tint}">${inside}</td></tr></tbody></table>${GAP}`;

/** As large as there is room for, and never larger than it is. */
const fitted = (element: Element, sizes: (src: string) => Picture | undefined, wide: number, tall = TALL): string => {
  const src = attr(element, 'src');
  const known = sizes(src);
  const w = Number(attr(element, 'width')) || known?.w || 0;
  const h = Number(attr(element, 'height')) || known?.h || 0;
  if (!known) return w ? '' : opened(element);
  const by = w && h ? Math.min(1, wide / w, tall / h) : 1;
  return `<img src="${escape(src)}" alt="${escape(attr(element, 'alt'))}"${w && h ? ` width="${Math.round(w * by)}" height="${Math.round(h * by)}"` : ''}>`;
};

const pictures = (element: Element): Element[] => element.childNodes.filter(isElement).flatMap((child) => (child.tagName === 'img' ? [child] : pictures(child)));

/** What the parts of a text are, for one that only knows paragraphs, lists and tables. */
const said = (sizes: (src: string) => Picture | undefined, wide: number): Turn => (element, inside) => {
  const { tagName } = element;
  const id = attr(element, 'id');
  const named = id ? ` id="${escape(id)}"` : '';
  const align = attr(element, 'style').match(/text-align:\s*(center|right)/u)?.[1];
  const aligned = align ? ` style="text-align:${align}"` : '';
  // The title above it is the only one of its size.
  if (/^h[2-6]$/u.test(tagName)) return `<h${Math.min(3, Number(tagName[1]) - 1)}${named}${aligned}>${inside()}</h${Math.min(3, Number(tagName[1]) - 1)}>`;
  // Set flush, a line that is broken by hand would be drawn out over the whole width.
  if (tagName === 'p' && !has(element, 'leads') && (align || find(element, (one) => one.tagName === 'br'))) return `<p class="lines"${named}${aligned}>${inside()}</p>`;
  if (tagName === 'style' || tagName === 'script') return '';
  if (tagName === 'img') return fitted(element, sizes, wide);
  if (tagName === 'figcaption') return `<p class="caption">${inside()}</p>`;
  if (tagName === 'span' && has(element, 'lines')) return '';
  if (tagName === 'pre') return box('#f6f5f3', `<pre>${inside().replace(/\n(?=<\/code>$)/u, '')}</pre>`);
  // A work in the list below would be taken for a note at the foot of the page.
  if (tagName === 'a' && attr(element, 'href').startsWith('#ref-')) return `<a href="#work-${escape(attr(element, 'href').slice(5))}">${inside()}</a>`;
  if (has(element, 'references')) {
    const works = element.childNodes.filter(isElement);
    return works.map((work, index) => `<p class="work" id="${escape(attr(work, 'id').replace(/^ref-/u, 'work-'))}">${tagName === 'ol' ? `[${index + 1}] ` : ''}${work.childNodes.map((node) => (isElement(node) ? turned(whole(node), said(sizes, wide)) : escape(wordsOf(node)))).join('')}</p>`).join('');
  }
  if (tagName === 'details') {
    const head = byTag(element, 'summary');
    return `<p class="lead"><strong>${head ? escape(wordsOf(head).trim()) : ''}</strong></p>${inside()}`;
  }
  if (tagName === 'summary') return '';
  if (tagName === 'figure') {
    const held = inside();
    return `<div class="figure"${named}>${/<p class="picture">/u.test(held) || !/^\s*(?:<a [^>]*>)?<img/u.test(held) ? held : held.replace(/^\s*((?:<a [^>]*>)?<img[^>]*>(?:<\/a>)?)/u, '<p class="picture">$1</p>')}</div>`;
  }
  if (has(element, 'kg-gallery-row')) {
    const row = pictures(element).flatMap((picture) => { const known = sizes(attr(picture, 'src')); const w = Number(attr(picture, 'width')) || known?.w || 1; const h = Number(attr(picture, 'height')) || known?.h || 1; return known ? [{ picture, ratio: w / h }] : []; });
    // Side by side there is no room for a line under each: they stand in one, in the same order.
    const under = element.childNodes.filter(isElement).map((cell) => wordsOf(byClass(cell, 'kg-gallery-caption') ?? cell).trim()).filter(Boolean).join(' · ');
    const gap = 6;
    const high = Math.min(320, (wide - gap * row.length) / row.reduce((sum, { ratio }) => sum + ratio, 0));
    return row.length ? `<p class="picture row">${row.map(({ picture, ratio }) => `<img src="${escape(attr(picture, 'src'))}" alt="${escape(attr(picture, 'alt'))}" width="${Math.floor(high * ratio)}" height="${Math.floor(high)}">`).join(' ')}</p>${under ? `<p class="caption">${escape(under)}</p>` : ''}` : '';
  }
  if (tagName === 'div' && has(element, 'math')) {
    const number = byClass(element, 'math-number');
    if (!number) return `<p class="formula">${whole(byTag(element, 'math') ?? element)}</p>`;
    return `<table class="formula"${named}><tbody><tr><td style="width:10%"></td><td style="width:80%"><p class="formula">${whole(byTag(element, 'math') ?? element)}</p></td><td style="width:10%"><p class="number">${escape(wordsOf(number))}</p></td></tr></tbody></table>${GAP}`;
  }
  if (tagName === 'table') return `${opened(element)}${inside()}</table>${GAP}`;
  if (has(element, 'kg-callout-card')) {
    const tint = attr(element, 'class').match(/kg-callout-card-(\w+)/u)?.[1] ?? 'grey';
    const emoji = byClass(element, 'kg-callout-emoji');
    const words = byClass(element, 'kg-callout-text');
    const text = (words?.childNodes ?? []).map((node) => (isElement(node) ? turned(whole(node), said(sizes, wide)) : escape(wordsOf(node)))).join('');
    const mark = emoji ? `${escape(wordsOf(emoji))} ` : '';
    return box(TINTS[tint] ?? TINTS.grey!, /^\s*<p>/u.test(text) ? text.replace('<p>', `<p>${mark}`) : /^\s*<(?:ul|ol|table|div|pre|blockquote)/u.test(text) ? `${mark && `<p>${mark}</p>`}${text}` : `<p>${mark}${text}</p>`);
  }
  if (has(element, 'kg-bookmark-container')) {
    const part = (name: string) => { const one = byClass(element, name); return one ? wordsOf(one).trim() : ''; };
    const about = [part('kg-bookmark-author'), part('kg-bookmark-publisher')].filter(Boolean).join(' · ');
    return box('#ffffff', `<p><strong>${link(attr(element, 'href'), part('kg-bookmark-title'))}</strong></p>${part('kg-bookmark-description') && `<p class="small">${escape(part('kg-bookmark-description'))}</p>`}${about && `<p class="small">${escape(about)}</p>`}`);
  }
  if (has(element, 'kg-file-card-container')) {
    const part = (name: string) => { const one = byClass(element, name); return one ? wordsOf(one).trim() : ''; };
    return `<p class="leads">${link(attr(element, 'href'), part('kg-file-card-title') || attr(element, 'download'))}${part('kg-file-card-filesize') && ` (${escape(part('kg-file-card-filesize'))})`}</p>`;
  }
  if (has(element, 'kg-button-card')) return `<p class="${has(element, 'kg-align-left') ? 'leads' : 'leads middle'}">${inside()}</p>`;
  return null;
};

// What a style of Word says less well, or cannot.
const SHEET = `
code{font-family:Consolas;font-size:.92em}pre{font-family:Consolas;font-size:8.5pt;line-height:1.5}pre code{font-size:8.5pt}
.ink-key{color:#8a4a7d}.ink-text{color:#3c7350}.ink-value{color:#a05a26}.ink-name{color:#3f5fa8}.ink-type{color:#2c7480}.ink-mark{color:#7a6424}.ink-quiet{color:#6e6b65}.ink-added{color:#3c7350}.ink-removed{color:#a8402f}
mark{background-color:#fbeeb4}
blockquote{margin:0 0 0 12pt;border-left:1.5pt solid #d8d6d2;padding-left:10pt;color:#5c5954}
table{width:100%;border-collapse:collapse}td,th{padding:3.5pt 6pt;border-bottom:.5pt solid #d8d6d2;text-align:start;vertical-align:top}th{font-weight:bold;border-top:1pt solid #262523;border-bottom:.75pt solid #262523}
table.box td{padding:7pt 10pt;border:.5pt solid #e4e2de}table.formula td{padding:0;border:none;vertical-align:middle}
hr{border-top:.5pt solid #d8d6d2}
.picture,.formula,.caption,.middle{text-align:center}.number{text-align:right}.figure .leads{text-align:center}
.figure{break-inside:avoid}
`;
const CONTENTS: Record<string, string> = { en: 'Contents', zh: '目录', ja: '目次', ko: '목차', de: 'Inhalt', fr: 'Table des matières', es: 'Índice' };
const STYLES = { p: 'Text', caption: 'Caption', '.caption': 'Caption', '.picture': 'Picture', '.formula': 'Formula', '.number': 'Formula', '.work': 'Work', '.lead': 'Lead', 'td p': 'Cell', td: 'Cell', th: 'Cell', 'td .formula': 'Formula', 'td .number': 'Formula', '.small': 'Small', '.gap': 'Gap', '.lines': 'Lines', '.leads': 'Lines', 'td .lines': 'Cell', 'li .lines': 'Item', 'pre': 'Code', 'li p': 'Item', li: 'Item', 'blockquote p': 'Text' };

export async function asWord(sheet: Sheet, font: Face, get: (src: string) => Promise<Picture | null>): Promise<Uint8Array> {
  const { lang, cover, title } = sheet;
  const set = settled(sheet.setup);
  const html = coloured(withFootnotes(turned(sheet.html, still)));
  const kept = new Map<string, Picture>();
  const wanted = new Set([...(cover ? [cover.src] : []), ...[...html.matchAll(/<img [^>]*?src="([^"]+)"/gu)].map(([, src]) => src!.replaceAll('&amp;', '&'))]);
  await Promise.all([...wanted].map(async (src) => { const picture = await get(src); if (picture) kept.set(src, picture); }));
  const sizes = (src: string) => kept.get(src);
  const top = !set.cover && cover && sizes(cover.src) ? `<figure><img src="${escape(cover.src)}" alt="${escape(cover.alt)}">${cover.caption && `<figcaption>${cover.caption}</figcaption>`}</figure>` : '';
  const [across, down] = PAPERS[set.paper].map((side) => Math.round(side * 1440 / 25.4)) as [number, number];
  const edge = Math.round(MARGINS[set.margins] / 10 * CM);
  const inner = across - 2 * edge;
  /** In pixels of 96 to the inch. */
  const room = Math.round((set.columns === 2 ? (inner - 360) / 2 : inner) / 15);
  const body = turned(top + html, said(sizes, room));

  const { text, heads } = facesFor(font, lang);
  const wide = /^(?:zh|ja|ko)/u.test(lang);
  const code = lang.toLowerCase().split('-')[0]!;
  const bidirectional = dirOf(lang) === 'rtl';
  const style = (id: string, name: string, paragraph: IParagraphStyleOptions['paragraph'], run: IParagraphStyleOptions['run'] = {}, basedOn = 'Normal'): IParagraphStyleOptions => ({ id, name, basedOn, quickFormat: true, paragraph, run });
  const [middle, light] = [set.look === 'academic' || set.look === 'book', set.look === 'book'];
  const head = (size: number, before: number, after: number, centred = false) => ({ run: { font: heads, size, bold: !light, italics: false, color: INK }, paragraph: { ...(centred ? { alignment: AlignmentType.CENTER } : {}), spacing: { before, after, line: 300, lineRule: LineRuleType.AUTO }, keepNext: true, keepLines: true } });
  const lineAt = (words: string) => {
    const run = { size: Math.round(set.size * 1.7), color: SOFT };
    const [left, middle, right] = placesOf(words).map((pieces) => pieces.map((piece) => new TextRun(typeof piece === 'string' ? { ...run, text: piece }
      : { ...run, children: [piece.blank === 'page' ? PageNumber.CURRENT : piece.blank === 'pages' ? PageNumber.TOTAL_PAGES : { title, author: sheet.authors.join(', '), date: sheet.date }[piece.blank]] })));
    if (!left!.length && !right!.length) return new Paragraph({ alignment: AlignmentType.CENTER, children: middle! });
    return new Paragraph({ tabStops: [{ type: TabStopType.CENTER, position: inner / 2 }, { type: TabStopType.RIGHT, position: inner }], children: [...left!, new TextRun({ text: '\t' }), ...middle!, new TextRun({ text: '\t' }), ...right!] });
  };
  const page = { titlePage: Boolean(set.header), page: { size: { width: across, height: down }, margin: { top: edge + CM / 5, bottom: edge + CM / 5, left: edge, right: edge, header: Math.round(edge / 2), footer: Math.round(edge / 2) } } };
  // The first page says all that in its title.
  const edges = { ...(set.header ? { headers: { default: new Header({ children: [lineAt(set.header)] }), first: new Header({ children: [new Paragraph('')] }) } } : {}), footers: { default: new Footer({ children: [lineAt(set.footer)] }), ...(set.header ? { first: new Footer({ children: [lineAt(set.footer)] }) } : {}) } };
  const { facts = [] } = sheet;
  const tell = ({ name, value }: Fact) => [new TextRun({ text: `${name} `, color: SOFT }), new TextRun({ text: value, color: INK })];
  const told = facts.flatMap((fact, index) => [...(index ? [new TextRun('\u2003')] : []), ...tell(fact)]);
  const opening = set.cover
    ? [
      new Paragraph({ heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { before: Math.round(down / 4), after: 240 }, children: [new TextRun(title)] }),
      ...(facts.length ? facts.map((fact) => new Paragraph({ alignment: AlignmentType.CENTER, children: tell(fact) }))
        : sheet.about ? [...(sheet.authors.length ? [sheet.authors.join(', ')] : []), sheet.date].map((words) => new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: words, color: SOFT })] })) : []),
      ...(set.columns === 2 ? [] : [new Paragraph({ children: [new PageBreak()] })]),
    ]
    : [
      new Paragraph({ heading: HeadingLevel.TITLE, bidirectional, children: [new TextRun(title)] }),
      ...(facts.length || sheet.about ? [new Paragraph({ style: 'About', bidirectional, children: facts.length ? told : [new TextRun(sheet.about)], ...(set.look === 'worksheet' ? { border: { bottom: { style: BorderStyle.SINGLE, size: 10, space: 8, color: INK } } } : {}) })] : []),
    ];
  const document = new Document({
    title,
    creator: sheet.authors.join(', ') || undefined,
    description: sheet.description || undefined,
    styles: {
      default: {
        document: {
          run: { font: text, size: set.size * 2, color: INK, language: { value: wide ? 'en-US' : lang, eastAsia: wide ? lang : 'zh-CN', ...(bidirectional ? { bidirectional: lang } : {}) } },
          paragraph: { spacing: { line: Math.round((wide ? 288 : 256) * set.spacing), lineRule: LineRuleType.AUTO } },
        },
        title: { run: { font: heads, size: { plain: 40, academic: 34, worksheet: 40, book: 46 }[set.look], bold: !light, color: INK }, paragraph: { ...(middle ? { alignment: AlignmentType.CENTER } : {}), spacing: { after: 120, line: 288, lineRule: LineRuleType.AUTO }, keepNext: true } },
        heading1: head(set.look === 'plain' ? 30 : Math.round(set.size * (light ? 2.7 : 2.4)), 420, 140, light),
        heading2: head(set.look === 'plain' ? 25 : set.size * 2, 340, 110),
        heading3: head(set.look === 'plain' ? 22 : set.size * 2, 280, 80),
        hyperlink: { run: { color: '2F5D8A', underline: { color: 'B9C9D9' } } },
        footnoteText: { run: { size: 17 }, paragraph: { spacing: { line: 260, lineRule: LineRuleType.AUTO, after: 40 } } },
      },
      paragraphStyles: [
        style('Text', 'Text', { spacing: { after: set.indent ? 0 : 160 }, ...(set.indent ? { indent: { firstLine: set.size * 20 * (wide ? 2 : 1.5) } } : {}), ...(wide ? { alignment: AlignmentType.BOTH } : {}) }),
        style('Lines', 'Lines', { alignment: AlignmentType.START, indent: { firstLine: 0 } }, {}, 'Text'),
        { ...style('Contents', 'Contents', undefined), ...head(30, 0, 160) },
        style('About', 'About', { ...(middle ? { alignment: AlignmentType.CENTER } : {}), spacing: { after: 420 } }, { size: 18, color: SOFT }),
        style('Caption', 'Caption', { alignment: AlignmentType.CENTER, spacing: { before: 40, after: 240, line: 280, lineRule: LineRuleType.AUTO } }, { size: 18, color: SOFT }),
        style('Picture', 'Picture', { alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 80, line: 240, lineRule: LineRuleType.AUTO } }),
        style('Formula', 'Formula', { alignment: AlignmentType.CENTER, spacing: { before: 80, after: 160, line: 240, lineRule: LineRuleType.AUTO } }),
        style('Work', 'Reference', { indent: { left: 420, hanging: 420 }, spacing: { after: 80, line: 280, lineRule: LineRuleType.AUTO } }, { size: 19 }),
        style('Lead', 'Lead', { keepNext: true, spacing: { before: 120, after: 80 } }),
        style('Cell', 'Cell', { spacing: { before: 0, after: 0, line: 290, lineRule: LineRuleType.AUTO } }, { size: 19 }),
        style('Small', 'Small', { spacing: { before: 0, after: 0, line: 280, lineRule: LineRuleType.AUTO } }, { size: 18, color: SOFT }),
        style('Gap', 'Gap', { spacing: { before: 0, after: 0, line: 200, lineRule: LineRuleType.EXACT } }, { size: 8 }),
        style('Item', 'Item', { contextualSpacing: false, spacing: { after: 60 } }),
        style('Code', 'Code', { spacing: { before: 0, after: 0, line: 280, lineRule: LineRuleType.AUTO } }),
      ],
    },
    features: { updateFields: set.contents },
    sections: [...(set.columns === 2 ? [{ properties: page, ...edges, children: opening }] : []), {
      properties: { ...page, ...(set.columns === 2 ? { type: set.cover ? SectionType.NEXT_PAGE : SectionType.CONTINUOUS, column: { count: 2, space: 360, equalWidth: true } } : {}) },
      ...edges,
      children: [
        ...(set.columns === 2 ? [] : opening),
        ...(set.contents ? [...(CONTENTS[code] ? [new Paragraph({ style: 'Contents', children: [new TextRun(CONTENTS[code])] })] : []), new TableOfContents('', { hyperlink: true, headingStyleRange: '1-3' }), ...(set.cover ? [new Paragraph({ children: [new PageBreak()] })] : [])] : []),
        ...htmlToContent(bidirectional ? `<div dir="rtl">${body}</div>` : body, { stylesheet: SHEET, styleMap: STYLES, maxImageWidth: room, images: (src): HtmlImage | undefined => sizes(src)?.data }),
      ],
    }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
