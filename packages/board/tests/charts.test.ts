import { expect, test } from 'bun:test';

import { partHtml } from './drawn.ts';
import { chartRead, CHARTS_ABOUT, PLOTS, progressRead, retyped, unreadRows } from '../src/kinds/charts.ts';
import { PLOT_CSS } from '../src/kinds/plot.ts';

const drawn = (kind: string, text = '') => partHtml({ kind, text });
const chart = (text: string) => drawn('chart', text);
const titled = (html: string) => html.match(/<h3[^>]*>([^<]*)<\/h3>/u)?.[1];
/** All that is said in the drawing: the numbers on the marks, and the labels. */
const said = (html: string) => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/gu)].map(([, words]) => words!);
const first = (text: string) => chartRead(text).rows.map(({ label, values, said: written }) => [label, values[0], written[0]]);
/** How tall each bar is, the tallest being 100. */
function tall(html: string): number[] {
  // Where each stretch of its outline ends, and of that how far down.
  const all = [...html.matchAll(/<path d="([^"]*)" fill="var\(--blue\)"/gu)].map(([, way]) => [...way!.matchAll(/(-?[\d.]+)(?=[A-Z]|$)/gu)].map(([one]) => Number(one))).map((ys) => Math.max(...ys) - Math.min(...ys));
  return all.map((one) => Math.round((one / Math.max(...all)) * 100));
}

test('a line of data is a label and a number, however the colon and the thousands are written', () => {
  const text = 'Sales\nA: 1,200\nB：600\nC: 50%\nD\nE:\n10:30: ¥300';
  expect(chartRead(text)).toMatchObject({ type: 'bars', title: 'Sales' });
  // A row no number can be read in says so, and is not taken for a 0.
  expect(first(text)).toEqual([['A', 1200, '1,200'], ['B', 600, '600'], ['C', 50, '50%'], ['D', null, '—'], ['E', null, '—'], ['10:30', 300, '¥300']]);
  // A first line that is data is no title.
  expect(chartRead('A: 1\nB: 2').title).toBe('');
});

test('one series says its numbers on it, as they were written, and what cannot be read is never drawn as 0', () => {
  const html = chart('a: 2.4万\nb：3亿元\nc: 12k\nd: 40 %\nf: -$3.5m\nQ4 目标 30000\ng: soon');
  for (const one of ['2.4万', '3亿元', '12k', '40 %', '-$3.5m', '30000', 'g: soon']) expect(said(html)).toContain(one);
  expect(said(html).filter((one) => one === '—')).toHaveLength(2);
  expect(unreadRows('chart', 'Sales\nQ4 目标 30000\na: 1\ng: soon')).toEqual(['Q4 目标 30000', 'g: soon']);
  // A cell left empty or with a dash in it is meant so.
  expect(unreadRows('chart', 'line\n | A | B\nx | 1 | -\ny | | 3\nz | 4 | many')).toEqual(['z | 4 | many']);
  expect(unreadRows('chart', 'funnel\nVisit\nPay')).toEqual([]);
  expect(unreadRows('progress', 'x: 3/5\ny: 60')).toEqual([]);
  expect(unreadRows('card', 'x\ny')).toEqual([]);
});

test('bars stand on zero, however far off it they all are', () => {
  expect(tall(chart('a: 100\nb: 50\nc: 75'))).toEqual([100, 50, 75]);
  expect(tall(chart('a: 1000\nb: 990'))).toEqual([100, 99]);
  expect(tall(chart('a: -10\nb: 30'))).toEqual([33, 100]);
});

