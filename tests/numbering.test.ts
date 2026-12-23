// Headings that count themselves, and the numbers people wrote before them.

import { expect, test } from 'bun:test';
import type { JSONContent } from '@tiptap/core';

import { askedIn, inHan, isNumbering, numbersOf } from '#core/shared/text/numbering.ts';
import { uncounted } from '#core/shared/text/paper.ts';

const count = (levels: number[], numbering: string, lang = 'en') => numbersOf(levels, numbering, lang).map(({ number }) => number);
const said = (levels: number[], numbering: string, lang = 'en') => numbersOf(levels, numbering, lang).map((one) => one.said);

test('headings count by the order they stand in', () => {
  expect(count([2, 3, 3, 2, 3], 'sections')).toEqual(['1', '1.1', '1.2', '2', '2.1']);
  expect(count([2, 3, 4, 2, 3], 'questions')).toEqual(['Question 1', '(a)', '', 'Question 2', '(a)']);
  expect(count([2, 3, 3, 2], 'questions', 'zh-CN')).toEqual(['第一题', '（1）', '（2）', '第二题']);
  expect(count([2, 2], 'Exercise {n}:')).toEqual(['Exercise 1:', 'Exercise 2:']);
  expect(count([2, 2], '第{一}章', 'zh')).toEqual(['第一章', '第二章']);
  expect(count([2, 3], '')).toEqual(['', '']);
  // The highest there is counts, whichever that is.
  expect(count([3, 4, 3], 'sections')).toEqual(['1', '1.1', '2']);
  expect(count([3, 2, 3], 'sections')).toEqual(['0.1', '1', '1.1']);
  expect(count([], 'sections')).toEqual([]);
  expect(said([2, 3], 'questions')).toEqual(['Question 1', 'Question 1(a)']);
  expect(said([2, 3], 'sections', 'zh')).toEqual(['第 1 节', '第 1.1 节']);
  expect([1, 10, 11, 20, 35, 99, 100].map(inHan)).toEqual(['一', '十', '十一', '二十', '三十五', '九十九', '100']);
});

test('only what holds a place for the number is a way to count', () => {
  for (const good of ['', 'sections', 'questions', 'Part {n}', '第{一}章']) expect(isNumbering(good)).toBe(true);
  for (const bad of ['Part', 'numbers', 'a\n{n}', `${'x'.repeat(60)}{n}`, 3, null]) expect(isNumbering(bad)).toBe(false);
});

test('a number that was written by hand goes once headings have their own', () => {
  const left = (numbering: string, lang: string, ...heads: string[]) =>
    uncounted(heads.map((text): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] })), numbering, lang).map(({ content }) => (content ?? []).map(({ text }) => text).join(''));
  expect(left('questions', 'zh', '第一题 求极限', '第3题：证明', '第二题')).toEqual(['求极限', '证明', '']);
  expect(left('questions', 'en', 'Question 1. Limits', 'Problem 2 - Series', 'Q3')).toEqual(['Limits', 'Series', '']);
  expect(left('sections', 'en', '1 Aim', '2. Method', '3）Results')).toEqual(['Aim', 'Method', 'Results']);
  // These say something.
  for (const words of ['第一题目标', 'Questions', '3 reasons', '2026 in rain', '1.12 Method', 'Question 1b']) expect(left('sections', 'en', 'Aim', words)[1]).toBe(words);
  expect(left('questions', 'zh', '第一题目的')).toEqual(['第一题目的']);
  expect(left('sections', 'en', '1 reason to stay', 'Another')).toEqual(['1 reason to stay', 'Another']);
  expect(left('', 'en', '1 Aim', '2 Method')).toEqual(['1 Aim', '2 Method']);
  // Bold in the middle of it does not hide it.
  const mixed: JSONContent = { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '第一', marks: [{ type: 'bold' }] }, { type: 'text', text: '题 求和' }] };
  expect(uncounted([mixed], 'questions', 'zh')[0]!.content).toEqual([{ type: 'text', text: '求和' }]);
});

test('a question with nothing but its number is known', () => {
  expect(['第二题', '第 12 题', 'Question 2', 'Q3', '第二题 求', 'Question'].map(askedIn)).toEqual([2, 12, 2, 3, null, null]);
});
