import { encode } from 'uqr';

import { isSource } from '../../../core/src/shared/blocks/safe.ts';
import { codeHtml } from '../../../core/src/shared/text/code.ts';
import { MATHS } from '../../../text/src/maths-style.ts';
import { byTemml } from '../../../text/src/temml.ts';
import { MARKED, rowsOf } from '../board-rows.ts';
import { SIZES, type Content } from '../board.ts';
import { escaped, lined, tint, TONED, type Draw } from './kind.ts';

/** A first line without a mark is the title; each other line that says something is a thing to do. */
export function checklistRead(text: string) {
  const lines = text.split('\n');
  const title = MARKED.test(lines[0]!) ? '' : lines[0]!.trim();
  const items = rowsOf('checklist', text).map((at) => lines[at]!).map((line) => {
    const [, mark = '', said = line] = MARKED.exec(line) ?? [];
    return { done: Boolean(mark.trim()), said: said.trim() };
  });
  return { title, items };
}

const checklist: Draw = (_first, _rest, text) => {
  const { title, items: all } = checklistRead(text);
  const items = all.map(({ done, said }) => `<li${done ? ' data-done' : ''}><i></i><span>${escaped(said)}</span></li>`);
  return `<div class="ink-card ink-checklist">${title ? `<h3>${escaped(title)}</h3>` : ''}${items.length ? `<ul>${items.join('')}</ul>` : ''}</div>`;
};

/** The cells of a row, written with or without a `|` at its ends. `\|` is the sign itself. */
const cells = (line: string) => line.trim().replace(/^\||(?<!\\)\|$/gu, '').split(/(?<!\\)\|/u).map((cell) => cell.trim().replaceAll('\\|', '|'));
/** How much room the words of a cell ask for: Han and kana are twice as wide. */
const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\u{20000}-\u{3ffff}]/u;
const long = (text: string) => [...text].reduce((sum, letter) => sum + (WIDE.test(letter) ? 2 : /[\dA-Z]/u.test(letter) ? 1.35 : 1), 0);
/** How wide each column is, of 100, in a table so many pixels wide. */
export function columns(rows: string[][], width: number): number[] {
  const many = Math.max(...rows.map((row) => row.length));
  const longest = Array.from({ length: many }, (_, at) => Math.max(...rows.map((row) => long(row[at] ?? ''))));
  // Set here and not left to the browser, which breaks a short word into letters beside a long one. Each column
  // first has what a few words of its own need, however long its neighbours are, and the rest goes by what is left to say.
  const room = (letters: number) => letters * LETTER + PADDING;
  const least = longest.map((one) => room(Math.min(8, Math.max(4, one))));
  const more = longest.map((one, at) => Math.max(0, room(Math.min(24, one)) - least[at]!));
  const sum = (all: number[]) => all.reduce((so, one) => so + one, 0);
  const left = width - sum(least);
  const given = left > 0 ? least.map((one, at) => one + left * (sum(more) ? more[at]! / sum(more) : one / sum(least))) : least;
  return given.map((one) => (one / sum(given)) * 100);
}
const LETTER = 7;
const PADDING = 25;
export const tableRows = (text: string): string[][] => text.split('\n').filter((line) => line.trim()).map(cells)
  .filter((row) => !(row.every((cell) => /^:?-*:?$/u.test(cell)) && row.some((cell) => cell.includes('---'))));

const table: Draw = (_first, _rest, text, width = SIZES.table[0]) => {
  const rows = tableRows(text);
  if (!rows.length) return '<div class="ink-table"></div>';
  const [head, ...body] = rows as [string[], ...string[][]];
  const wide = columns(rows, width);
  const row = (said: string[], tag: string) => `<tr>${wide.map((_, at) => `<${tag}>${escaped(said[at] ?? '')}</${tag}>`).join('')}</tr>`;
  return `<div class="ink-table"><table><colgroup>${wide.map((one) => `<col style="width:${one.toFixed(2)}%">`).join('')}</colgroup><thead>${row(head, 'th')}</thead><tbody>${body.map((one) => row(one, 'td')).join('')}</tbody></table></div>`;
};

/** What a class or an entity is made of: its name, and under it each part that a line of dashes sets apart. */
export const partsOf = (text: string): string[][] => {
  const parts: string[][] = [[]];
  for (const line of text.split('\n')) {
    if (/^\s*-{2,}\s*$/u.test(line)) parts.push([]);
    else if (line.trim()) parts.at(-1)!.push(line.trim());
  }
  // With nothing set apart, the name is the first line alone.
  if (parts.length === 1 && parts[0]!.length > 1) parts.push(parts[0]!.splice(1));
  return parts;
};
const entity: Draw = (_first, _rest, text) => `<div class="ink-class">${partsOf(text).map((lines, at) => `<div${at ? '' : ' data-name'}>${lined(lines)}</div>`).join('')}</div>`;

