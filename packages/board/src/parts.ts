// The components a board is made of, as HTML. Apart from what holds them on a
// canvas, so that it can be asked for where there is no browser.

import { given } from './given.ts';
import { dressed } from './looks.ts';
import { SIZES, TONES, type Board, type Node, type Part } from './board.ts';
import { UI } from './kinds/ui.tsx';
import { CONTENT } from './kinds/content.ts';
import { PLOT } from './kinds/plot.ts';
import { FLOWS } from './kinds/flows.ts';
import { outline } from './kinds/outline.ts';
import { escaped, lined, type Draw } from './kinds/kind.ts';
import { SHAPES } from './kinds/shapes.ts';

/** Each of them: `first` is the first line of its words, `rest` the others. */
const DRAWN: Record<Exclude<Part, 'path'>, Draw> = {
  ...SHAPES, ...CONTENT, ...FLOWS, ...UI, chart: PLOT,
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
  const known = Object.hasOwn(DRAWN, item.kind) ? DRAWN[item.kind as Exclude<Part, 'path'>] : null;
  const [w, h] = SIZES.path;
  const { classes, style } = dressed(item);
  const own = Object.hasOwn(parts, item.kind) ? parts[item.kind] : null;
  // One a board brings was written by somebody. It is held to what the page lets through (given.ts), and
  // its links lead nowhere: this is drawn in the app itself.
  const inside = item.kind === 'path' ? outline({ ...item, w: item.w ?? w, h: item.h ?? h }) : known ? known(first, rest, item.text ?? '', item.w, tone, item.h) : own ? given.html(own.html.replace(/\{(title|body)\}/gu, (_, what: string) => (what === 'title' ? escaped(first) : lined(rest)))).replace(/<(\/?)a(?=[\s>])/gu, '<$1span') : '';
  return `<div class="ink-part tone-${tone ?? 'none'}${classes}"${style ? ` style="${escaped(style)}"` : ''}>${inside}</div>`;
}
