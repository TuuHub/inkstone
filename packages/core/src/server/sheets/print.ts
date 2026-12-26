// A text on pages. The browser that opens it is what makes the PDF, so letters,
// formulas and widgets are drawn as they are everywhere else, and nothing has
// to be installed for it.

import { createHash } from 'node:crypto';

import type { SettingsFields } from '../../shared/model.ts';
import { withFootnotes } from '../../../../text/src/footnotes.ts';
import { attr, either, escape, now, opened, still, turned, type Turn } from '../../../../typst/src/html.ts';
import { MARGINS, PAPERS, settled, type Look } from '../../../../typst/src/setup.ts';
import { coloured } from '../coloured.ts';
import { page, scriptsFor, AS_IT_IS } from '../reader.ts';
import type { Sheet } from './word.ts';

/** Once everything is there: prints, and goes when that is over. A phone says so at once, so there the page stays. */
export const PRINT = "addEventListener('load',async()=>{await document.fonts.ready;await Promise.all([...document.images].map((image)=>image.decode().catch(()=>{})));await new Promise((then)=>setTimeout(then,document.querySelector('iframe')?1500:100));if(matchMedia('(pointer:fine)').matches)addEventListener('afterprint',()=>close());print()})";

export const PRINT_POLICY = (origin: string) => `default-src 'none'; img-src * data:; media-src 'none'; frame-src ${origin}/widget/; style-src 'unsafe-inline' ${origin}/faces/; font-src ${origin}/assets/; script-src ${origin}/widgets.js 'sha256-${createHash('sha256').update(PRINT).digest('base64')}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

const STYLE = `
@page{size:A4;margin:24mm 22mm 22mm;@bottom-center{content:counter(page);font:9pt Inter Variable,sans-serif;color:#8a877f}}
:root{--page:#fff;color-scheme:light!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}
html:root body{font-size:10.5pt;line-height:1.7;orphans:2;widows:2;text-autospace:normal;line-break:strict}
:root:lang(zh) .prose>p,:root:lang(ja) .prose>p{text-align:justify}
main{max-width:none;padding:0}h1{font-size:21pt}.meta.meta{margin:6pt 0 20pt;font-size:9pt}.meta strong{font-weight:450;color:var(--ink)}
.prose h2{font-size:15pt}.prose h3{font-size:12.5pt}.prose h4{font-size:11pt}
h1,h2,h3,h4,summary,caption{break-after:avoid;break-inside:avoid}
figure,img,svg,table,tr,pre,.math,.kg-card:not(.kg-toggle-card),.references li,.notes li{break-inside:avoid}
figcaption{break-before:avoid;font-size:9pt;line-height:1.5}
.kg-video-container{padding:0!important;height:auto!important}.kg-video-container img{display:block;margin:0 auto;max-height:150mm;width:auto}
.cover img{width:auto;max-width:100%;max-height:95mm;border-radius:4pt}
.prose>:is(.kg-width-wide,.kg-width-full){margin-inline:0}
.kg-image-card img.kg-image.kg-image{width:auto;max-width:100%;max-height:150mm;margin-inline:auto;border-radius:3pt}
table{display:table;width:100%;overflow:visible;font-size:9.5pt}caption{display:table-caption}thead{display:table-header-group}tbody{display:table-row-group}td,th{min-width:0;padding:5pt 7pt}
table{border-collapse:collapse}th{border-block:.75pt solid var(--ink)}
pre,pre:has(>.lines){display:block;padding:9pt 11pt;font-size:8.5pt;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;overflow:visible}pre>.lines{display:none}pre>.lines+code{padding:0;overflow:visible}pre{box-decoration-break:clone;-webkit-box-decoration-break:clone}
.math{overflow:visible!important}
summary{list-style:none;font-weight:600}summary::-webkit-details-marker{display:none}
.leads{text-align:center;font-size:9.5pt}
iframe{max-width:100%}
.prose .references{padding-inline-start:2.6em}
.notes{break-before:avoid;font-size:9pt}.notes a[aria-label]{display:none}
@media screen{body{background:#eceae6}main{box-sizing:border-box;width:210mm;max-width:100%;margin:24px auto;padding:24mm 22mm;background:var(--page);box-shadow:0 1px 3px rgb(38 37 35/.12)}}
@media screen and (max-width:700px){main{margin:0;padding:24px 20px}}
`;

/** The first row says what is in the others, so it stands above them on every page. */
const headed: Turn = (element, inside) => {
  if (element.tagName !== 'tbody') return null;
  const rows = inside();
  const [first] = rows.match(/^<tr>(?:<th\b[^>]*>(?:(?!<\/th>)[\s\S])*<\/th>)+<\/tr>/u) ?? [];
  return first && first.length < rows.length ? `<thead>${first}</thead><tbody>${rows.slice(first.length)}</tbody>` : null;
};
/** A widget stays: the browser draws it before it prints. */
const drawn: Turn = (element) => (element.tagName === 'iframe' && attr(element, 'data-widget') ? `${opened(now(element))}</iframe>` : null);
/** A picture from another address is read once, at its whole size. */
const large: Turn = (element) => { if (element.tagName === 'img') element.attrs = element.attrs.filter(({ name }) => name !== 'srcset' && name !== 'sizes'); return null; };

/** The same looks as those for Typst, as far as a browser needs to be told. */
const LOOKS: Record<Look, string> = {
  plain: '',
  academic: 'h1,.meta.meta{text-align:center;justify-content:center}h1{font-size:17pt}.prose h2{font-size:1.2em}.prose :is(h3,h4){font-size:1em}.prose h4{font-weight:400;font-style:italic}.prose blockquote{border:0;padding:0 2em}',
  worksheet: '.meta.meta{padding-bottom:10pt;border-bottom:1.2pt solid var(--ink)}.prose h2{font-size:1.1em}.prose :is(h3,h4){font-size:1em}',
  book: 'h1,.meta.meta,.prose h2{text-align:center;justify-content:center}h1{margin-top:12mm;font-size:23pt}h1,.prose :is(h2,h3,h4){font-weight:400}.prose h2{font-size:1.35em}.prose h3{font-size:1.12em}.prose h4{font-size:1em;font-style:italic}.prose blockquote{border:0;padding:0 2em;font-style:italic}',
};

export function renderPages({ title, about, lang, cover, html, setup, facts = [] }: Sheet, look: Pick<SettingsFields, 'accent' | 'font'>, origin: string): string {
  const set = settled(setup);
  const edge = MARGINS[set.margins];
  const own = setup ? `${LOOKS[set.look]}@page{size:${PAPERS[set.paper].map((side) => `${side}mm`).join(' ')};margin:${edge + 2}mm ${edge}mm}html:root body{font-size:${set.size}pt;line-height:${1.36 * set.spacing}}${set.indent ? '.prose>p{margin-block:0;text-indent:2em}' : ''}${set.columns === 2 ? '.prose{columns:2;column-gap:18pt}' : ''}` : '';
  const body = coloured(withFootnotes(turned(html, either(large, drawn, still, headed))));
  const maths = body.includes('<math') ? '<link rel="stylesheet" href="/faces/face-maths.css">' : '';
  const top = cover ? `<figure class="cover"><img src="${escape(cover.src)}" alt="${escape(cover.alt)}">${cover.caption && `<figcaption>${cover.caption}</figcaption>`}</figure>` : '';
  return page(lang, look, `<title>${escape(title)}</title><meta name="robots" content="noindex">${maths}`, `<article>${top}<h1>${escape(title)}</h1>${facts.length ? `<p class="meta">${facts.map(({ name, value }) => `<span>${escape(name)} <strong>${escape(value)}</strong></span>`).join('')}</p>` : about && `<p class="meta">${escape(about)}</p>`}<div class="prose">${body}</div></article>${scriptsFor(body, origin)}<style>${STYLE}${own}</style><script ${AS_IT_IS}>${PRINT}</script>`);
}
