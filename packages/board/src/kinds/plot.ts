// Charts, drawn by Apache ECharts as SVG in words, with no page to measure in. Its
// colours are names of the interface's own, so that one that is drawn is light or
// dark with what it stands in.

import { BarChart, FunnelChart, LineChart, PieChart, RadarChart, ScatterChart } from 'echarts/charts';
import { GridComponent, RadarComponent } from 'echarts/components';
import { init, use as bring } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

import { SIZES } from '../board.ts';
import { begun, chartRead, leastHigh, legendOf, NONE, type Read } from './charts.ts';
import { escaped, type Draw } from './kind.ts';

bring([BarChart, FunnelChart, LineChart, PieChart, RadarChart, ScatterChart, GridComponent, RadarComponent, SVGRenderer]);

const HUES = ['--blue', '--orange', '--green', '--red', '--yellow', '--ink-3'];
const ownOf = (tone = 'blue') => (tone === 'gray' ? '--ink-3' : `--${tone}`);
/** The first in the colour of the thing, and the others in those that are left, then again, paler. */
function colours(many: number, tone?: string): string[] {
  const all = [ownOf(tone), ...HUES.filter((hue) => hue !== ownOf(tone))];
  return Array.from({ length: many }, (_, at) => (at < all.length ? `var(${all[at]})` : `color-mix(in oklab,var(${all[at % all.length]}) 50%,var(--raise))`));
}
/** Shades of one colour can be told apart while there are few. Past that each has a colour of its own. */
const shades = (many: number, tone?: string) => (many > 4 ? colours(many, tone)
  : Array.from({ length: many }, (_, at) => `color-mix(in oklab,var(${ownOf(tone)}) ${Math.round(100 - (at * 70) / Math.max(1, many - 1))}%,var(--raise))`));

const LETTERS = 12;
const WORDS = { color: 'var(--ink-3)', fontSize: LETTERS, fontFamily: 'var(--sans)' };
const SAID = { ...WORDS, color: 'var(--ink-2)' };
const RULE = { lineStyle: { color: 'var(--line-2)', width: 1 } };
/** With more than this in a row, not each says its number. */
const SAYS = 12;
/** About how wide these words are: Han and kana take a whole letter's square. */
const wide = (words: string) => [...words].reduce((sum, letter) => sum + (letter > '\u2e7f' ? LETTERS : 7), 0);

/** The ring alone. What each part is and says stands beside it. */
const ring = ({ rows }: Read, colour: string[]) => ({
  series: [{
    type: 'pie', radius: ['68%', '100%'], silent: true, label: { show: false }, stillShowZeroSum: false, emptyCircleStyle: { color: 'var(--press)' },
    // What is below nothing is no share of a whole.
    data: rows.map(({ values }, at) => ({ value: Math.max(0, values[0] ?? 0), itemStyle: { color: colour[at], borderColor: 'var(--raise)', borderWidth: rows.length > 1 ? 2 : 0 } })),
  }],
});

/** Each stage as wide as its number, its name on its left and the number on its right. */
function funnel({ rows }: Read, colour: string[], width: number) {
  const counted = rows.some(({ values }) => values[0] !== null);
  // With no number anywhere it still narrows, evenly.
  const values = rows.map((row, at) => (counted ? Math.max(0, row.values[0] ?? 0) : rows.length - at * 0.6));
  const said = rows.map((row) => (counted ? row.said[0]! : ''));
  const [left, right] = [rows.map(({ label }) => label), said].map((words, at) => Math.min(width * (at ? 0.3 : 0.4), Math.max(0, ...words.map(wide)) + 16)) as [number, number];
  const place = { type: 'funnel', sort: 'none', left, right, top: 0, bottom: 0, min: 0, max: Math.max(1, ...values), minSize: 4, gap: 2, silent: true, labelLine: { length: 8, lineStyle: { opacity: 0 } } };
  const words = (all: string[], room: number) => values.map((value, at) => ({ value, label: { formatter: () => all[at]!, width: room - 12, overflow: 'break' } }));
  return {
    series: [
      { ...place, label: { ...SAID, position: 'left' }, data: words(rows.map(({ label }) => label), left).map((one, at) => ({ ...one, itemStyle: { color: colour[at], borderColor: 'transparent' } })) },
      { ...place, label: { ...SAID, position: 'right', color: 'var(--ink)', fontWeight: 600 }, itemStyle: { color: 'transparent', borderColor: 'transparent' }, data: words(said, right) },
    ],
  };
}

function radar({ names, rows }: Read, colour: string[]) {
  const numbers = rows.flatMap(({ values }) => values).filter((value) => value !== null);
  // A scale that all of its axes share, up to a round number.
  const most = Math.max(0, ...numbers);
  const step = 10 ** Math.floor(Math.log10(most || 1));
  const max = Math.ceil(most / step) * step;
  return {
    radar: { radius: '76%', splitNumber: 4, indicator: rows.map(({ label }) => ({ name: label, max, min: Math.min(0, ...numbers) })), axisName: SAID, axisLine: RULE, splitLine: RULE, splitArea: { show: false } },
    series: [{ type: 'radar', symbolSize: 5, data: names.map((name, at) => ({ name, value: rows.map(({ values }) => values[at] ?? '-'), lineStyle: { width: 2, color: colour[at] }, itemStyle: { color: colour[at] }, areaStyle: { color: colour[at], opacity: 0.12 } })) }],
  };
}

