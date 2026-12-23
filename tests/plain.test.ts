// Text without marks that is plainly something.

import { expect, test } from 'bun:test';
import type { JSONContent } from '@tiptap/core';

import { plainAs } from '../src/client/outside/plain.ts';

const words = (json: JSONContent): string => json.text ?? (json.content ?? []).map(words).join('');
const short = (text: string, lists?: boolean) => plainAs(text, lists)?.map((block) => `${block.type}: ${(block.type === 'table' ? block.content!.map((row) => row.content!.map((cell) => `${words(cell)}${cell.type === 'tableHeader' ? '!' : ''}`).join(',')) : block.content!.map(words)).join(' / ')}`) ?? null;

test('rows with tabs between them are a table', () => {
  expect(short('Day\tRain\nMon\t3\nTue\t\n')).toEqual(['table: Day!,Rain! / Mon,3 / Tue,']);
  expect(short('Day\tRain\r\nMon\t3\r\n')).toEqual(['table: Day!,Rain! / Mon,3']);
  expect(short('Day\tRain\nMon')).toBeNull();
  expect(short('Day\tRain')).toBeNull();
  // Lines that are only moved in.
  expect(short('\tone\n\ttwo')).toBeNull();
});

test('bullets and numbers of other programs are lists', () => {
  expect(short('To buy\n• rice\n• eggs\nThen home')).toEqual(['paragraph: To buy', 'bulletList: rice / eggs', 'paragraph: Then home']);
  expect(short('1、买菜\n2、做饭')).toEqual(['orderedList: 买菜 / 做饭']);
  expect(short('（1）买菜\n（2）做饭')).toEqual(['orderedList: 买菜 / 做饭']);
  expect(short('1、买菜\n2、做饭', false)).toBeNull();
  // One alone, or numbers that do not count up from one.
  expect(short('• rice\nand more')).toBeNull();
  expect(short('3、买菜\n4、做饭')).toBeNull();
  expect(short('2026）a\n2027）b')).toBeNull();
});

test('JSON and the tree of a folder keep their shape as code', () => {
  expect(plainAs('{\n  "a": 1\n}\n')).toEqual([{ type: 'codeBlock', attrs: { language: 'json' }, content: [{ type: 'text', text: '{\n  "a": 1\n}' }] }]);
  expect(short('{\n  a: 1\n}')).toBeNull();
  expect(short('src/\n├── a.ts\n│   └── c.ts\n└── b.ts\n\n1 directory, 3 files')).toEqual(['codeBlock: src/\n├── a.ts\n│   └── c.ts\n└── b.ts\n\n1 directory, 3 files']);
  expect(short('It is like this:\n├── a.ts\n└── b.ts\nas you see')).toBeNull();
});

test('words stay words', () => {
  for (const text of ['one\ntwo\n\nthree', '', 'one', '[1]', '早上好\n今天下雨']) expect(plainAs(text)).toBeNull();
});
