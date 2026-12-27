import { amount, escaped, split, type Draw } from './kind.ts';
import type { Chart } from '../board.ts';

/** What a `chart` can be (plot-read.ts). */
export const PLOTS = ['bars', 'stacked', 'rows', 'line', 'area', 'radar', 'scatter'] as const;
export type Plot = (typeof PLOTS)[number];

// A drawing is told no width or height, so what is measured is left to CSS: the marks are placed in shares of
// their box, the words are HTML and never stretched, and a column too narrow for its words asks by itself.

/** One line of data. `said`: the number as it was written. `value` is null where no number can be read. */
interface Datum { label: string; said: string; value: number | null }
/** What stands for a number that could not be read: never 0, which would be taken for one. */
const NONE = '—';

function datum(line: string): Datum | null {
  const [label, after] = split(line) ?? [];
  const value = after === undefined ? null : amount(after);
  return value === null ? null : { label: label!, said: after!, value };
}
const bare = (line: string): Datum => ({ label: line.replace(/[:：]$/u, ''), said: NONE, value: null });

/** A first line that is no data is the title. */
export function read(text: string, one: (line: string) => Datum | null = datum): { title: string; data: Datum[] } {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const title = lines.length && !one(lines[0]!) ? lines.shift()! : '';
  return { title, data: lines.map((line) => one(line) ?? bare(line)) };
}

/** The rows of a chart that are drawn without a number, for whoever wrote them. */
export function unreadRows(kind: string, text: string): string[] {
  if (kind !== 'bars' && kind !== 'trend' && kind !== 'pie' && kind !== 'progress') return [];
  const one = kind === 'progress' ? step : datum;
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length && !one(lines[0]!)) lines.shift();
  return lines.filter((line) => !one(line));
}

const chart = (of: string, title: string, inside: string) => `<div class="ink-chart ink-${of}">${title ? `<h3>${escaped(title)}</h3>` : ''}${inside}</div>`;
const share = (part: number) => Math.round(part * 10_000) / 10_000;
const named = ({ label, said }: Datum) => escaped(label ? `${label}: ${said}` : said);

// --- Columns: bars and a line ---------------------------------------------------------------------

/** How wide a column has to be for a value of so many letters, and for a word of a label. */
const VALUES = [24, 36, 52, 68, 96];
export const LABELS = [16, 24, 28, 32, 48, 64];
/** Of how many columns one label is left, as they get narrower. */
const STRIDES = [2, 4, 8, 16];
const HAN = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFF60]/u;
const wide = (text: string) => [...text].reduce((sum, letter) => sum + (HAN.test(letter) ? 13 : 7), 0);
export const fit = (steps: number[], need: number) => steps.find((step) => step >= need) ?? steps.at(-1)!;
/** What all the labels begin with up to a mark, such as a year: said once on the first, so that the rest can be told apart where they are cut short. */
function begun(labels: string[]): number {
  if (labels.length < 2) return 0;
  const first = labels[0]!;
  let same = 0;
  while (same < first.length && labels.every((label) => label[same] === first[same])) same += 1;
  while (same > 0 && !/[\s\-/.年]/u.test(first[same - 1]!)) same -= 1;
  return labels.every((label) => label.length > same) && same > 2 ? same : 0;
}
/** A label may go in two lines: its longest word has to fit, and two letters of what breaks anywhere. */
export const longest = (label: string) => Math.max(0, ...label.split(/\s+/u).map((word) => (HAN.test(word) ? Math.min(wide(word), 26) : wide(word))));

