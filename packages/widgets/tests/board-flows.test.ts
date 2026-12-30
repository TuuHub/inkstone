import { expect, test } from 'bun:test';

import { FLOWS, FLOWS_ABOUT, FLOWS_CSS } from '../src/board-kinds/flows.ts';
import { partHtml } from './drawn.ts';
import { GROUPS, SIZES } from '../src/board.ts';

const drawn = (kind: string, text: string) => partHtml({ kind, text });
const all = (html: string, what: RegExp) => [...html.matchAll(what)].map((found) => found[1]);
const lines = (count: number, line: (at: number) => string) => Array.from({ length: count }, (_, at) => line(at + 1)).join('\n');

test('each draws nothing said, one and twelve, and what is said stays words', () => {
  const nasty = '<img src=x onerror="a()">';
  for (const kind of GROUPS.flows) {
    for (const text of ['', '\n\n', '|', ':', '@', '@9', '[x]', 'one', '中文', lines(12, (at) => `${at}: ${at}`)]) expect(() => drawn(kind, text)).not.toThrow();
    for (const text of [nasty, `${nasty}: 1`, `${nasty} | ${nasty}`, `a\n${nasty}`, `@1 ${nasty}`]) expect(drawn(kind, text)).not.toContain('<img');
    // Every line is there, however many, and one that a browser takes for a line end does no harm.
    const html = drawn(kind, lines(12, (at) => `thing${at}`));
    for (let at = 1; at <= 12; at++) expect(html).toContain(`thing${at}<`);
    expect(() => drawn(kind, '[x] a\u2028b\r\nc\u2029: 1')).not.toThrow();
    expect(FLOWS_ABOUT).toContain(`${kind} (${SIZES[kind].join('x')})`);
  }
  for (const rule of FLOWS_CSS) expect(rule).toStartWith('.inkboard ');
});

test('steps are numbered, and a mark before one says it is done', () => {
  const html = drawn('steps', '[x] Draft\n\n[ ] Review\n[X]Send\nShip');
  const names = (made: string) => all(made, /class="[^"]*astryx-step-label[^"]*"[^>]*>([^<]*)</gu);
  expect(names(html)).toEqual(['Draft', 'Review', 'Send', 'Ship']);
  // The second is what is done now, the third is done before its turn, and the last waits with its number.
  expect(all(html, /<li [^>]*data-progress="([^"]*)"/gu)).toEqual(['completed', 'in-progress', 'not-started', 'not-started']);
  expect(all(html, /<li [^>]*data-status="([^"]*)"/gu)).toEqual(['success']);
  expect(all(html, /astryx-step-indicator[^>]*>(\d+)</gu)).toEqual(['4']);
  // Words in brackets are no mark, and with nothing done none is under way.
  expect(names(drawn('steps', '[1] a'))).toEqual(['[1] a']);
  expect(drawn('steps', 'a\nb')).not.toContain('in-progress');
});

test('a timeline says when beside what, and keeps no room for dates there are none of', () => {
  const html = drawn('timeline', '2024 | Start\n三月｜发布\nLater');
  expect(all(html, /<b>([^<]*)<\/b>/gu)).toEqual(['2024', '三月', '']);
  expect(all(html, /<p>([^<]*)<\/p>/gu)).toEqual(['Start', '发布', 'Later']);
  expect(drawn('timeline', 'a\nb')).not.toMatch(/<b>|ink-dated/u);
});

test('a timeline takes a title line, as a column and a chart do', () => {
  const html = drawn('timeline', '本周时间线\n周一 | 选题会\n周五 | 发布');
  expect(all(html, /<h3>([^<]*)<\/h3>/gu)).toEqual(['本周时间线']);
  expect(all(html, /<p>([^<]*)<\/p>/gu)).toEqual(['选题会', '发布']);
  // Where no line says when, the first is an event like the others.
  expect(drawn('timeline', 'a\nb')).not.toContain('<h3>');
});

