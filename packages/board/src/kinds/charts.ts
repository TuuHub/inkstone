// What the words of a chart and of a progress say. Apart from what draws a chart, which is large
// and which a server that only sizes and tells of one has no use for (plot.ts).

import { tableRows } from './content.ts';
import { amount, split } from './kind.ts';

/** What a `chart` can be. */
export const PLOTS = ['bars', 'stacked', 'rows', 'line', 'area', 'pie', 'funnel', 'radar', 'scatter'] as const;
export type Plot = (typeof PLOTS)[number];
/** Those that show the parts of one series, each in a colour of its own. */
export const isParts = (type: Plot): boolean => type === 'pie' || type === 'funnel';

// --- A line with one number -----------------------------------------------------------------------

/** One line of data. `said`: the number as it was written. `value` is null where no number can be read. */
interface Datum { label: string; said: string; value: number | null }
/** What stands for a number that could not be read: never 0, which would be taken for one. */
export const NONE = '—';
/** What stands where there is no number, which names no series. */
const EMPTY = /^(?:[-—–−?？/]*|n\/?a|无|無)$/iu;

function datum(line: string): Datum | null {
  const [label, after] = split(line) ?? [];
  const value = after === undefined ? null : amount(after);
  return value === null ? null : { label: label!, said: after!, value };
}
const bare = (line: string): Datum => ({ label: line.replace(/[:：]$/u, ''), said: NONE, value: null });
const linesOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

const SHARE = /^(\d+(?:\.\d+)?) ?[/／] ?(\d+(?:\.\d+)?)$/u;
/** So many of 100, or of as many as it says. */
function step(line: string): Datum | null {
  const [label, after] = split(line) ?? [];
  const [, done, of] = (after === undefined ? null : SHARE.exec(after)) ?? [];
  if (done) return { label: label!, said: `${done}/${of}`, value: (Number(done) / Number(of)) * 100 || 0 };
  const one = datum(line);
  return one && { ...one, said: /[%％]$/u.test(one.said) ? one.said : `${one.said}%` };
}
/** The bars of a `progress`, `value` how much of each is filled, of 100. A first line that is no data is the title. */
export function progressRead(text: string): { title: string; data: Datum[] } {
  const lines = linesOf(text);
  const title = lines.length && !step(lines[0]!) ? lines.shift()! : '';
  return { title, data: lines.map((line) => step(line) ?? bare(line)) };
}

// --- A chart --------------------------------------------------------------------------------------

const TYPE = new RegExp(`^\\s*(${PLOTS.join('|')})\\s*(?:[:：]\\s*(.*))?$`, 'iu');

/** `names`: of the series. `rows`: a label, and what each series has there: null where that is no number, and as it was written. */
export interface Read { type: Plot; title: string; names: string[]; rows: { label: string; values: (number | null)[]; said: string[] }[] }