function columns(of: 'bars' | 'trend', text: string): string {
  const { title, data } = read(text);
  const n = data.length;
  // Without a number it takes no part in the scale and has no mark.
  const values = data.map((one) => one.value ?? 0);
  const known = data.flatMap((one) => (one.value === null ? [] : [one.value]));
  // Bars stand on nothing, so zero is always among them. A line shows how it goes, and takes what there is.
  const [low, high] = of === 'bars' || !known.length ? [Math.min(0, ...known), Math.max(0, ...known)] : [Math.min(...known), Math.max(...known)];
  const at = (value: number) => share(high > low ? (value - low) / (high - low) : of === 'bars' ? 0 : 0.5);
  const [most, least] = [data.findIndex((one) => one.value === Math.max(...known)), data.findIndex((one) => one.value === Math.min(...known))];
  // Where there is no room for every value, these are still said. One is above its mark and one below, so they never meet.
  const key = (i: number) => i === most || (i === least && (of === 'bars' ? values[i]! < 0 : values[least] !== values[most]));
  const under = (i: number) => (of === 'bars' ? values[i]! < 0 : i !== most && (i === least || values[i]! < ((values[i - 1] ?? values[i + 1] ?? 0) + (values[i + 1] ?? values[i - 1] ?? 0)) / 2));
  const value = fit(VALUES, Math.max(0, ...data.map((one) => wide(one.said))));
  const cut = begun(data.map((one) => one.label));
  const ticked = data.map((one, i) => (i ? one.label.slice(cut) : one.label));
  const label = fit(LABELS, Math.max(0, ...ticked.map((one) => longest(one) + 4)));

  const cells = data.map((one, i) => {
    const now = values[i]!;
    const mark = of === 'bars' ? `<i style="--at:${at(Math.min(0, now))};--size:${one.value === null ? 0 : share(Math.abs(at(now) - at(0)))}"></i>` : one.value === null ? '' : `<i style="--at:${at(now)}"></i>`;
    const end = one.value === null ? at(0) : of === 'bars' && now < 0 ? at(now) : at(of === 'bars' ? Math.max(0, now) : now);
    return `<div class="ink-col${under(i) ? ' ink-under' : ''}${key(i) ? ' ink-key' : ''}${i < n / 2 ? '' : ' ink-late'}" style="grid-column:${i + 1}" data-tip="${named(one)}">${mark}<b style="--at:${end}">${escaped(one.said)}</b></div>`;
  }).join('');
  const ticks = data.some((one) => one.label) ? data.map((_, i) => {
    const off = STRIDES.filter((stride) => i % stride || (i && i + stride > n)).map((stride) => ` ink-x${stride}`).join('');
    return `<div class="ink-tick${i ? '' : ' ink-first'}${off}" style="grid-column:${i + 1};--left:${n - i}"><span data-whole>${escaped(ticked[i]!)}</span></div>`;
  }).join('') : '';
  const points = data.flatMap((one, i) => (one.value === null ? [] : [[(i + 0.5) / n, 1 - at(one.value)] as const]));
  const path = points.map(([x, y]) => `${share(x * 100)},${share(y * 100)}`).join(' ');
  const line = of === 'trend' && known.length > 1 ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="${share(points[0]![0] * 100)},100 ${path} ${share(points.at(-1)![0] * 100)},100"/><polyline points="${path}"/></svg>` : '';
  const zero = of === 'bars' || (low < 0 && high > 0) ? at(0) : 0;
  const foot = of === 'trend' || low < 0 ? ' ink-foot' : '';
  return chart(of, title, `<div class="ink-plot ink-v${value} ink-n${label}${foot}" style="--of:${Math.max(1, n)}"><s style="--at:${zero}"></s>${line}${cells}${ticks}</div>`);
}

// --- A donut --------------------------------------------------------------------------------------

const FEW = 4;
const HUES = ['--blue', '--orange', '--green', '--red', '--yellow', '--ink-3'];

function pie(text: string): string {
  const { title, data } = read(text);
  // What is below nothing is no share of a whole: it is named, and takes none of the ring.
  const parts = data.map((one) => Math.max(0, one.value ?? 0));
  const all = parts.reduce((sum, part) => sum + part, 0);
  // Shades of one colour can be told apart while there are few. Past that each has a colour of its own, and then again, paler.
  const shade = (i: number) => (data.length <= FEW ? `color-mix(in oklab,var(--data) ${Math.round(100 - (i * 70) / Math.max(1, data.length - 1))}%,var(--raise))`
    : `color-mix(in oklab,var(${HUES[i % HUES.length]}) ${Math.max(30, 100 - Math.floor(i / HUES.length) * 45)}%,var(--raise))`);
  const gap = parts.filter(Boolean).length > 1 ? 0.8 : 0;
  let from = 0;
  const slices = data.map((_, i) => {
    if (!parts[i]) return '';
    const size = (parts[i]! / all) * 100;
    const drawn = share(Math.max(0.3, size - gap));
    const slice = `<circle r="40" pathLength="100" style="stroke:${shade(i)}" stroke-dasharray="${drawn} ${share(100 - drawn)}" stroke-dashoffset="${share(-from)}"/>`;
    from += size;
    return slice;
  }).join('');
  const ring = `<div class="ink-ring"><svg viewBox="-50 -50 100 100" aria-hidden="true"><g transform="rotate(-90)">${all > 0 ? slices : '<circle class="ink-none" r="40"/>'}</g></svg></div>`;
  const list = data.map((one, i) => `<i${parts[i] ? ` style="background:${shade(i)}"` : ''}></i><span>${escaped(one.label)}</span><b data-whole>${escaped(one.said)}</b>`).join('');
  return chart('pie', title, `<div class="ink-donut">${ring}${list ? `<div class="ink-legend">${list}</div>` : ''}</div>`);
}

// --- Progress -------------------------------------------------------------------------------------

const SHARE = /^(\d+(?:\.\d+)?) ?[/／] ?(\d+(?:\.\d+)?)$/u;
/** `value`: how much of the bar is filled, of 100. */
export function step(line: string): Datum | null {
  const [label, after] = split(line) ?? [];
  const [, done, of] = (after === undefined ? null : SHARE.exec(after)) ?? [];
  if (done) return { label: label!, said: `${done}/${of}`, value: (Number(done) / Number(of)) * 100 || 0 };
  const one = datum(line);
  return one && { ...one, said: /[%％]$/u.test(one.said) ? one.said : `${one.said}%` };
}
const track = (value: number) => `<div class="ink-track"><i style="width:${share(Math.min(100, Math.max(0, value)))}%"></i></div>`;

function progress(text: string): string {
  const { title, data } = read(text, step);
  const rows = data.map((one) => `<div class="ink-step"><p><span>${escaped(one.label)}</span><b>${escaped(one.said)}</b></p>${track(one.value ?? 0)}</div>`).join('');
  return chart('progress', title, rows || track(0));
}

/** Numbers, drawn. */
export const CHARTS: Record<Exclude<Chart, 'chart'>, Draw> = {
  bars: (_first, _rest, text) => columns('bars', text),
  trend: (_first, _rest, text) => columns('trend', text),
  pie: (_first, _rest, text) => pie(text),
  progress: (_first, _rest, text) => progress(text),
};

const at = (part: string) => `calc(var(--foot) + (100% - var(--head) - var(--foot)) * ${part})`;
/** Where there is not room for all the words: fewer of them, and each over the columns that are left without. */
const narrow = (width: number, css: string) => `@container (width < ${width}px){${css}}`;

export const CHARTS_CSS: string[] = [
  '.inkboard .ink-chart{--data:var(--hue,var(--blue));display:flex;flex-direction:column;justify-content:center;gap:var(--space-2);min-width:0;padding:var(--space-4);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--raise);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
  '.inkboard .tone-none>.ink-chart{--data:var(--blue)}',
  '.inkboard .ink-chart b{font:var(--font-note);color:var(--ink-2)}',
  '.inkboard .ink-chart i{font-style:normal}',

  '.inkboard .ink-plot{--head:var(--space-5);--foot:0px;position:relative;flex:1 0 auto;display:grid;grid-template-columns:repeat(var(--of),minmax(0,1fr));grid-template-rows:minmax(var(--space-16),1fr) auto}',
  '.inkboard .ink-plot.ink-foot{--foot:var(--space-5)}',
  `.inkboard .ink-plot>s{position:absolute;grid-area:1/1/2/-1;left:0;right:0;bottom:${at('var(--at)')};height:var(--hair);background:var(--line-2)}`,
  '.inkboard .ink-plot>svg{position:absolute;grid-area:1/1/2/-1;left:0;top:var(--head);width:100%;height:calc(100% - var(--head) - var(--foot));overflow:visible}',
  '.inkboard .ink-plot polygon{fill:var(--data);opacity:.1}',
  '.inkboard .ink-plot polyline{fill:none;stroke:var(--data);stroke-width:2;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}',
  '.inkboard .ink-col{position:relative;grid-row:1;container-type:inline-size}',
  '.inkboard .ink-col>i{position:absolute;left:50%;translate:-50% 0;background:var(--data)}',
  `.inkboard .ink-bars .ink-col>i{bottom:${at('var(--at)')};width:min(68%,var(--space-8));height:calc((100% - var(--head) - var(--foot)) * var(--size));border-radius:var(--radius-xs) var(--radius-xs) 0 0}`,
  '.inkboard .ink-bars .ink-under>i{border-radius:0 0 var(--radius-xs) var(--radius-xs)}',
  `.inkboard .ink-trend .ink-col>i{bottom:calc(${at('var(--at)')} - var(--space-1));width:var(--space-2);height:var(--space-2);border-radius:50%;box-shadow:0 0 0 2px var(--raise)}`,
  `.inkboard .ink-col>b{position:absolute;left:50%;translate:-50% 0;bottom:${at('var(--at)')};white-space:nowrap;text-shadow:0 0 2px var(--raise),0 0 2px var(--raise)}`,
  `.inkboard .ink-col.ink-under>b{bottom:calc(${at('var(--at)')} - var(--space-5))}`,
  `.inkboard .ink-trend .ink-col>b{bottom:calc(${at('var(--at)')} + var(--space-half))}`,
  `.inkboard .ink-trend .ink-col.ink-under>b{bottom:calc(${at('var(--at)')} - var(--space-5) - var(--space-half))}`,
  '.inkboard .ink-tick{position:relative;grid-row:2;min-height:var(--space-5);padding-top:var(--space-1);container-type:inline-size}',
  '.inkboard .ink-tick>span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:0 var(--space-half);font:var(--font-note);color:var(--ink-3);text-align:center;text-wrap:balance}',
  ...VALUES.map((width) => narrow(width, `.inkboard .ink-v${width}>.ink-col:not(.ink-key)>b{display:none}.inkboard .ink-v${width}>.ink-key>b{left:0;translate:none}.inkboard .ink-v${width}>.ink-key.ink-late>b{left:auto;right:0}`)),
  narrow(12, '.inkboard .ink-trend .ink-col:not(.ink-key)>i{display:none}'),
  ...LABELS.flatMap((width) => STRIDES.map((stride) => narrow((width * 2) / stride,
    `.inkboard .ink-n${width}>.ink-tick>span{position:absolute;left:50%;translate:-50% 0;display:block;width:calc(min(${stride},var(--left)) * 100%);white-space:nowrap;text-overflow:ellipsis}` +
    // The first has no room to its left: it begins where its bar does.
    `.inkboard .ink-n${width}>.ink-first>span{left:0;translate:none;padding-left:max(16%,calc(50% - var(--space-4)));text-align:left}.inkboard .ink-n${width}>.ink-x${stride}>span{display:none}`))),

  '.inkboard .ink-donut{flex:1 0 auto;display:flex;align-items:center;gap:var(--space-4);container-type:inline-size}',
  // The ring is as large as its place allows and takes no height of its own: the list beside it says how tall.
  '.inkboard .ink-ring{position:relative;align-self:stretch;flex:0 1 40%;max-width:calc(var(--space-16) * 3);min-height:var(--space-16)}',
  '.inkboard .ink-ring>svg{position:absolute;inset:0;width:100%;height:100%}',
  '.inkboard .ink-ring circle{fill:none;stroke-width:16}',
  '.inkboard .ink-ring .ink-none{stroke:var(--press)}',
  '.inkboard .ink-ring:only-child{flex:1}',
  // In a narrow one the words need the room more than the ring does.
  narrow(240, '.inkboard .ink-ring{flex-basis:var(--space-12)}.inkboard .ink-ring+.ink-legend{margin-left:calc(var(--space-2) * -1)}'),
  '.inkboard .ink-legend{flex:1;min-width:0;display:grid;grid-template-columns:auto minmax(0,1fr) fit-content(60%);align-content:center;align-items:start;column-gap:var(--space-2);font:var(--font-note)}',
  '.inkboard .ink-legend>i{width:var(--space-2);height:var(--space-2);margin-top:calc((1lh - var(--space-2)) / 2);border-radius:var(--radius-xs);background:var(--press)}',
  '.inkboard .ink-legend>span{color:var(--ink-2)}',
  '.inkboard .ink-legend>b{overflow:hidden;color:var(--ink);text-align:end;text-overflow:ellipsis;white-space:nowrap}',

  '.inkboard .ink-step{display:flex;flex-direction:column;gap:var(--space-1)}',
  '.inkboard .ink-step>p{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--space-3);color:var(--ink)}',
  '.inkboard .ink-step>p>span{min-width:0}',
  '.inkboard .ink-step b{flex:none;max-width:50%}',
  '.inkboard .ink-track{flex:none;height:var(--space-2);overflow:hidden;border-radius:var(--radius-full);background:var(--press)}',
  '.inkboard .ink-track>i{display:block;height:100%;border-radius:var(--radius-full);background:var(--data)}',
];

/** What agents are told: how large each is and what it makes of its `text`. */
export const CHARTS_ABOUT = [
  'Charts. Data lines are "label: number" (full-width colon, thousands commas, %, k, 万, 亿 and a short unit are fine; a line without a readable number shows "—"). A first line that is not data is the title. `tone` colours the data.',
  'bars (320x200): one upright bar a line, in the order given, negative ones below zero.',
  'trend (320x200): a line chart, one point a line, left to right; the scale runs from the smallest to the largest value, not from zero.',
  'pie (320x200): a donut with every label and value listed beside it; negative values take no share. Grows taller for a long list.',
  `chart (440x300): several series side by side. The first line is "type: title", the type one of ${PLOTS.join(', ')}; then rows as in a table, "label | number | number", the first of them the names: "Subject | Ming | Hong". "rows" are bars that lie. A scatter has "label | x | y" a line.`,
  'progress (280x64): one bar a line, "label: 60" (percent) or "label: 3/5". Grows taller for more lines.',
].join('\n');
