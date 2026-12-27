// How tall a thing on a board is drawn at a width, as widgets/src/board-draw.ts finds by looking. There is no page
// to ask here, so the letters of the interface are known by their widths, words are broken into lines as a browser
// breaks them, and what each kind has around its words is what its styles say (widgets/src/board-kinds/).
// tests/browser/board-layout.browser.ts holds this to what is drawn.

import { fit, LABELS, longest, read, step } from '../../../widgets/src/board-kinds/charts.ts';
import { checklistRead, columns, partsOf, quoteRead, tableRows } from '../../../widgets/src/board-kinds/content.ts';
import { funnelRead, quadrantRead, timelineRead } from '../../../widgets/src/board-kinds/flows.ts';
import { legendOf, plotRead } from '../../../widgets/src/board-kinds/plot-read.ts';
import { isPicture, lengthOf, taking } from '../../../widgets/src/board-routes.ts';
import type { Part } from '../../../widgets/src/board.ts';

/** Of Inter at 14px, from the blank to the tilde. */
const ASCII = [
  3.8, 4.1, 6.7, 8.9, 9, 13.8, 9.1, 4.3, 5.1, 5.1, 7.2, 9.3, 4.1, 6.5, 4.1, 5.1, 8.9, 5.7, 8.6, 8.7, 9.1, 8.4, 8.8, 8, 8.7, 8.8, 4.1, 4.3, 9.3, 9.3, 9.3, 7.3,
  13.6, 9.8, 9.2, 10.2, 10.1, 8.4, 8.3, 10.5, 10.4, 3.8, 8, 9.5, 7.9, 12.7, 10.6, 10.7, 9, 10.7, 9, 9, 9.1, 10.4, 9.8, 13.9, 9.7, 9.6, 8.9, 5.1, 5.1, 5.1, 6.6, 6.4,
  4.6, 7.9, 8.6, 8, 8.6, 8.2, 5.3, 8.6, 8.4, 3.5, 3.5, 7.8, 3.5, 12.3, 8.3, 8.4, 8.6, 8.6, 5.3, 7.5, 4.7, 8.4, 8, 11.5, 7.7, 8, 7.8, 6.1, 4.7, 6.1, 9.3,
];
/** Signs, Han, kana and the rest that takes a whole letter's square. */
const FULL = /[\u2014\u2026\u2190-\u2bff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\u{1f300}-\u{3ffff}]/u;
/** Half of a flag. */
const FLAG = /\p{Regional_Indicator}/u;
/** A line may also break before and after each of these. */
const ALONE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60\u{20000}-\u{3ffff}]/u;
/** No line begins with one of the first, nor ends with one of the second. */
const CLOSES = /^[、。，．：；！？」』）】》〉!?,.:;)\]}%]/u;
const OPENS = /[「『（【《〈([{]$/u;

/** `even`: figures all as wide as each other, as in a column of numbers. */
interface Type { size?: number; bold?: boolean; even?: boolean; mono?: boolean; anywhere?: boolean }

function letter(one: string, { size = 14, bold, even, mono }: Type): number {
  // As the words of a line of the board are measured.
  if (FLAG.test(one) || isPicture(one)) return lengthOf(one, size, size);
  if (FULL.test(one)) return size;
  if (mono) return size * 0.6;
  const own = even && /\d/u.test(one) ? 9 : ASCII[one.codePointAt(0)! - 32] ?? (one === '·' ? 4.1 : 8.4);
  return own * (size / 14) * (bold ? 1.05 : 1);
}
/** How wide words are in one line. */
export const across = (words: string, type: Type = {}) => [...taking(words)].reduce((sum, one) => sum + letter(one, type), 0);

/** The stretches of a line that are not broken: words, and each Han letter with what may not be parted from it. */
function stretches(line: string): string[] {
  const out: string[] = [];
  let word = '';
  const end = () => { if (word) out.push(word); word = ''; };
  for (const one of line) {
    if (/\s/u.test(one) && one !== '\u00a0') { end(); out.push(' '); continue; }
    if (ALONE.test(one) && !CLOSES.test(one)) { if (!OPENS.test(word)) end(); word += one; if (!OPENS.test(one)) end(); continue; }
    if (CLOSES.test(one) && !word && out.length && out.at(-1) !== ' ') { out[out.length - 1] += one; continue; }
    word += one;
    if (one === '-' && word.length > 2) end();
  }
  end();
  return out;
}

/** How many lines one line of words is broken into at this width. */
function broken(line: string, width: number, type: Type): number {
  let [count, at] = [1, 0];
  for (const stretch of stretches(line)) {
    const wide = across(stretch, type);
    // A blank hangs over the end of its line.
    if (stretch === ' ') { at += wide; continue; }
    if (at > 0 && at + wide > width + 0.1) { count += 1; at = 0; }
    if (!type.anywhere || wide <= width + 0.1) { at += wide; continue; }
    for (const one of taking(stretch)) {
      const own = letter(one, type);
      if (at > 0 && at + own > width + 0.1) { count += 1; at = 0; }
      at += own;
    }
  }
  return count;
}
/** How many lines these take together. An empty last one takes none. */
const lines = (said: string[], width: number, type: Type = {}) => {
  const all = said.at(-1)?.trim() === '' ? said.slice(0, -1) : said;
  return all.reduce((sum, line) => sum + broken(line, Math.max(14, width), type), 0);
};

const trimmed = (all: string[]) => all.map((line) => line.trim()).filter(Boolean);

/** A shape, its words in the middle: what its sides and its top and foot take from them. */
const shape = (less: (w: number) => number, more: number) => (all: string[], w: number) => lines(all, w - less(w), { anywhere: true }) * 20 + more;
const slope = (most: number) => (w: number) => 2 * Math.min(most, w / 5);

/** The title of a chart, and the gap under it. */
const chartTitle = (title: string, w: number) => (title ? lines([title], w - 34, { bold: true, anywhere: true }) * 20 + 8 : 0);
/** Columns, and their labels below in one line, or in two where one does not fit and the columns are not too narrow for that. */
function plot(all: string[], w: number): number {
  const { title, data } = read(all.join('\n'));
  const each = (w - 34) / Math.max(1, data.length);
  const labels = data.map((one) => one.label).filter(Boolean);
  const ticks = !labels.length ? 0 : each < fit(LABELS, Math.max(...labels.map((label) => longest(label) + 4))) || labels.every((label) => across(label, { size: 12 }) <= each) ? 24 : 44;
  return 34 + chartTitle(title, w) + 64 + ticks;
}

/** By kind, how tall it has to be for these lines of words at this width. A kind that is not here keeps the height it has. */
const TALL: Partial<Record<Part, (all: string[], w: number) => number>> = {
  rect: shape(() => 26, 18),
  rounded: shape(() => 26, 18),
  terminal: shape((w) => slope(24)(w) + 2, 18),
  parallelogram: shape(slope(20), 18),
  hexagon: shape(slope(24), 18),
  cylinder: shape(() => 24, 44),
  document: shape(() => 24, 28),
  note: shape(() => 32, 32),
  // A share of the width and of the height lies inside the outline.
  ellipse: (all, w) => (lines(all, (w - 2) * 0.72, { anywhere: true }) * 20) / 0.66,
  diamond: (all, w) => (lines(all, w * 0.58, { anywhere: true }) * 20) / 0.4,
  // What the name needs below the figure, it has above it too.
  actor: (all, w) => Math.max(112, 56 + 2 * lines(all, w, { anywhere: true }) * 20),
  text: (all, w) => lines(all, w) * 20,
  heading: (all, w) => lines(all, w, { size: 20 }) * 28,
  callout: (all, w) => lines(all, w - 60) * 20 + 24,
  card: ([first = '', ...rest], w) => 34 + lines([first], w - 34, { size: 16, bold: true, anywhere: true }) * 24 + (rest.length ? 4 + lines(rest, w - 34, { anywhere: true }) * 20 : 0),
  // The first line is the number, in large letters.
  stat: ([first = '', ...rest], w) => 34 + lines([first], w - 34, { size: 29, anywhere: true }) * 36 + lines(rest, w - 34, { anywhere: true }) * 20,
  person: ([first = '', ...rest], w) => 18 + Math.max(36, (lines([first], w - 78, { anywhere: true }) + lines(rest, w - 78, { size: 12, anywhere: true })) * 20),
  // A title, then rows with a line between them.
  list: ([first = '', ...rest], w) => rest.reduce((sum, row) => sum + Math.max(1, lines([row], w - 34, { anywhere: true })) * 20 + 17, 17 + (first ? 16 + lines([first], w - 34, { bold: true, anywhere: true }) * 20 : 0)),
  checklist: (all, w) => {
    const { title, items } = checklistRead(all.join('\n'));
    const heading = title ? lines([title], w - 34, { bold: true, anywhere: true }) * 20 + 16 : 0;
    return items.reduce((sum, { said }) => sum + Math.max(1, lines([said], w - 62, { anywhere: true })) * 20 + 18, 18 + heading - (items.length ? 2 : 0));
  },
  class: (all, w) => partsOf(all.join('\n')).reduce((sum, part, at) => sum + 17 + lines(part, w - 34, { bold: !at, anywhere: true }) * 20, 1),
  code: (all, w) => {
    const said = /^\s*(?:[a-z][\w+#-]{0,19})?\s*$/iu.test(all[0] ?? '') ? all.slice(1) : all;
    return 26 + lines(said.join('\n').trimEnd().split('\n'), w - 34, { size: 13, mono: true, anywhere: true }) * 20;
  },
  quote: (all, w) => {
    const { lines: said, who } = quoteRead(all.join('\n'));
    return lines(said, w - 18, { anywhere: true }) * 20 + (who ? 8 + lines([who], w - 18, { size: 12, anywhere: true }) * 20 : 0);
  },
  kanban: ([first = '', ...rest], w) => {
    const cards = trimmed(rest);
    const head = 22 + Math.max(1, lines([first.trim()], w - 76, { bold: true, anywhere: true })) * 20;
    return cards.reduce((sum, card) => sum + lines([card], w - 42, { anywhere: true }) * 20 + 32, head);
  },
  timeline: (all, w) => {
    const { title, rows } = timelineRead(all.join('\n'));
    const dates = Math.min(w * 0.4, Math.max(0, ...rows.map(([when]) => across(when, { even: true }))));
    const room = dates ? w - dates - 28 : w - 20;
    const height = rows.reduce((sum, [when, what]) => sum + Math.max(1, lines([when], dates, { even: true, anywhere: true }), lines([what], room, { anywhere: true })) * 20 + 12, -12);
    return height + (title ? lines([title], w, { bold: true }) * 20 + 8 : 0);
  },
  // Rows of one height, the tallest.
  funnel: (all, w) => {
    const { title, stages } = funnelRead(all.join('\n'));
    const column = (said: string[], share: number, bold: boolean) => Math.min((w - 34) * share, Math.max(14, ...said.map((one) => across(one, { bold }))));
    const names = column(stages.map(({ label }) => label), 0.4, false);
    const counts = column(stages.map(({ count }) => count), 0.45, true);
    const row = Math.max(32, ...stages.map(({ label, count }) => 20 * Math.max(lines([label], names, { anywhere: true }), lines([count], counts, { anywhere: true }))));
    return 34 + Math.max(1, stages.length) * (row + 2) - 2 + chartTitle(title, w);
  },
  progress: (all, w) => {
    const { title, data } = read(all.join('\n'), step);
    const rows = data.reduce((sum, one) => sum + lines([one.label], w - 46 - Math.min((w - 34) / 2, across(one.said, { size: 12, even: true })), { anywhere: true }) * 20 + 24, -12);
    return 34 + (title ? lines([title], w - 34, { bold: true, anywhere: true }) * 20 + 12 : 0) + (data.length ? rows : 8);
  },
  // A ring, with its names beside it.
  pie: (all, w) => {
    const { title, data } = read(all.join('\n'));
    const inside = w - 34;
    // In a narrow one the ring is small, and the names get the room.
    const list = inside < 240 ? inside - 56 : inside - Math.min(192, inside * 0.4) - 16;
    const names = data.reduce((sum, one) => sum + Math.max(1, lines([one.label], list - 24 - Math.min(list * 0.6, across(one.said, { size: 12, even: true })), { size: 12, anywhere: true })) * 20, 0);
    return 34 + chartTitle(title, w) + Math.max(64, names);
  },
  // Its drawing takes what is left, and that is never less than this.
  chart: (all, w) => {
    const read = plotRead(all.join('\n'));
    return 34 + 120 + chartTitle(read.title, w) + (legendOf(read).length ? 28 : 0);
  },
  bars: plot,
  trend: plot,
  table: (all, w) => {
    const rows = tableRows(all.join('\n'));
    if (!rows.length) return 0;
    const wide = columns(rows, w);
    const most = (row: string[], bold: boolean) => Math.max(1, ...wide.map((share, at) => lines([row[at] ?? ''], ((w - 2) * share) / 100 - 24, { bold, anywhere: true })));
    return rows.reduce((sum, row, at) => sum + most(row, !at) * 20 + 17, 1);
  },
  button: () => 28,
  segments: () => 32,
  tag: (all, w) => lines(all.slice(0, 1), w - 16, { size: 12, bold: true, anywhere: true }) * 20,
  switch: (all, w) => Math.max(24, lines(all.slice(0, 1), w - 76) * 20) + 24,
  field: ([first = '', ...rest], w) => lines([first], w, { size: 12 }) * 20 + 4 + Math.max(32, lines([rest.join(' ')], w - 18, { anywhere: true }) * 20 + 12),
  // Stages in a row, at least 40 wide each, and more rows where they do not fit. A narrow one has its number over its name.
  steps: (all, w) => {
    const said = trimmed(all).map((line) => line.replace(/^\[[ x✓]?\]\s*/iu, ''));
    const most = Math.max(1, Math.min(said.length, Math.floor((w + 4) / 44)));
    let tall = 0;
    for (let at = 0; at < said.length; at += most) {
      const row = said.slice(at, at + most);
      const each = (w + 4) / row.length - 4;
      const [beside, over] = each < 96 ? [4, 20] : [40, 0];
      tall += 22 + over + 20 * Math.max(...row.map((one) => lines([one], each - beside, { bold: true, anywhere: true }))) + (at ? 4 : 0);
    }
    return tall;
  },
  // Four quarters, all as tall as the fullest. What is in one stands side by side while it fits.
  quadrant: (all, w) => {
    const { names, quarters } = quadrantRead(all.join('\n'));
    const inside = (w - 4) / 2 - 18;
    const each = quarters.map((things, quarter) => {
      let [used, row, sum] = [0, 0, -4];
      for (const thing of things) {
        const wide = Math.min(inside, across(thing, { size: 12 }) + 18);
        const high = lines([thing], inside - 18, { size: 12, anywhere: true }) * 20 + 6;
        if (row && used + 4 + wide > inside) { sum += row + 4; [used, row] = [0, 0]; }
        used += (row ? 4 : 0) + wide;
        row = Math.max(row, high);
      }
      const name = names[quarter] ? lines([names[quarter]], inside - 8, { bold: true, anywhere: true }) * 20 : 0;
      return 18 + name + (things.length ? sum + row + 4 + (name ? 8 : 0) : 0);
    });
    return 2 * Math.max(...each) + 4;
  },
};

/** How tall a thing of this kind has to be for its words at this width; 0 where its words say nothing of that. */
export function tall(kind: string, text: string, width: number): number {
  return text && Object.hasOwn(TALL, kind) ? TALL[kind as Part]!(text.split('\n'), width) : 0;
}
