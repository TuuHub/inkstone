// The components a board is made of, as HTML. Apart from what holds them on a
// canvas, so that it can be asked for where there is no browser.

import { safeHtml } from '../../core/src/shared/blocks/safe.ts';
import { dressed } from './board-looks.ts';
import { SIZES, TONES, type Board, type Drawn, type Node, type Part } from './board.ts';
import { ASTRYX } from './board-kinds/astryx.tsx';
import { CHARTS } from './board-kinds/charts.ts';
import { DRAWINGS } from './board-kinds/drawn.ts';
import { CONTENT } from './board-kinds/content.ts';
import { PLOT } from './board-kinds/plot.ts';
import { FLOWS } from './board-kinds/flows.ts';
import { escaped, lined, type Draw } from './board-kinds/kind.ts';
import { SHAPES } from './board-kinds/shapes.ts';

/** Each of them: `first` is the first line of its words, `rest` the others. */
const DRAWN: Record<Exclude<Part, Drawn>, Draw> = {
  ...SHAPES, ...CONTENT, ...CHARTS, ...FLOWS, ...ASTRYX, chart: PLOT,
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
