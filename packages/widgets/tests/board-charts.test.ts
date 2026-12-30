import { expect, test } from 'bun:test';

import { partHtml } from './drawn.ts';
import { CHARTS_ABOUT, CHARTS_CSS, PLOTS, unreadRows } from '../src/board-kinds/charts.ts';
import { plotRead } from '../src/board-kinds/plot-read.ts';

const drawn = (kind: string, text = '') => partHtml({ kind, text });
/** The values as they are said on the marks, and how far up each mark is and how tall. */
const values = (html: string) => [...html.matchAll(/<b[^>]*>([^<]*)<\/b>/gu)].map(([, said]) => said);
const bars = (html: string) => [...html.matchAll(/<i style="--at:([\d.]+);--size:([\d.]+)">/gu)].map(([, at, size]) => [Number(at), Number(size)]);
const titled = (html: string) => html.match(/<h3[^>]*>([^<]*)<\/h3>/u)?.[1];

test('a line of data is a label and a number, however the colon and the thousands are written', () => {
  const html = drawn('bars', 'Sales\nA: 1,200\nB：600\nC: 50%\nD\nE:\n10:30: ¥300');
  expect(titled(html)).toBe('Sales');
  // A row no number can be read in says so, and is not taken for a 0.
  expect(values(html)).toEqual(['1,200', '600', '50%', '—', '—', '¥300']);
  expect(bars(html).map(([, size]) => size)).toEqual([1, 0.5, 0.0417, 0, 0, 0.25]);
  expect(html).toContain('>10:30</span>');
  // A first line that is data is no title.
  expect(titled(drawn('bars', 'A: 1\nB: 2'))).toBeUndefined();
});

test('bars stand on zero, and what is below nothing hangs from it', () => {
  expect(bars(drawn('bars', 'a: -10\nb: 30'))).toEqual([[0, 0.25], [0.25, 0.75]]);
  expect(bars(drawn('bars', 'a: −10\nb: -30'))).toEqual([[0.6667, 0.3333], [0, 1]]);
  expect(bars(drawn('bars', 'a: 0\nb: 0'))).toEqual([[0, 0], [0, 0]]);
});

test('a line goes from the smallest to the largest, and needs two to be one', () => {
  expect(drawn('trend', 'a: 100\nb: 110\nc: 105')).toContain('points="16.6667,100 50,0 83.3333,50"');
  expect(drawn('trend', 'a: 7\nb: 7')).toContain('points="25,50 75,50"');
  expect(drawn('trend', 'a: 7')).not.toContain('<polyline');
});