export function chartRead(text: string): Read {
  const lines = linesOf(text);
  const [, named, after = ''] = TYPE.exec(lines[0] ?? '') ?? [];
  const type = named ? named.toLowerCase() as Plot : 'bars';
  if (named) lines.shift();
  let title = after.trim();
  // One series is said as `label: number`, and several as the rows of a table.
  if (!lines.some((line) => line.includes('|'))) {
    // Stages can go without numbers, and the first is one of them then.
    if (!title && lines.length && !datum(lines[0]!) && (type !== 'funnel' || lines.some(datum))) title = lines.shift()!;
    return { type, title, names: [''], rows: lines.map((line) => datum(line) ?? bare(line)).map(({ label, said, value }) => ({ label, values: [value], said: [said] })) };
  }
  if (!title && !lines[0]!.includes('|')) title = lines.shift()!;
  const table = tableRows(lines.join('\n'));
  const many = Math.max(1, ...table.map((row) => row.length - 1));
  const [first = [], ...others] = table;
  // One cell short of the rest, its corner was left empty. Else it says the names where none of what it has is a number, or all are years.
  const short = others.length > 0 && first.length === many && others.some((row) => row.length > many);
  const headed = short || (others.length > 0 && ((first.slice(1).every((cell) => amount(cell) === null) && !first.slice(1).every((cell) => EMPTY.test(cell))) || first.slice(1).every((cell) => /^(?:19|20)\d\d年?$/u.test(cell))));
  const names = !headed ? [] : short ? first : first.slice(1);
  return {
    type, title, names: Array.from({ length: many }, (_, at) => names[at] ?? ''),
    rows: (headed ? others : table).map(([label = '', ...cells]) => ({ label, values: Array.from({ length: many }, (_, at) => amount(cells[at] ?? '')), said: Array.from({ length: many }, (_, at) => cells[at] || NONE) })),
  };
}
/** The words of a chart that is of another type, and else says what it did. */
export function retyped(text: string, type: Plot): string {
  const [first = '', ...rest] = text.split('\n');
  const [, named, after = ''] = TYPE.exec(first) ?? [];
  if (named) return [after ? `${type}: ${after}` : type, ...rest].join('\n');
  const { title } = chartRead(text);
  return title && title === first.trim() ? [`${type}: ${title}`, ...rest].join('\n') : `${type}\n${text}`;
}

/** The names that are shown under the title, each with its colour. The name of one alone is only that where there is no title. */
export const legendOf = ({ type, title, names }: Read): string[] => (type === 'scatter' || isParts(type) || !names.some(Boolean) || (names.length === 1 && title) ? [] : names);

/** How high the drawing of a chart has to be at least, whatever its box is. */
export const leastHigh = ({ type, rows }: Read): number => Math.max(120, rows.length * (type === 'funnel' ? 32 : type === 'rows' ? 24 : 0));

/** The rows that are drawn without a number, for whoever wrote them. An empty cell, or one with a dash, is meant to be none. */
export function unreadRows(kind: string, text: string): string[] {
  if (kind === 'progress') return progressRead(text).data.filter(({ value }) => value === null).map(({ label }) => label);
  if (kind !== 'chart') return [];
  const { type, rows } = chartRead(text);
  // Stages that say no number at all narrow evenly.
  if (type === 'funnel' && rows.every(({ values }) => values[0] === null)) return [];
  const table = text.includes('|');
  return rows.filter(({ values, said }) => values.some((value, at) => value === null && !(table && /^[-–—]?$/u.test(said[at]!)))).map(({ label, said }) => (table ? [label, ...said].join(' | ') : label));
}

/** What all the labels begin with up to a mark, such as a year: said once on the first, so that the rest can be told apart where they are cut short. */
export function begun(labels: string[]): number {
  if (labels.length < 2) return 0;
  const first = labels[0]!;
  let same = 0;
  while (same < first.length && labels.every((label) => label[same] === first[same])) same += 1;
  while (same > 0 && !/[\s\-/.年]/u.test(first[same - 1]!)) same -= 1;
  return labels.every((label) => label.length > same) && same > 2 ? same : 0;
}

/** What agents are told: how large each is and what it makes of its `text`. */
export const CHARTS_ABOUT = [
  'Charts. A number may have thousands commas, %, k, 万, 亿 and a short unit; one that cannot be read is left out. `tone` colours the first series.',
  `chart (440x300): the first line is "type: title", the type one of ${PLOTS.join(', ')}. Then one series as "label: number" a line, or several as in a table, "label | number | number", the first row their names: "Subject | Ming | Hong". "rows" are bars that lie. "pie" and "funnel" have one series: a funnel narrows from stage to stage, largest first. "line" runs from the smallest value and not from zero. A scatter has "label | x | y" a line.`,
  'progress (280x72): one bar a line, "label: 60" (percent) or "label: 3/5". A first line that is no data is the title. Grows taller for more lines.',
].join('\n');