const SCALE = { type: 'value', axisLabel: WORDS, splitLine: RULE, axisLine: { show: false }, axisTick: { show: false } };
/** The words of the axes lie in it, as wide as they are. */
const GRID = { left: 4, right: 12, top: 12, bottom: 4, outerBoundsMode: 'same', outerBoundsContain: 'axisLabel' };

function scatter({ names, rows }: Read, colour: string[]) {
  const [x = '', y = ''] = names;
  const name = { nameTextStyle: WORDS, scale: true, boundaryGap: ['6%', '12%'] };
  return {
    grid: { ...GRID, top: y ? 28 : 12, bottom: x ? 24 : 4 }, xAxis: { ...SCALE, ...name, name: x, nameLocation: 'middle', nameGap: 28 }, yAxis: { ...SCALE, ...name, name: y, nameTextStyle: { ...WORDS, align: 'left' } },
    series: [{ type: 'scatter', symbolSize: 10, itemStyle: { color: colour[0], opacity: 0.8 }, label: { show: true, position: 'top', formatter: '{b}', ...SAID }, labelLayout: { hideOverlap: true }, data: rows.filter(({ values }) => values[0] !== null && values[1] !== null).map(({ label, values }) => ({ name: label, value: values.slice(0, 2) })) }],
  };
}

/** Bars and lines, along a row of labels. */
function along({ type, names, rows }: Read, colour: string[], width: number) {
  const lying = type === 'rows';
  const lined = type === 'line' || type === 'area';
  /** One series says its numbers itself, as they were written, and needs no scale beside it. */
  const says = names.length === 1 && rows.length <= SAYS;
  const same = begun(rows.map(({ label }) => label));
  const room = Math.max(24, (width - 16) / Math.max(1, rows.length) - 4);
  const steps = {
    type: 'category', data: rows.map(({ label }, at) => (at ? label.slice(same) : label)), axisLine: RULE, axisTick: { show: false }, boundaryGap: !lined || says, ...(lying ? { inverse: true } : {}),
    axisLabel: { ...WORDS, interval: rows.length > 16 ? 'auto' : 0, hideOverlap: rows.length > 16, width: lying ? width * 0.35 : room, overflow: 'break', lineHeight: 15 },
  };
  // The number of the lowest stands under it, over the labels.
  const scale = { ...SCALE, ...(type === 'line' ? { scale: true } : {}), ...(says ? { axisLabel: { show: false }, splitLine: { show: false }, ...(type === 'line' ? { boundaryGap: ['15%', 0] } : {}) } : {}) };
  const one = rows.map(({ values }) => values[0] ?? null);
  // What hangs below nothing has its number on the other side of the line. The lowest point of a line has the line above it.
  const over = (at: number) => (lying ? 'right' : lined && [one[at - 1], one[at + 1]].every((next) => (next ?? Infinity) > (one[at] ?? 0)) && one.length > 1 ? 'bottom' : 'top');
  const longest = says ? Math.max(0, ...rows.map(({ said }) => wide(said[0]!))) : 0;
  return {
    grid: { ...GRID, ...(says ? lying ? { right: 12 + longest } : { top: 24 } : {}) },
    xAxis: lying ? scale : steps, yAxis: lying ? steps : scale,
    series: names.map((name, at) => ({
      name, itemStyle: { color: colour[at], ...(lined ? {} : { borderRadius: type === 'stacked' ? 0 : 4 }) }, labelLayout: { hideOverlap: true },
      data: rows.map(({ values, said }, row) => ({ value: values[at] ?? (says && !lined ? 0 : '-'), ...(says ? { label: { show: true, position: over(row), formatter: () => said[at]!, ...SAID } } : {}) })),
      ...(lined ? { type: 'line', symbolSize: 6, symbol: 'circle', connectNulls: true, lineStyle: { width: 2, color: colour[at] }, ...(type === 'area' ? { areaStyle: { color: colour[at], opacity: 0.14 } } : {}) }
        : { type: 'bar', barMaxWidth: 40, barGap: '15%', ...(type === 'stacked' ? { stack: 'all' } : {}) }),
    })),
  };
}

function option(read: Read, colour: string[], width: number) {
  if (read.type === 'pie') return ring(read, colour);
  if (read.type === 'funnel') return funnel(read, colour, width);
  if (read.type === 'radar') return radar(read, colour);
  if (read.type === 'scatter') return scatter(read, colour);
  return along(read, colour, width);
}

