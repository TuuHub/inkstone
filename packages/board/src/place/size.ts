// How large a thing has to be for its words, for one that an agent put on a
// board without saying. Generously, since nothing here can measure letters: a
// box a little too large looks fine, and one too small cuts its words off or
// grows onto what is below. place.ts puts them where they go.

import { chartRead } from '../kinds/charts.ts';
import { tableRows } from '../kinds/content.ts';
import { isTicked } from '../rows.ts';
import { SIZES, sizeOf, type Board, type Part } from '../board.ts';
import { cornered, tall } from './measure.ts';
import { long } from './notes.ts';

/** Added to what the estimate says, which knows nothing of the type it is set in. */
const SLACK = 1.1;
/** How much wider than the estimate takes them to be the capitals and other broad letters make a text. */
const broadened = (text: string) => {
  const more = (text.match(/[MWmw@%]/gu)?.length ?? 0) * 6.5 + (text.match(/[A-LN-VX-Z0-9]/gu)?.length ?? 0) * 2.5;
  return 1 + more / Math.max(1, long(text));
};
/** Room a line of words needs beside the padding, at any width. */
const wide = (text: string) => Math.ceil(long(text) * broadened(text) * SLACK);
const said = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
/** The longest stretch that no line break can go into: a word, or one Han or kana letter. */
const word = (text: string) => Math.max(0, ...text.split(/[\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]+/u).map(wide));

/** How wide a shape has to be so that so many points of words stand in one line inside it (kinds/shapes.ts). */
const AROUND: Partial<Record<Part, (inside: number) => number>> = {
  box: (inside) => inside + 26, hexagon: (inside) => Math.min(inside + 48, inside / 0.6),
  parallelogram: (inside) => Math.min(inside + 40, inside / 0.6),
  oval: (inside) => inside / 0.72, diamond: (inside) => inside / 0.58,
  cylinder: (inside) => inside + 24, document: (inside) => inside + 24, note: (inside) => inside + 32, actor: (inside) => inside,
  card: (inside) => inside * 1.2 + 34, stat: (inside) => inside + 34, person: (inside) => inside + 78, callout: (inside) => inside + 60,
  text: (inside) => inside, heading: (inside) => inside * 1.43,
  quote: (inside) => inside + 18, class: (inside) => inside + 34, code: (inside) => inside * 1.07 + 34, kanban: (inside) => inside + 42,
};
/** As wide as one grows by itself to keep its words in few lines. */
const BROAD: Partial<Record<Part, number>> = {
  diamond: 320, oval: 280, heading: 640, text: 480, code: 640, note: 240, kanban: 280, callout: 420, quote: 420, class: 420,
};
/** And never wider than this, however long one word is. */
const WIDEST = 720;

/** The width a thing of its own takes: its usual one, or as much more as its words ask for. */
function broad(kind: string, text: string, usual: number, radius = 0): number {
  const all = said(text);
  if (!all.length) return usual;
  const [first = '', ...rest] = all;
  const most = Math.max(...all.map(wide));
  switch (kind) {
    // One line each, which does not break.
    case 'button': return Math.max(usual, wide(first) + 40);
    case 'tag': return Math.max(usual, wide(first) + 28);
    // Rows and labels that are cut off where they are longer.
    case 'class': return Math.max(usual, Math.min(480, most + 34));
    case 'list': return Math.max(usual, Math.min(480, most + (isTicked(kind, text) ? 62 : 44)));
    // Those that stand in a row take one step for each label.
    case 'chart': {
      const { type, rows, names } = chartRead(text);
      if (!['bars', 'stacked', 'line', 'area'].includes(type)) return usual;
      return Math.max(usual, Math.min(WIDEST, rows.length * Math.max(type === 'bars' ? names.length * 18 : 0, Math.min(120, Math.max(32, ...rows.map(({ label }) => wide(label) + 16))))));
    }
    case 'formula': return Math.max(usual, Math.min(WIDEST, text.length * 11 + 40));
    case 'actor': return Math.max(usual, Math.min(200, Math.ceil(most / 16) * 8));
    case 'segments': return Math.max(usual, all.length * (Math.min(220, most) + 20) + 8);
    case 'switch': return Math.max(usual, Math.min(420, wide(first) + 92));
    case 'field': return Math.max(usual, Math.min(480, Math.max(wide(first) + 8, wide(rest.join(' ')) + 40)));
    case 'steps': return Math.max(usual, Math.min(900, all.length * Math.max(96, Math.min(160, most / 2 + 16))));
    case 'timeline': return Math.max(usual, Math.min(440, most + 56));
    case 'table': {
      const rows = tableRows(text);
      const each = Array.from({ length: Math.max(1, ...rows.map((row) => row.length)) }, (_, at) => Math.min(200, Math.max(...rows.map((row) => wide(row[at] ?? '')), 24) + 26));
      return Math.max(usual, Math.min(WIDEST, each.reduce((sum, one) => sum + one, 0)));
    }
    case 'quadrant': return Math.max(usual, Math.min(640, 2 * Math.min(300, most + 40)));
  }
  // The rounder a box is, the further its words keep from its ends.
  const around = kind === 'box' ? (inside: number) => Math.min(inside + cornered(Infinity, radius), Math.max(inside + 26, inside / 0.6)) : AROUND[kind as Part];
  if (!around) return usual;
  // A card and what is like it keep a title in one line where it can be; the rest fills two or three lines.
  const lined = Math.max(kind === 'card' || kind === 'person' ? Math.min(wide(first), 280) : 0, most / (most > 3 * usual ? 3 : 2));
  const least = Math.max(word(kind === 'stat' ? rest.join(' ') : text), kind === 'stat' ? wide(first) * 2 : 0, kind === 'person' ? Math.min(wide(first), 200) : 0);
  const want = Math.max(Math.min(BROAD[kind as Part] ?? 320, around(lined)), Math.min(WIDEST, around(least)));
  return Math.max(usual, Math.ceil(want / 8) * 8);
}

/** The width and height of a thing: what was said of either is kept, and it is never smaller than its words. */
export function sized(kind: string, text: string, parts: Board['parts'] = {}, given: { w?: number; h?: number; radius?: number } = {}, scale = 1): { w: number; h: number } {
  const [usualW, usualH] = sizeOf(kind, parts);
  const own = !Object.hasOwn(SIZES, kind);
  const radius = given.radius === undefined ? undefined : given.radius / scale;
  const w = given.w ?? (kind === 'html' || own ? usualW : scale === 1 ? broad(kind, text, usualW, radius)
    : Math.max(usualW, Math.min(WIDEST, broad(kind, text, usualW / scale, radius) * scale)));
  const all = said(text);
  let need = 0;
  if (all.length && kind !== 'html' && kind !== 'frame') {
    // One a board brings is taken to be words in a card. The rest are measured a little narrower than they are.
    need = scale * (own ? all.reduce((sum, line) => sum + Math.ceil((long(line) * SLACK) / Math.max(14, w / scale - 40)), 0) * 20 + 32 : tall(kind, text, w / SLACK / scale, radius));
  }
  return { w: Math.ceil(w), h: Math.max(given.h ?? usualH, Math.ceil(need / 8) * 8) };
}
