// The components a board is made of, as HTML. Apart from what holds them on a
// canvas, so that it can be asked for where there is no browser.

import { safeHtml } from '../../core/src/shared/blocks/safe.ts';
import { dressed } from './board-looks.ts';
import { SIZES, TONES, type Board, type Drawn, type Node, type Part, type Tone } from './board.ts';
import { CHARTS } from './board-kinds/charts.ts';
import { DRAWINGS } from './board-kinds/drawn.ts';
import { CONTENT } from './board-kinds/content.ts';
import { PLOT } from './board-kinds/plot.ts';
import { FLOWS } from './board-kinds/flows.ts';
import { escaped, lined, type Draw } from './board-kinds/kind.ts';
import { SHAPES } from './board-kinds/shapes.ts';

/** What a callout is, by its tone: something to know, that went well, to look out for, or that is wrong. */
const CAREFUL = '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3ZM12 9v4M12 17h.01"/>';
const KNOW = '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>';
const SIGNS: Record<Tone, string> = { gray: KNOW, blue: KNOW, green: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.7 2.7L16 9.5"/>', yellow: CAREFUL, orange: CAREFUL, red: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>' };

/** Each as the interface draws it (packages/ui/src/parts.css): `first` is the first line of its words, `rest` the others. */
const DRAWN: Record<Exclude<Part, Drawn>, Draw> = {
  ...SHAPES, ...CONTENT, ...CHARTS, ...FLOWS, chart: PLOT,
  card: (first, rest) => `<div class="ink-card ink-about"><h3>${escaped(first)}</h3>${rest.length ? `<p>${lined(rest)}</p>` : ''}</div>`,
  button: (first) => `<span class="button button-main ink-fill">${escaped(first)}</span>`,
  tag: (first) => `<span class="chip ink-fill">${escaped(first)}</span>`,
  list: (first, rest) => `<div class="ink-card ink-list"><h3>${escaped(first)}</h3>${rest.map((line) => `<div class="row"><span class="row-label">${escaped(line)}</span></div>`).join('')}</div>`,
  segments: (first, rest) => `<div class="segments ink-fill" style="--of:${rest.length + 1};--at:0">${[first, ...rest].map((line, at) => `<button tabindex="-1"${at ? '' : ' aria-pressed="true"'}><span>${escaped(line)}</span></button>`).join('')}</div>`,
  switch: (first) => `<div class="ink-card ink-across"><span>${escaped(first)}</span><span class="switch" role="switch" aria-checked="true"><span></span></span></div>`,
  field: (first, rest) => `<div class="ink-stack"><label>${escaped(first)}</label><div class="field">${escaped(rest.join(' '))}</div></div>`,
  callout: (first, rest, _text, _width, tone) => `<div class="ink-callout"><svg viewBox="0 0 24 24" aria-hidden="true">${SIGNS[tone ?? 'gray']}</svg><div>${lined([first, ...rest])}</div></div>`,
  stat: (first, rest) => `<div class="ink-card ink-stat"><strong>${escaped(first)}</strong><p>${lined(rest)}</p></div>`,
  person: (first, rest) => `<div class="ink-card ink-across ink-person"><i>${escaped([...first][0] ?? '')}</i><div><h3>${escaped(first)}</h3>${rest.length ? `<p>${lined(rest)}</p>` : ''}</div></div>`,
  text: (first, rest) => `<p class="ink-text">${lined([first, ...rest])}</p>`,
  heading: (first, rest) => `<h2 class="ink-heading">${lined([first, ...rest])}</h2>`,
  frame: (first) => `<div class="ink-section"><h3>${escaped(first)}</h3></div>`,
};

/** What a component shows: its HTML with these words in it. */
export function partHtml(said: Partial<Node> & Pick<Node, 'kind'>, parts: Board['parts'] = {}): string {
  // These stand in the HTML as they are: one of the few there are, and numbers, whoever says them.
  const tone = TONES.find((one) => one === said.tone);
  const item = { ...said, tone, w: said.w === undefined ? undefined : Number(said.w), h: said.h === undefined ? undefined : Number(said.h) };
  const [first = '', ...rest] = (item.text ?? '').split('\n');
  const known = Object.hasOwn(DRAWN, item.kind) ? DRAWN[item.kind as Exclude<Part, Drawn>] : null;
  const free = Object.hasOwn(DRAWINGS, item.kind) ? DRAWINGS[item.kind as Drawn] : null;
  const [w, h] = free ? SIZES[item.kind as Drawn] : [0, 0];
  const { classes, style } = dressed(item);
  const own = Object.hasOwn(parts, item.kind) ? parts[item.kind] : null;
  // One a board brings was written by somebody. It is held to what a block somebody defined is (safe.ts), and
  // its links lead nowhere: this is drawn in the app itself.
  const inside = free ? free({ ...item, w: item.w ?? w, h: item.h ?? h }) : known ? known(first, rest, item.text ?? '', item.w, tone, item.h) : own ? safeHtml(own.html.replace(/\{(title|body)\}/gu, (_, what: string) => (what === 'title' ? escaped(first) : lined(rest))), '').replace(/<(\/?)a(?=[\s>])/gu, '<$1span') : '';
  return `<div class="ink-part tone-${tone ?? 'none'}${classes}"${style ? ` style="${escaped(style)}"` : ''}>${inside}</div>`;
}