/** Past this the sum of a few, or how far they are apart, may be more than a number holds. */
const HUGE = 1e100;
/** What is drawn, with numbers that can be reckoned with: huge ones in shares of the largest, and the scale beside them says them as they are. */
function drawable(read: Read, colour: string[], width: number) {
  const most = Math.max(0, ...read.rows.flatMap(({ values }) => values.map((value) => Math.abs(value ?? 0))));
  if (most < HUGE) return option(read, colour, width);
  const made: Record<string, unknown> = option({ ...read, rows: read.rows.map((row) => ({ ...row, values: row.values.map((value) => value && (value / most) * 100) })) }, colour, width);
  const formatter = (share: number) => { const value = Number(((share / 100) * most).toPrecision(3)); return Number.isFinite(value) ? String(value) : ''; };
  for (const name of ['xAxis', 'yAxis']) {
    const axis = made[name] as { type: string; axisLabel: object } | undefined;
    if (axis?.type === 'value') made[name] = { ...axis, axisLabel: { ...axis.axisLabel, formatter } };
  }
  return made;
}

function svgOf(read: Read, colour: string[], width: number, height: number): string {
  if (!read.rows.length) return '';
  const chart = init(null, null, { renderer: 'svg', ssr: true, width, height });
  try {
    chart.setOption({ animation: false, ...drawable(read, colour, width) });
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

export const PLOT: Draw = (_first, _rest, text, width = SIZES.chart[0], tone, height = SIZES.chart[1]) => {
  const read = chartRead(text);
  const { type, title, rows } = read;
  const pie = type === 'pie';
  const colour = pie || type === 'funnel' ? shades(rows.length, tone) : colours(read.names.length, tone);
  const legend = legendOf(read);
  const least = leastHigh(read);
  // What is in the card beside the drawing: its edge, and a line for the title and for the names.
  const [w, h] = pie ? [192, 192] : [Math.max(80, width - 34), Math.max(least, height - 34 - (title ? 28 : 0) - (legend.length ? 28 : 0))];
  const drawn = `<div style="min-height:${pie ? 64 : least}px">${svgOf(read, colour, w, h)}</div>`;
  const parts = pie ? rows.map(({ label, said, values }, at) => `<i${(values[0] ?? 0) > 0 ? ` style="background:${colour[at]}"` : ''}></i><span>${escaped(label)}</span><b data-whole>${escaped(values[0] === null ? NONE : said[0]!)}</b>`).join('') : '';
  return `<div class="ink-chart ink-plot-${type}">${title ? `<h3>${escaped(title)}</h3>` : ''}${legend.length ? `<ul>${legend.map((name, at) => `<li><i style="background:${colour[at]}"></i>${escaped(name)}</li>`).join('')}</ul>` : ''}${pie ? `<div class="ink-parts">${drawn}${parts ? `<div class="ink-legend">${parts}</div>` : ''}</div>` : drawn}</div>`;
};

export const PLOT_CSS: string[] = [
  '.inkboard .ink-chart{display:flex;flex-direction:column;gap:var(--space-2);min-width:0;padding:var(--space-4);border:var(--hair) solid var(--line-2);border-radius:var(--radius-l);background:var(--raise);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
  '.inkboard .ink-chart i{width:var(--space-2);height:var(--space-2);border-radius:var(--radius-xs);background:var(--press)}',
  '.inkboard .ink-chart>ul{display:flex;flex-wrap:wrap;gap:0 var(--space-4);margin:0;padding:0;list-style:none;font:var(--font-note);color:var(--ink-2)}',
  '.inkboard .ink-chart li{display:flex;align-items:center;gap:var(--space-1)}',
  // The drawing takes what is left of the box, and asks for none of its own.
  '.inkboard .ink-chart>div{position:relative;flex:1 1 0}',
  '.inkboard .ink-chart svg{display:block;width:100%;height:100%;overflow:visible}',
  // The ring is as large as its place allows and takes no height of its own: the list beside it says how tall.
  '.inkboard .ink-chart>.ink-parts{flex:1 0 auto;display:flex;align-items:center;gap:var(--space-4);container-type:inline-size}',
  '.inkboard .ink-parts>div:first-child{position:relative;align-self:stretch;flex:0 1 40%;max-width:calc(var(--space-16) * 3)}',
  '.inkboard .ink-parts>div:first-child>svg{position:absolute;inset:0}',
  // In a narrow one the words need the room more than the ring does.
  '@container (width < 240px){.inkboard .ink-parts>div:first-child{flex-basis:var(--space-12)}.inkboard .ink-parts>.ink-legend{margin-left:calc(var(--space-2) * -1)}}',
  '.inkboard .ink-legend{flex:1;min-width:0;display:grid;grid-template-columns:auto minmax(0,1fr) fit-content(60%);align-content:center;align-items:start;column-gap:var(--space-2);font:var(--font-note)}',
  '.inkboard .ink-legend>i{margin-top:calc((1lh - var(--space-2)) / 2)}',
  '.inkboard .ink-legend>span{color:var(--ink-2)}',
  '.inkboard .ink-legend>b{overflow:hidden;color:var(--ink);text-align:end;text-overflow:ellipsis;white-space:nowrap}',
];