const code: Draw = (first, rest, text) => {
  // A first line that is more than one word names no language: it is code already.
  const named = /^\s*(?:[a-z][\w+#-]{0,19})?\s*$/iu.test(first);
  const said = (named ? rest.join('\n') : text).trimEnd();
  return `<div class="ink-code"><pre><code>${codeHtml(said, named ? first : '')}</code></pre></div>`;
};

/** About how many letters wide a formula comes out, its widest row: nothing here can measure it. */
const wideness = (drawn: string) => Math.max(1, ...drawn.split('</mtr>').map((row) => [...row.matchAll(/<(mi|mn|mo|mtext)\b[^>]*>([^<]*)</gu)]
  .reduce((sum, [, tag, said]) => sum + long(said!.replace(/&\w+;/gu, '=')) * 0.6 + (tag === 'mo' ? 0.4 : 0), 0)));
const formula: Draw = (_first, _rest, text) => {
  const tex = text.trim();
  const drawn = tex ? byTemml(tex, true) : '';
  // What cannot be drawn is shown as it was written.
  if (drawn === null) return `<div class="ink-formula"><code>${escaped(tex)}</code></div>`;
  return `<div class="ink-formula">${drawn ? `<div style="font-size:clamp(10px,${(96 / wideness(drawn)).toFixed(2)}cqi,18px)">${drawn}</div>` : ''}</div>`;
};

const quote: Draw = (_first, _rest, text) => {
  const lines = text.trim().split('\n');
  const who = lines.length > 1 ? /^\s*(?:—+|――|--)\s*(.*)$/u.exec(lines.at(-1)!)?.[1] : undefined;
  if (who !== undefined) lines.pop();
  return `<figure class="ink-quote"><blockquote>${lined(lines)}</blockquote>${who ? `<figcaption>— ${escaped(who)}</figcaption>` : ''}</figure>`;
};

/** Where there is nothing to show yet: a quiet tile with a sign of what belongs there. */
const empty = (sign: string) => `<div class="ink-empty"><svg viewBox="0 0 24 24" aria-hidden="true">${sign}</svg></div>`;
const QR_SIGN = '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2"/>';
const PICTURE_SIGN = '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>';

const qr: Draw = (_first, _rest, text) => {
  let made: ReturnType<typeof encode> | null = null;
  // More than a code holds, or half a letter, makes none.
  try { if (text.trim()) made = encode(text.trim(), { ecc: 'M', border: 4 }); } catch { /* the empty tile */ }
  if (!made) return empty(QR_SIGN);
  const dark = made.data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
  return `<div class="ink-qr"><svg viewBox="0 0 ${made.size} ${made.size}" role="img" aria-label="${escaped(text.trim())}" shape-rendering="crispEdges"><rect width="${made.size}" height="${made.size}" rx="2" fill="#fff"/><path d="${dark}" fill="#000"/></svg></div>`;
};

/** Over https or from this site. `//` and `/\` lead to another one, and a browser skips tabs inside an address. */
const isPicture = (address: string) => /^(?:https:\/\/|\/(?![/\\]))/iu.test(address) && !/[\u0000-\u001f]/u.test(address) && isSource(address);
const image: Draw = (first, rest) => {
  const address = first.trim();
  if (!isPicture(address)) return empty(PICTURE_SIGN);
  // One that does not come is at least named.
  const alt = rest.join(' ').trim() || address.split(/[?#]/u)[0]!.split('/').findLast(Boolean) || '';
  return `<div class="ink-image"><img src="${escaped(address)}" alt="${escaped(alt)}" draggable="false"></div>`;
};

/** What a text holds, on a board. */
export const CONTENT: Record<Content, Draw> = { checklist, table, class: entity, code, formula, quote, qr, image };

/** The colours of code, the same as in an article (core/src/server/reader.ts). */
const COLOURS: Record<string, string> = {
  key: 'light-dark(#8a4a7d,#cfa0c6)', text: 'light-dark(#3c7350,#9cc7a6)', value: 'light-dark(#a05a26,#dda97c)', name: 'light-dark(#3f5fa8,#9db4e6)',
  type: 'light-dark(#2c7480,#8cc3cb)', mark: 'light-dark(#7a6424,#cdb987)', quiet: 'var(--ink-3)', added: 'var(--added)', removed: 'var(--danger)',
};

export const CONTENT_CSS: string[] = [
  // Weaker than any of the rules below.
  '.inkboard :where(ul,pre,figure,blockquote){margin:0;padding:0}',
  '.inkboard .ink-part :is(.ink-checklist,.ink-table,.ink-code,.ink-formula,.ink-quote){min-width:0;overflow-wrap:anywhere}',
  '.inkboard .ink-part .ink-checklist{justify-content:flex-start}',
  '.inkboard .ink-checklist ul{display:flex;flex-direction:column;gap:var(--space-1);list-style:none}',
  '.inkboard .ink-checklist li{display:flex;align-items:flex-start;gap:var(--space-2)}',
  '.inkboard .ink-checklist li>span{flex:1;min-width:0;min-height:20px}',
  '.inkboard .ink-checklist li>i{flex:none;width:16px;height:16px;margin-top:2px;border:1px solid var(--ink-3);border-radius:5px}',
  '.inkboard .ink-checklist li[data-done]{color:var(--ink-3)}',
  '.inkboard .ink-checklist li[data-done]>i{border-color:var(--accent);background:var(--accent)}',
  // The tick of an article's task list.
  '.inkboard .ink-checklist li[data-done]>i::after{content:"";display:block;width:100%;height:100%;background:var(--on-accent);mask:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'1.5 1.5 10 10\'%3E%3Cpath d=\'M3 6.8l2.4 2.4L10 4.2\' fill=\'none\' stroke=\'%23000\' stroke-width=\'1.5\' stroke-linecap=\'round\' stroke-linejoin=\'round\'/%3E%3C/svg%3E") center/100% no-repeat}',

  // A grid, so that the table is as tall as its box and the rows share the room.
  '.inkboard .ink-table{display:grid;border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--raise);overflow:hidden}',
  '.inkboard .ink-table table{width:100%;table-layout:fixed;border-collapse:collapse}',
  '.inkboard .ink-table :is(th,td){padding:var(--space-1) var(--space-3);text-align:start;vertical-align:middle;overflow:hidden}',
  '.inkboard .ink-table th{height:var(--size-l);background:var(--ground);color:var(--ink-2);font-weight:var(--weight-strong)}',
  '.inkboard .ink-table tbody tr{border-top:var(--hair) solid var(--line-2)}',
  `.inkboard ${TONED}>.ink-table{border-color:${tint(32)}}`,
  `.inkboard ${TONED}>.ink-table th{background:${tint(8)}}`,

  '.inkboard .ink-class{display:flex;flex-direction:column;border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--raise);overflow:hidden}',
  '.inkboard .ink-class>div{min-height:var(--space-3);padding:var(--space-2) var(--space-4);overflow-wrap:anywhere}',
  '.inkboard .ink-class>div:last-child{flex:1}',
  '.inkboard .ink-class>div+div{border-top:var(--hair) solid var(--line-2)}',
  '.inkboard .ink-class>[data-name]{background:var(--ground);font-weight:650;text-align:center}',
  `.inkboard ${TONED}>.ink-class{border-color:${tint(36)}}`,
  `.inkboard ${TONED}>.ink-class>[data-name]{background:${tint(10)}}`,

  '.inkboard .ink-code{display:grid;padding:var(--space-1);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--ground)}',
  '.inkboard .ink-code pre{padding:var(--space-2) var(--space-3);border-radius:var(--radius-m);background:var(--raise);box-shadow:var(--shadow-edge);font:var(--font-code);white-space:pre-wrap;tab-size:2;font-variant-ligatures:none;direction:ltr;text-align:left}',
  '.inkboard .ink-code code{font:inherit}',
  `.inkboard ${TONED}>.ink-code{border-color:${tint(32)};background:${tint(8)}}`,
  // As strong as the rule of the `text` component, whose class one of these shares.
  ...Object.entries(COLOURS).map(([name, colour]) => `.inkboard .ink-part .ink-code span.ink-${name}{display:inline;color:${colour}}`),
  '.inkboard .ink-code span.ink-added{background:var(--added-soft)}',
  '.inkboard .ink-code span.ink-removed{background:var(--danger-soft)}',

  '.inkboard .ink-formula{display:flex;flex-direction:column;justify-content:center;container-type:inline-size;padding:var(--space-2) var(--space-3);text-align:center}',
  '.inkboard .ink-formula>div{overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;padding:.2em 0}',
  '.inkboard .ink-formula>code{font:var(--font-code);color:var(--ink-2);white-space:pre-wrap}',
  `.inkboard .ink-formula{${MATHS}}`,

  '.inkboard .ink-quote{display:flex;flex-direction:column;justify-content:center;gap:var(--space-1);padding-block:var(--space-2);padding-inline:var(--space-4);border-inline-start:2px solid var(--line-2);font:var(--font-lead)}',
  '.inkboard .ink-quote figcaption{color:var(--ink-3);font:var(--font-note)}',
  `.inkboard ${TONED}>.ink-quote{border-inline-start-color:var(--hue)}`,

  // Both fill the box and never make it larger, whatever their own shape.
  // Sized as though empty. Not by `position:absolute`, which Safari puts elsewhere inside a canvas.
  '.inkboard .ink-part :is(.ink-qr,.ink-image){contain:size;min-height:0}',
  '.inkboard :is(.ink-qr>svg,.ink-image>img){display:block;width:100%;height:100%;object-fit:contain;pointer-events:none}',
  '.inkboard .ink-part .ink-empty{display:grid;place-items:center;border-radius:var(--radius-m);background:var(--hover)}',
  '.inkboard .ink-empty>svg{width:24px;height:24px;fill:none;stroke:var(--ink-3);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}',
];

export { CONTENT_ABOUT } from './content-about.ts';