test('a column says its name and how many cards it has', () => {
  const html = drawn('kanban', 'To do\none\n\ntwo\n');
  expect(all(html, /<h3[^>]*>([^<]*)</gu)).toEqual(['To do']);
  expect(all(html, /astryx-badge[^>]*><span[^>]*>(\d+)</gu)).toEqual(['2']);
  expect(all(html, /<li><div[^>]*><span[^>]*>([^<]*)</gu)).toEqual(['one', 'two']);
  expect(all(drawn('kanban', 'Done'), /astryx-badge[^>]*><span[^>]*>(\d+)</gu)).toEqual(['0']);
});

test('a thing is put in the quarter it says, and no words are lost', () => {
  const quarters = (text: string) => drawn('quadrant', text).split('<section>').slice(1).map((quarter) => [all(quarter, /<h3>([^<]*)<\/h3>/gu)[0] ?? '', ...all(quarter, /<li>([^<]*)<\/li>/gu)]);
  expect(quarters('A\nB\n@3 early\nC\nD\n@1 one\n@2二\n@4 four\n＠1 again\nmore\n@1st')).toEqual([['A', 'one', 'again', 'more', '@1st'], ['B', '二'], ['C', 'early'], ['D', 'four']]);
  // A quarter can go without a name, and what stands after the four names with no number goes in the last.
  expect(quarters('A\n\nC\nD\nloose')).toEqual([['A'], [''], ['C'], ['D', 'loose']]);
});

test('a funnel is as wide at each stage as its number', () => {
  // Every width that is written, also one that is no number or lies below nothing.
  const widths = (text: string) => all(drawn('funnel', text), /width:([^%;"]*)%/gu).map(Number);
  expect(widths('Seen: 2,000\nTried：1k\nPaid: $500\nNone: 0')).toEqual([100, 50, 25, 0]);
  expect(widths('看过: 2万\n付费: 5000')).toEqual([100, 25]);
  // A letter after the number is a unit only when it stands alone.
  expect(widths('Far: 10 km\nNear: 5 m²\nAt: 2 metres')).toEqual([100, 50, 20]);
  // Without numbers it still narrows, and a colon that no number follows is part of the name.
  expect(widths('A\nB\nC')).toEqual([100, 70, 40]);
  expect(drawn('funnel', 'Note: soon')).toContain('<p>Note: soon</p>');
  expect(drawn('funnel', 'Step 2: sign up: 40%')).toContain('<p>Step 2: sign up</p><i style="width:100.0%;opacity:1.00"></i><b>40%</b>');
  for (const [text, stages] of [[`a: ${'9'.repeat(400)}\nb: 1`, 1], ['a: -5\nb: -1', 2], ['a: 0', 1]] as const) {
    expect(widths(text)).toHaveLength(stages);
    for (const width of widths(text)) expect(width >= 0 && width <= 100).toBe(true);
  }
  expect(FLOWS.funnel('', [], '')).toContain('<li>');
});

test('a funnel takes a first line without a number for its title, where later ones have one', () => {
  const html = drawn('funnel', '本季每一步还剩多少\n线索: 3200 条\n签约: 96 家');
  expect(html).toContain('<div class="ink-chart"><h3>本季每一步还剩多少</h3><ol class="ink-funnel">');
  expect(all(html, /<p>([^<]*)<\/p>/gu)).toEqual(['线索', '签约']);
  const timed = drawn('funnel', '14:00 到 14:50 的转化\nSeen: 90\nPaid: 9');
  expect(timed).toContain('<h3>14:00 到 14:50 的转化</h3>');
  expect(all(timed, /width:([\d.]+)%/gu)).toEqual(['100.0', '10.0']);
  // With no number anywhere, every line is a stage, and a single one is too.
  for (const text of ['A\nB', 'Only', 'A: 1\nB']) expect(drawn('funnel', text)).not.toContain('<h3>');
});
