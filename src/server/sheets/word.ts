// A text as a Word document: headings that Word knows as headings, notes at the
// foot of the page, formulas that can be edited there. The `docx` package
// writes it, and reads HTML by itself; what is done here is to say in plain
// HTML what the blocks of a text are, and how it all looks.

import { AlignmentType, Document, Footer, HeadingLevel, LineRuleType, Packer, PageNumber, Paragraph, TextRun, type IParagraphStyleOptions } from 'docx';
import { htmlToContent, type HtmlImage } from 'docx/html';

import { dirOf, type SettingsFields } from '../../shared/model.ts';
import { withFootnotes } from '../body.ts';
import { coloured } from '../coloured.ts';
import { attr, byClass, byTag, escape, find, has, isElement, link, opened, still, turned, whole, wordsOf, type Element, type Turn } from './plain.ts';

/** What stands in a file, whichever kind it is. */
export interface Sheet {
  title: string;
  /** Who wrote it and when, in the words of its language. */
  about: string;
  authors: string[];
  description: string;
  lang: string;
  cover: { src: string; alt: string; caption: string } | null;
  html: string;
}
export interface Picture { data: Uint8Array; w: number; h: number }

const CM = 567;
/** What is between the edges of an A4 page, in pixels of 96 to the inch. */
const WIDE = 602;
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
const fitted = (element: Element, sizes: (src: string) => Picture | undefined, wide = WIDE, tall = TALL): string => {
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
const said = (sizes: (src: string) => Picture | undefined): Turn => (element, inside) => {
  const { tagName } = element;
  const id = attr(element, 'id');
  const named = id ? ` id="${escape(id)}"` : '';
  // The title above it is the only one of its size.
  if (/^h[2-6]$/u.test(tagName)) return `<h${Math.min(3, Number(tagName[1]) - 1)}${named}>${inside()}</h${Math.min(3, Number(tagName[1]) - 1)}>`;
  // Set flush, a line that is broken by hand would be drawn out over the whole width.
  if (tagName === 'p' && !has(element, 'leads') && find(element, (one) => one.tagName === 'br')) return `<p class="lines"${named}>${inside()}</p>`;
  if (tagName === 'style' || tagName === 'script') return '';
  if (tagName === 'img') return fitted(element, sizes);
  if (tagName === 'figcaption') return `<p class="caption">${inside()}</p>`;
  if (tagName === 'span' && has(element, 'lines')) return '';
  if (tagName === 'pre') return box('#f6f5f3', `<pre>${inside().replace(/\n(?=<\/code>$)/u, '')}</pre>`);
  // A work in the list below would be taken for a note at the foot of the page.
  if (tagName === 'a' && attr(element, 'href').startsWith('#ref-')) return `<a href="#work-${escape(attr(element, 'href').slice(5))}">${inside()}</a>`;
  if (has(element, 'references')) {
    const works = element.childNodes.filter(isElement);
    return works.map((work, index) => `<p class="work" id="${escape(attr(work, 'id').replace(/^ref-/u, 'work-'))}">${tagName === 'ol' ? `[${index + 1}] ` : ''}${work.childNodes.map((node) => (isElement(node) ? turned(whole(node), said(sizes)) : escape(wordsOf(node)))).join('')}</p>`).join('');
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
    const high = Math.min(320, (WIDE - gap * row.length) / row.reduce((sum, { ratio }) => sum + ratio, 0));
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
    const text = (words?.childNodes ?? []).map((node) => (isElement(node) ? turned(whole(node), said(sizes)) : escape(wordsOf(node)))).join('');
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
const STYLES = { p: 'Text', caption: 'Caption', '.caption': 'Caption', '.picture': 'Picture', '.formula': 'Formula', '.number': 'Formula', '.work': 'Work', '.lead': 'Lead', 'td p': 'Cell', td: 'Cell', th: 'Cell', 'td .formula': 'Formula', 'td .number': 'Formula', '.small': 'Small', '.gap': 'Gap', '.lines': 'Lines', 'td .lines': 'Cell', 'li .lines': 'Item', 'pre': 'Code', 'li p': 'Item', li: 'Item', 'blockquote p': 'Text' };

export async function asWord(sheet: Sheet, font: Face, get: (src: string) => Promise<Picture | null>): Promise<Uint8Array> {
  const { lang, cover, title } = sheet;
  const html = coloured(withFootnotes(turned(sheet.html, still(false))));
  const kept = new Map<string, Picture>();
  const wanted = new Set([...(cover ? [cover.src] : []), ...[...html.matchAll(/<img [^>]*?src="([^"]+)"/gu)].map(([, src]) => src!.replaceAll('&amp;', '&'))]);
  await Promise.all([...wanted].map(async (src) => { const picture = await get(src); if (picture) kept.set(src, picture); }));
  const sizes = (src: string) => kept.get(src);
  const top = cover && sizes(cover.src) ? `<figure><img src="${escape(cover.src)}" alt="${escape(cover.alt)}">${cover.caption && `<figcaption>${cover.caption}</figcaption>`}</figure>` : '';
  const body = turned(top + html, said(sizes));

  const { text, heads } = facesFor(font, lang);
  const wide = /^(?:zh|ja|ko)/u.test(lang);
  const bidirectional = dirOf(lang) === 'rtl';
  const style = (id: string, name: string, paragraph: IParagraphStyleOptions['paragraph'], run: IParagraphStyleOptions['run'] = {}, basedOn = 'Normal'): IParagraphStyleOptions => ({ id, name, basedOn, quickFormat: true, paragraph, run });
  const head = (size: number, before: number, after: number) => ({ run: { font: heads, size, bold: true, italics: false, color: INK }, paragraph: { spacing: { before, after, line: 300, lineRule: LineRuleType.AUTO }, keepNext: true, keepLines: true } });
  const document = new Document({
    title,
    creator: sheet.authors.join(', ') || undefined,
    description: sheet.description || undefined,
    styles: {
      default: {
        document: {
          run: { font: text, size: 21, color: INK, language: { value: wide ? 'en-US' : lang, eastAsia: wide ? lang : 'zh-CN', ...(bidirectional ? { bidirectional: lang } : {}) } },
          paragraph: { spacing: { line: wide ? 360 : 320, lineRule: LineRuleType.AUTO } },
        },
        title: { run: { font: heads, size: 40, bold: true, color: INK }, paragraph: { spacing: { after: 120, line: 288, lineRule: LineRuleType.AUTO }, keepNext: true } },
        heading1: head(30, 420, 140),
        heading2: head(25, 340, 110),
        heading3: head(22, 280, 80),
        hyperlink: { run: { color: '2F5D8A', underline: { color: 'B9C9D9' } } },
        footnoteText: { run: { size: 17 }, paragraph: { spacing: { line: 260, lineRule: LineRuleType.AUTO, after: 40 } } },
      },
      paragraphStyles: [
        style('Text', 'Text', { spacing: { after: 160 }, ...(wide ? { alignment: AlignmentType.BOTH } : {}) }),
        style('Lines', 'Lines', { alignment: AlignmentType.START }, {}, 'Text'),
        style('About', 'About', { spacing: { after: 420 } }, { size: 18, color: SOFT }),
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
    sections: [{
      properties: { page: { size: { width: 21 * CM, height: Math.round(29.7 * CM) }, margin: { top: Math.round(2.6 * CM), bottom: Math.round(2.4 * CM), left: Math.round(2.54 * CM), right: Math.round(2.54 * CM), footer: Math.round(1.2 * CM) } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 17, color: SOFT })] })] }) },
      children: [
        new Paragraph({ heading: HeadingLevel.TITLE, bidirectional, children: [new TextRun(title)] }),
        ...(sheet.about ? [new Paragraph({ style: 'About', bidirectional, children: [new TextRun(sheet.about)] })] : []),
        ...htmlToContent(bidirectional ? `<div dir="rtl">${body}</div>` : body, { stylesheet: SHEET, styleMap: STYLES, maxImageWidth: WIDE, images: (src): HtmlImage | undefined => sizes(src)?.data }),
      ],
    }],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