test('a pie says every label and value, and what is nothing or less takes no share of it', () => {
  const html = chart('pie: Spend\nA: 3\nB: 1\nC: -2\nD: 0\nE: ?');
  const list = html.slice(html.indexOf('ink-legend'));
  expect([...list.matchAll(/<b[^>]*>([^<]*)<\/b>/gu)].map(([, value]) => value)).toEqual(['3', '1', '-2', '0', '—']);
  expect(list.match(/<i style=/gu)).toHaveLength(2);
  // Told apart by colour where there are many.
  const colours = [...chart(`pie\n${Array.from({ length: 10 }, (_, at) => `s${at}: ${at + 1}`).join('\n')}`).matchAll(/background:([^"]+)"/gu)].map(([, colour]) => colour);
  expect(new Set(colours).size).toBe(10);
});

test('a funnel says each stage and its number, and still narrows where there is none', () => {
  expect(said(chart('funnel: 本季\n线索: 3200 条\n签约: 96 家'))).toEqual(expect.arrayContaining(['线索', '3200 条', '签约', '96 家']));
  // With no number anywhere every line is a stage. Where later ones have one, the first is the title.
  expect(chartRead('funnel\nA\nB')).toMatchObject({ title: '', rows: [{ label: 'A' }, { label: 'B' }] });
  expect(chartRead('funnel\n14:00 到 14:50 的转化\nSeen: 90\nPaid: 9')).toMatchObject({ title: '14:00 到 14:50 的转化', rows: [{ label: 'Seen' }, { label: 'Paid' }] });
  expect(said(chart('funnel\nA\nB'))).toEqual(expect.arrayContaining(['A', 'B']));
});

test('long runs of labels say what all begin with once', () => {
  const labels = said(chart(Array.from({ length: 12 }, (_, at) => `2026年${at + 1}月: ${at + 100}`).join('\n')));
  expect(labels).toEqual(expect.arrayContaining(['2月', '3月']));
  expect(labels.filter((one) => one.includes('2026'))).toHaveLength(1);
});

test('progress is a share of 100, or so many of so many', () => {
  const text = 'Launch\nDesign: 60\nBuild：3/5\nQA: 140%\nDocs\nOps: 1/0\nOld: -5';
  const html = drawn('progress', text);
  expect(titled(html)).toBe('Launch');
  expect(progressRead(text).data.map((one) => one.said)).toEqual(['60%', '3/5', '140%', '—', '1/0', '-5%']);
  expect([...html.matchAll(/<i style="width:([\d.]+)%/gu)].map(([, width]) => Number(width))).toEqual([60, 60, 100, 0, 100, 0]);
  // One line is a bar, and a fraction on the first line is no title.
  expect(titled(drawn('progress', 'Tasks: 3/5'))).toBeUndefined();
});

test('what is empty or no number draws something, and nothing of the words is taken for a tag', () => {
  for (const type of ['progress', ...PLOTS]) {
    const kind = type === 'progress' ? type : 'chart';
    const begin = type === 'progress' ? '' : `${type}\n`;
    for (const text of ['', '\n\n', 'Only a title', ':', ': 5', '-: -', `a: ${'9'.repeat(400)}`, '图表\n甲: 甲', 'a | b', ' | A\n | ', 'x | y\n1 | 2 | 3']) {
      const html = drawn(kind, begin + text);
      expect(html).toContain(kind === 'progress' ? 'tile ink-progress' : `ink-chart ink-plot-${type}`);
      expect([type, text, html.match(/NaN|Infinity|undefined/u)]).toEqual([type, text, null]);
    }
    for (const text of ['<img src=x onerror=a>\n"><script>: 3\n<b>: <i>', '<img src=x> | <script>\n<b> | 3']) expect([type, drawn(kind, begin + text).match(/<img|<script|<b><|<i>(?!<\/i>)/iu)]).toEqual([type, null]);
  }
});

test('every rule is the board\'s own, and agents are told of each type', () => {
  for (const rule of PLOT_CSS) expect(rule).toMatch(/^(?:\.inkboard |@container \(width < [\d.]+px\)\{\.inkboard )/u);
  for (const said of ['chart (440x300)', 'progress (280x72)', ...PLOTS]) expect(CHARTS_ABOUT).toContain(said);
});

test('a title that holds a time or a colon is a title, and no point of the chart', () => {
  for (const title of ['14:00 到 14:50 的支付错误率', '支付错误率（%），14:00–14:50', '支付错误率：14:00 到 14：50 的', '14:00:00 到 14:50:00 的错误率', '2024 年：3 个最大的问题', 'Errors between 9:00 and 10:00']) {
    for (const text of [`${title}\n14:00: 0.3%\n14:10：18%\n14:20:42%`, `line\n${title}\n14:00: 0.3%\n14:10：18%\n14:20:42%`]) {
      expect([title, chartRead(text).title, first(text).map(([, value]) => value)]).toEqual([title, title, [0.3, 18, 42]]);
      expect(unreadRows('chart', text)).toEqual([]);
    }
  }
  // A time is a label like any other, and one with no number after it says so, not the minutes.
  expect(first('Seen\n14:00: 3\n14:10\n14:20：42\nQ1:30').map(([, value]) => value)).toEqual([3, null, 42, 30]);
  expect(titled(drawn('progress', '到 14:30 为止\nA: 3/5'))).toBe('到 14:30 为止');
});

test('a chart of several series reads its type, its title, and the names of the series, also with an empty corner or years', () => {
  expect(chartRead('radar: Marks\nSubject | Ming | Hong\nMaths | 95 | 72\nArt | 40 | -')).toEqual({ type: 'radar', title: 'Marks', names: ['Ming', 'Hong'], rows: [{ label: 'Maths', values: [95, 72], said: ['95', '72'] }, { label: 'Art', values: [40, null], said: ['40', '-'] }] });
  expect(chartRead('stacked\n | Q1 | Q2\nEast | 1.2万 | 3').names).toEqual(['Q1', 'Q2']);
  expect(chartRead('line: Sales\nPlace | 2025 | 2026\nEast | 3 | 4').names).toEqual(['2025', '2026']);
  expect(chartRead('rows\nEast | 3\nWest | 4')).toMatchObject({ names: [''], rows: [{ label: 'East' }, { label: 'West' }] });
});

test('a first row without numbers is a row of a chart, and not the names of its series', () => {
  for (const none of ['- | -', '— | ?', 'N/A | n/a', '无 | –']) expect(chartRead(`line\nJan | ${none}\nFeb | 20 | 30`)).toMatchObject({ names: ['', ''], rows: [{ label: 'Jan', values: [null, null] }, { label: 'Feb' }] });
});

test('a chart is made into another type with its title and all of its numbers', () => {
  const same = (text: string, type: (typeof PLOTS)[number]) => expect(chartRead(retyped(text, type))).toEqual({ ...chartRead(text), type });
  for (const text of ['bars: Sales\nA: 1\nB: 2', 'bars\nA: 1', 'Sales\nA: 1', 'A: 1\nB: 2', 'line: T\n | A | B\nx | 1 | 2', 'pie\nSpend\nA: 3']) for (const type of PLOTS) same(text, type);
  expect(retyped('Sales\nA: 1', 'pie')).toBe('pie: Sales\nA: 1');
});

test('a chart is drawn in colours of the interface, whatever was made of its words', () => {
  for (const type of PLOTS) {
    const html = partHtml({ kind: 'chart', text: `${type}: <b>\n | A | B\nx | 1 | 2\ny | 3 | 4`, tone: 'green' });
    expect(html).toContain('<h3>&lt;b&gt;</h3>');
    expect(html).toContain('var(--green)');
    // ECharts has colours of its own for what it is told nothing of.
    expect([type, html.replace(/<clipPath.*?<\/clipPath>/gsu, '').match(/(?:fill|stroke)="(?:#|rgb)[^"]*"/u)]).toEqual([type, null]);
  }
});

test('values as large as can be said are drawn in their shares, and a scale beside them says them', () => {
  const [large, plain] = [`1${'0'.repeat(308)}`, '100'];
  const drawing = (html: string) => [...html.matchAll(/ d="([^"]*)"/gu)].map(([, way]) => way);
  for (const type of PLOTS) {
    if (type === 'scatter') continue;
    const of = (value: string) => `${type}: x\nA: -${value}\nB: ${value}\nC: ${value}`;
    // Lying, a bar leaves room for what is written after it.
    if (type !== 'rows') expect([type, drawing(chart(of(large)))]).toEqual([type, drawing(chart(of(plain)))]);
    expect(chart(of(large))).not.toMatch(/NaN|Infinity/u);
  }
  const two = chart(`bars\n | A | B\nx | ${large} | 5\ny | -${large} | 5`);
  expect(said(two)).toContain('1e+308');
  expect(said(two)).not.toContain('100');
});