test('of many values the largest is kept where there is no room, and labels are thinned over the columns left', () => {
  const html = drawn('bars', Array.from({ length: 24 }, (_, at) => `m${at}: ${at === 5 ? 90 : at}`).join('\n'));
  expect(html.match(/ink-col[^"]* ink-key/gu)).toHaveLength(1);
  expect(html).toContain('--of:24');
  expect(html.match(/class="ink-tick[^"]*ink-x2/gu)).toHaveLength(12);
  // The last has no second column to lie over.
  expect(html).toContain('class="ink-tick ink-x2 ink-x4 ink-x8 ink-x16" style="grid-column:24;--left:1"');
});

test('a donut says every label and value, and what is nothing or less takes no share of it', () => {
  const html = drawn('pie', 'Spend\nA: 3\nB: 1\nC: -2\nD: 0');
  expect([...html.matchAll(/stroke-dasharray="([\d.]+) /gu)].map(([, size]) => Number(size))).toEqual([74.2, 24.2]);
  expect(values(html)).toEqual(['3', '1', '-2', '0']);
  expect(drawn('pie', 'A: 0\nB: 0')).toContain('class="ink-none"');
  expect(drawn('pie', 'A: 5')).toContain('stroke-dasharray="100 0"');
});

test('progress is a share of 100, or so many of so many', () => {
  const html = drawn('progress', 'Launch\nDesign: 60\nBuild：3/5\nQA: 140%\nDocs\nOps: 1/0\nOld: -5');
  expect(titled(html)).toBe('Launch');
  expect([...html.matchAll(/aria-valuetext="([^"]*)"/gu)].map(([, said]) => said)).toEqual(['60%', '3/5', '140%', '—', '1/0', '-5%']);
  expect([...html.matchAll(/bar-fill:([\d.]+)%/gu)].map(([, width]) => Number(width))).toEqual([60, 60, 100, 0, 100, 0]);
  // One line is a bar, and a fraction on the first line is no title.
  expect(titled(drawn('progress', 'Tasks: 3/5'))).toBeUndefined();
});

test('what is empty or no number draws something, and nothing of the words is taken for a tag', () => {
  for (const kind of ['bars', 'trend', 'pie', 'progress']) {
    for (const text of ['', '\n\n', 'Only a title', ':', ': 5', '-: -', `a: ${'9'.repeat(400)}`, '图表\n甲: 甲']) {
      const html = drawn(kind, text);
      expect(html).toContain(kind === 'progress' ? 'ink-card ink-progress' : `ink-chart ink-${kind}`);
      expect(html).not.toMatch(/NaN|Infinity|undefined/u);
    }
    const html = drawn(kind, '<img src=x onerror=a>\n"><script>: 3\n<b>: <i>');
    expect(html).not.toMatch(kind === 'progress' ? /<img|<script|<b>|<i>/iu : /<img|<script|<b><|""/iu);
  }
});

test('numbers are read as people write them, and what cannot be read is never drawn as 0', () => {
  const html = drawn('bars', 'a: 2.4万\nb：3亿元\nc: 12k\nd: 40 %\ne: 1，200 人\nf: -$3.5m\nQ4 目标 30000\ng: soon');
  expect(values(html)).toEqual(['2.4万', '3亿元', '12k', '40 %', '1，200 人', '-$3.5m', '—', '—']);
  expect(bars(html).map(([, size]) => Math.round(size! * 1000))).toEqual([0, 989, 0, 0, 0, 12, 0, 0]);
  expect(html).toContain('>Q4 目标 30000</span>');
  expect(unreadRows('bars', 'Sales\nQ4 目标 30000\na: 1\ng: soon')).toEqual(['Q4 目标 30000', 'g: soon']);
  expect(unreadRows('progress', 'x: 3/5\ny: 60')).toEqual([]);
  // A line goes past one that says nothing.
  expect(drawn('trend', 'a: 1\nb: ?\nc: 3')).toContain('points="16.6667,100 83.3333,0"');
});

test('many slices are told apart by colour, and long runs of labels by what differs', () => {
  const pie = drawn('pie', Array.from({ length: 10 }, (_, at) => `s${at}: ${at + 1}`).join('\n'));
  const colours = [...pie.matchAll(/background:([^"]+)"/gu)].map(([, colour]) => colour);
  expect(new Set(colours).size).toBe(10);
  expect(colours.slice(0, 3)).toEqual(['color-mix(in oklab,var(--blue) 100%,var(--raise))', 'color-mix(in oklab,var(--orange) 100%,var(--raise))', 'color-mix(in oklab,var(--green) 100%,var(--raise))']);
  const trend = drawn('trend', Array.from({ length: 12 }, (_, at) => `2026年${at + 1}月: ${at}`).join('\n'));
  expect([...trend.matchAll(/<span data-whole>([^<]*)<\/span>/gu)].map(([, label]) => label).slice(0, 3)).toEqual(['2026年1月', '2月', '3月']);
});

test('every rule is the board\'s own, and agents are told of each kind', () => {
  for (const rule of CHARTS_CSS) expect(rule).toMatch(/^(?:\.inkboard |@container \(width < [\d.]+px\)\{\.inkboard )/u);
  for (const kind of ['bars (320x200)', 'trend (320x200)', 'pie (320x200)', 'progress (280x72)']) expect(CHARTS_ABOUT).toContain(kind);
});

test('a title that holds a time or a colon is a title, and no point of the chart', () => {
  for (const title of ['14:00 到 14:50 的支付错误率', '支付错误率（%），14:00–14:50', '支付错误率：14:00 到 14：50 的', '14:00:00 到 14:50:00 的错误率', '2024 年：3 个最大的问题', 'Errors between 9:00 and 10:00']) {
    const html = drawn('trend', `${title}\n14:00: 0.3%\n14:10：18%\n14:20:42%`);
    expect([title, titled(html), values(html)]).toEqual([title, title, ['0.3%', '18%', '42%']]);
    expect(unreadRows('trend', `${title}\n14:00: 0.3%`)).toEqual([]);
  }
  // A time is a label like any other, and one with no number after it says so, not the minutes.
  expect(values(drawn('bars', 'Seen\n14:00: 3\n14:10\n14:20：42\nQ1:30'))).toEqual(['3', '—', '42', '30']);
  expect(titled(drawn('progress', '到 14:30 为止\nA: 3/5'))).toBe('到 14:30 为止');
});

test('a chart of several series reads its type, its title, and the names of the series, also with an empty corner or years', () => {
  expect(plotRead('radar: Marks\nSubject | Ming | Hong\nMaths | 95 | 72\nArt | 40 | -')).toEqual({ type: 'radar', title: 'Marks', names: ['Ming', 'Hong'], rows: [{ label: 'Maths', values: [95, 72] }, { label: 'Art', values: [40, null] }] });
  expect(plotRead('stacked\n | Q1 | Q2\nEast | 1.2万 | 3').names).toEqual(['Q1', 'Q2']);
  expect(plotRead('line: Sales\nPlace | 2025 | 2026\nEast | 3 | 4').names).toEqual(['2025', '2026']);
  expect(plotRead('rows\nEast | 3\nWest | 4')).toMatchObject({ names: [''], rows: [{ label: 'East' }, { label: 'West' }] });
});

test('a chart is drawn in colours of the interface, whatever was made of its words', () => {
  for (const type of PLOTS) {
    const html = partHtml({ kind: 'chart', text: `${type}: <b>\n | A | B\nx | 1 | 2\ny | 3 | 4`, tone: 'green' });
    expect(html).toContain('<h3>&lt;b&gt;</h3>');
    expect(html).toContain('var(--green)');
    expect([type, html.match(/NaN|undefined/u)]).toEqual([type, null]);
  }
  for (const text of ['', 'radar', 'bars: x', 'scatter\na | b', 'line\nx | y']) expect(partHtml({ kind: 'chart', text })).toContain('ink-plotted');
});

test('a value that cannot be read is said within the plot, wherever the others lie', () => {
  for (const text of ['a: 100\nb: ?\nc: 110', 'a: -100\nb: ?\nc: -90', 'a: 5\nb: ?', 'a: 1\nb: ?\nc: -1']) {
    for (const kind of ['bars', 'trend']) {
      const said = [...drawn(kind, text).matchAll(/<b style="--at:([^"]*)">([^<]*)<\/b>/gu)];
      // One for each row, the unreadable ones too.
      expect([text, kind, said.length, said.some(([, , words]) => words === '—')]).toEqual([text, kind, text.split('\n').length, text.includes('?')]);
      for (const [, at] of said) expect([text, kind, Number(at) >= 0 && Number(at) <= 1]).toEqual([text, kind, true]);
    }
  }
});

test('a first row without numbers is a row of a chart, and not the names of its series', () => {
  for (const none of ['- | -', '— | ?', 'N/A | n/a', '无 | –']) expect(plotRead(`line\nJan | ${none}\nFeb | 20 | 30`)).toMatchObject({ names: ['', ''], rows: [{ label: 'Jan', values: [null, null] }, { label: 'Feb' }] });
});

test('values as large as can be said are drawn in their shares', () => {
  const large = `1${'0'.repeat(308)}`;
  for (const kind of ['bars', 'trend']) expect(drawn(kind, `A: -${large}\nB: ${large}`)).not.toContain('NaN');
  expect(drawn('pie', `A: ${large}\nB: ${large}`)).toBe(drawn('pie', 'A: 10\nB: 10').replaceAll('>10<', `>${large}<`));
});
