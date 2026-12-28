// What somebody else wrote is read quickly, however it was put together.
//
// Pieces are said over and over here, each with each other, so that an
// expression that is slow for some text is seen without anybody thinking of it.

import { expect, test } from 'bun:test';

import { NEW_BLOCK } from '#core/shared/blocks/define.ts';
import { readQuote } from '#core/shared/blocks/read.ts';
import { toTypst } from '../packages/typst/src/write.ts';
import { kindOf, runs } from '../packages/widgets/src/code.ts';
import { widgetMaker } from '../packages/widgets/src/make.ts';

const TIMES = 60;
/** Far more than any of them needs. */
const MOST_MS = 400;

function* made(begins: string[], pieces: string[], ends: string[]): Generator<string> {
  for (const begin of begins) for (const one of pieces) for (const other of pieces) for (const end of ends) yield begin + (one + other).repeat(TIMES) + end;
}
const slow = async (texts: Iterable<string>, reads: (text: string) => unknown): Promise<string[]> => {
  for (const text of texts) {
    const began = performance.now();
    await reads(text);
    if (performance.now() - began > MOST_MS) return [text.slice(0, 40)];
  }
  return [];
};

test('the first line of a quote', async () => {
  const reads = (text: string) => readQuote({ type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, NEW_BLOCK);
  expect(await slow(made(['', '[!a'], [' ', 'a', '=', '"', "'", ']', ' a=b', ' a="b"', " a='b'", ' a="b c"'], ['', ']', '"', '!']), reads)).toEqual([]);
});

test('whether something is code that runs', async () => {
  const pieces = [' ', '\n', '<!--', '-->', '<!---->', '<p>', '<html', 'import ', 'from ', 'const A', '=', '(', ')', '=>', '```'];
  expect(await slow(made(['', '<!doctype html>'], pieces, ['', '!', '<html>']), (text) => [kindOf(text), runs(text)])).toEqual([]);
});

test('a page that somebody made', async () => {
  const makes = widgetMaker({ read: async () => new Uint8Array(), fetch: (() => { throw new Error('nothing is fetched here'); }) as unknown as typeof fetch });
  const pieces = [' ', '<!--', '-->', '<!---->', '<p>', '<!doctype', '>'];
  expect(await slow(made(['<html>', '<!---->'], pieces, ['<html>', '<!doctype html><html>']), (text) => makes(text).catch(() => null))).toEqual([]);
});

test('words that go to a PDF', async () => {
  const page = { title: 'Rain', about: '', date: '', authors: [], description: '', lang: 'en', cover: null, setup: null };
  const pieces = ['#a', 'a', '(', ')', '[', ']', '.', '\\', '\n', ' '];
  expect(await slow(made(['', 'a('], pieces, ['', ')', '!']), (text) => toTypst({ ...page, html: `<p><a href="https://a.test">${text}</a>!<span>(b)</span></p>` }))).toEqual([]);
});
