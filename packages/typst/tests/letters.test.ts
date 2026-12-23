// The letters a text is given.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bringMaths, drawMaths } from '../../text/src/maths.ts';
import { byTemml } from '../../text/src/temml.ts';
import { gather } from '../src/gather.ts';
import { dressed, sfnt, together, wanted, type Letters } from '../src/letters.ts';
import { toTypst } from '../src/write.ts';
import { bytesOf, modules, start } from './engine.ts';

bringMaths(byTemml);
const folder = mkdtempSync(join(tmpdir(), 'typst-'));
beforeAll(start, 30_000);
afterAll(() => rmSync(folder, { recursive: true }));
const page = (html: string) => ({ title: 'Rain', html });

test('slices of a face become one, with the letters of all', async () => {
  const file = (n: number) => bytesOf(`@fontsource/noto-serif-sc/files/noto-serif-sc-${n}-400-normal.woff`);
  const both = await together([file(118), file(119)]);
  const { get_font_info: about } = await import('@myriaddreamin/typst-ts-web-compiler');
  const covers = (font: Uint8Array) => { const [{ coverage }] = (about(font) as { info: [{ coverage: number[] }] }).info; const all: number[] = []; let next = 0; coverage.forEach((run, index) => { if (index % 2) for (let n = 0; n < run; n += 1) all.push(next + n); next += run; }); return all; };
  const [a, b, all] = [covers(await sfnt(file(118))), covers(await sfnt(file(119))), covers(both)];
  expect(a.length).toBeGreaterThan(50);
  expect(all).toEqual([...new Set([...a, ...b])].sort((one, other) => one - other));
});

test('only the letters a text has are asked for', () => {
  const slices = (name: string): [string, number][] => [[`${name}-latin`, 0], [`${name}-han`, 1]];
  const face = (name: string) => ({ '400': slices(name), '700': slices(`${name}-bold`), '400i': [], '700i': [] });
  const letters: Letters = { at: '', cuts: [[0x20, 0x7E], [0x4E00, 0x9FFF]], engine: '', painter: '', faces: { Inter: { '400': [['inter', 0]] }, 'Noto Sans SC': face('sans'), 'LXGW WenKai': face('kai'), 'Geist Mono': { '400': [['mono', 0]] }, 'STIX Two Math': { '400': [['maths', 0]] } } };
  const files = (html: string) => wanted(letters, toTypst(page(html)).main).fonts.flatMap((font) => font.files);
  expect(files('<p>Rain</p>')).toEqual(['inter']);
  expect(files('<p>雨</p>')).toEqual(['inter', 'sans-han']);
  // In every language, whose fonts are named in different ways.
  for (const lang of ['en', 'zh']) expect(wanted(letters, toTypst({ ...page('<p>Rain</p>'), lang }, { font: 'mono' }).main).fonts[0]?.files).toEqual(['mono']);
  expect(files('<p><strong>雨</strong></p>')).toEqual(['inter', 'sans-han', 'sans-bold-han']);
  expect(files('<p><code>a</code></p>')).toEqual(['inter', 'mono']);
  expect(files(`<p>${drawMaths('x', false)}</p>`)).toEqual(['inter', 'maths']);
  // The letters of a formula are its own, and ask for none of the text's.
  expect(files(`<p>a ${drawMaths('\\alpha', false)}</p>`)).toEqual(['inter', 'maths']);
  expect(wanted(letters, toTypst(page('<p>비</p>')).main).lacks).toBe('비');
});

test('words Typst writes by itself have their letters too', () => {
  const letters: Pick<Letters, 'cuts' | 'faces'> = { cuts: [[0x4E00, 0x4E00], [0x4E8C, 0x4E8C], [0x76EE, 0x76EE], [0x56FE, 0x56FE]], faces: { 'Noto Sans SC': { '400': [['one', 0], ['two', 1], ['contents', 2], ['figure', 3]], '700': [['bold-one', 0], ['bold-two', 1], ['bold-contents', 2], ['bold-figure', 3]] } } };
  const files = (html: string, more: object) => wanted(letters, toTypst({ ...page(html), lang: 'zh', ...more }).main).fonts.flatMap((font) => font.files);
  expect(files('<p>a</p>', {})).toEqual([]);
  expect(files('<p>a</p>', { setup: { contents: true } })).toEqual(['bold-contents']);
  expect(files('<h2>a</h2>', { numbering: 'questions' })).toEqual(['one', 'two', 'bold-one', 'bold-two']);
  expect(files('<figure id="fig:a"><img src="a.png"><figcaption>a</figcaption></figure>', {})).toEqual(['figure']);
});

test('a face that is not there is stood in for by one that is', () => {
  const { main } = toTypst({ ...page('<p>"Noto Serif SC"</p>'), setup: { look: 'book' } });
  const now = dressed({ faces: { Inter: {}, 'LXGW WenKai': {} } }, main);
  expect(now).toContain('#set text(font: ("Inter", "LXGW WenKai", "Noto Serif CJK SC")');
  expect(now).not.toMatch(/^#.*"(?:Source Serif 4|Noto Serif SC)"/mu);
  // Words of the text are left alone.
  expect(now).toContain('\\"Noto Serif SC\\"');
  expect(dressed({ faces: { 'Source Serif 4': {}, 'Noto Serif SC': {}, 'LXGW WenKai': {}, 'Geist Mono': {}, 'Noto Sans SC': {} } }, main)).toBe(main);
});

test('a folder is filled with what is installed', async () => {
  const list = join(folder, 'lists/letters.json');
  const { has, lacks } = await gather({ from: join(modules, '..'), files: join(folder, 'files'), list });
  expect([has.length, lacks]).toEqual([7, []]);
  const letters = JSON.parse(readFileSync(list, 'utf8')) as Letters;
  expect(letters.at).toBe('../files/');
  const all = [letters.engine, letters.painter, ...Object.values(letters.faces).flatMap((face) => Object.values(face).flatMap((slices) => slices.map(([file]) => file)))];
  expect(all.length).toBeGreaterThan(500);
  expect(all.filter((file) => !existsSync(join(folder, 'lists', letters.at, file)))).toEqual([]);
  expect(wanted(letters, toTypst(page('<p>雨 a</p>')).main).lacks).toBe('');
  await expect(gather({ from: folder, files: join(folder, 'none') })).rejects.toThrow('typst-ts-web-compiler first');
}, 60_000);
