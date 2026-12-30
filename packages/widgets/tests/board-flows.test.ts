import { expect, test } from 'bun:test';

import { FLOWS_ABOUT, FLOWS_CSS } from '../src/board-kinds/flows.ts';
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
