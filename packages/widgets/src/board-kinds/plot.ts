// Charts of several series, drawn by Apache ECharts as SVG in words, with no page
// to measure in. Its colours are names of the interface's own, so that one that is
// drawn is light or dark with what it stands in.

import { BarChart, LineChart, RadarChart, ScatterChart } from 'echarts/charts';
import { GridComponent, RadarComponent } from 'echarts/components';
import { init, use as bring } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

import { SIZES } from '../board.ts';
import { escaped, type Draw } from './kind.ts';
import { legendOf, plotRead, type Read } from './plot-read.ts';

bring([BarChart, LineChart, RadarChart, ScatterChart, GridComponent, RadarComponent, SVGRenderer]);

const HUES = ['--blue', '--orange', '--green', '--red', '--yellow', '--ink-3'];
/** The first in the colour of the thing, and the others in those that are left, then again, paler. */
function colours(many: number, tone = 'blue'): string[] {
  const own = tone === 'gray' ? '--ink-3' : `--${tone}`;
  const all = [own, ...HUES.filter((hue) => hue !== own)];
  return Array.from({ length: many }, (_, at) => (at < all.length ? `var(${all[at]})` : `color-mix(in oklab,var(${all[at % all.length]}) 50%,var(--raise))`));
}

const WORDS = { color: 'var(--ink-3)', fontSize: 12, fontFamily: 'var(--sans)' };
const RULE = { lineStyle: { color: 'var(--line-2)', width: 1 } };

function option({ type, names, rows }: Read, colour: string[]) {
  const numbers = rows.flatMap(({ values }) => values).filter((value) => value !== null);
  if (type === 'radar') {
    // A scale that all of its axes share, up to a round number.
    const most = Math.max(0, ...numbers);
    const step = 10 ** Math.floor(Math.log10(most || 1));
    const max = Math.ceil(most / step) * step;
    return {
      radar: { radius: '72%', splitNumber: 4, indicator: rows.map(({ label }) => ({ name: label, max, min: Math.min(0, ...numbers) })), axisName: { ...WORDS, color: 'var(--ink-2)' }, axisLine: RULE, splitLine: RULE, splitArea: { show: false } },
      series: [{ type: 'radar', symbolSize: 5, data: names.map((name, at) => ({ name, value: rows.map(({ values }) => values[at] ?? '-'), lineStyle: { width: 2, color: colour[at] }, itemStyle: { color: colour[at] }, areaStyle: { color: colour[at], opacity: 0.12 } })) }],
    };
  }
  const scale = { type: 'value', axisLabel: WORDS, splitLine: RULE, axisLine: { show: false }, axisTick: { show: false } };
  const grid = { left: 4, right: 12, top: 12, bottom: 4, containLabel: true };
  if (type === 'scatter') {
    const [x = '', y = ''] = names;
    const name = { nameTextStyle: WORDS, scale: true };
    return {
      grid: { ...grid, top: y ? 28 : 12, bottom: x ? 24 : 4 }, xAxis: { ...scale, ...name, name: x, nameLocation: 'middle', nameGap: 28 }, yAxis: { ...scale, ...name, name: y, nameTextStyle: { ...WORDS, align: 'left' } },
      series: [{ type: 'scatter', symbolSize: 10, itemStyle: { color: colour[0], opacity: 0.8 }, label: { show: true, position: 'top', formatter: '{b}', ...WORDS, color: 'var(--ink-2)' }, labelLayout: { hideOverlap: true }, data: rows.filter(({ values }) => values[0] !== null && values[1] !== null).map(({ label, values }) => ({ name: label, value: values.slice(0, 2) })) }],
    };
  }
  const lying = type === 'rows';
  const lined = type === 'line' || type === 'area';
  const steps = { type: 'category', data: rows.map(({ label }) => label), axisLabel: { ...WORDS, interval: rows.length > 16 ? 'auto' : 0, hideOverlap: true }, axisLine: RULE, axisTick: { show: false }, boundaryGap: !lined, ...(lying ? { inverse: true } : {}) };
  return {
    grid, xAxis: lying ? scale : steps, yAxis: lying ? steps : scale,
    series: names.map((name, at) => ({
      name, data: rows.map(({ values }) => values[at] ?? '-'), itemStyle: { color: colour[at], ...(lined ? {} : { borderRadius: type === 'stacked' ? 0 : lying ? [0, 4, 4, 0] : [4, 4, 0, 0] }) },
      ...(lined ? { type: 'line', symbolSize: 6, symbol: 'circle', lineStyle: { width: 2, color: colour[at] }, ...(type === 'area' ? { areaStyle: { color: colour[at], opacity: 0.14 } } : {}) }
        : { type: 'bar', barMaxWidth: 28, barGap: '15%', ...(type === 'stacked' ? { stack: 'all' } : {}) }),
    })),
  };
}

export const PLOT: Draw = (_first, _rest, text, width = SIZES.chart[0], tone, height = SIZES.chart[1]) => {
  const read = plotRead(text);
  const colour = colours(read.names.length, tone);
  const legend = legendOf(read);
  // What is in the card beside the drawing: its edge, and a line for the title and for the names.
  const [w, h] = [Math.max(80, width - 34), Math.max(80, height - 34 - (read.title ? 28 : 0) - (legend.length ? 28 : 0))];
  const chart = init(null, null, { renderer: 'svg', ssr: true, width: w, height: h });
  let drawn = '';
  try {
    if (read.rows.length) { chart.setOption({ animation: false, ...option(read, colour) }); drawn = chart.renderToSVGString(); }
  } finally {
    chart.dispose();
  }
  return `<div class="ink-chart ink-plotted">${read.title ? `<h3>${escaped(read.title)}</h3>` : ''}${legend.length ? `<ul>${legend.map((name, at) => `<li><i style="background:${colour[at]}"></i>${escaped(name)}</li>`).join('')}</ul>` : ''}<div style="min-height:120px">${drawn}</div></div>`;
};

export const PLOT_CSS: string[] = [
  '.inkboard .ink-plotted>ul{display:flex;flex-wrap:wrap;gap:0 var(--space-4);margin:0;padding:0;list-style:none;font:var(--font-note);color:var(--ink-2)}',
  '.inkboard .ink-plotted li{display:flex;align-items:center;gap:var(--space-1)}',
  '.inkboard .ink-plotted li>i{width:var(--space-2);height:var(--space-2);border-radius:var(--radius-xs)}',
  // The drawing takes what is left of the box, and asks for none of its own.
  '.inkboard .ink-plotted>div{position:relative;flex:1 1 0}',
  '.inkboard .ink-plotted>div>svg{display:block;width:100%;height:100%;overflow:visible}',
];
