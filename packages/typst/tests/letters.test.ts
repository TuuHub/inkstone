// The letters a text is given.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bringMaths, drawMaths } from '../../text/src/maths.ts';
import { byTemml } from '../../text/src/temml.ts';
import { gather } from '../src/gather.ts';
import { dressed, together, unshaped, wanted, type Letters } from '../src/letters.ts';
import { unpack } from '../src/unpack.ts';
import { toTypst } from '../src/write.ts';
import { unpacker } from '../unpacker.ts';
import { bytesOf, modules, start } from './engine.ts';

bringMaths(byTemml);
const folder = mkdtempSync(join(tmpdir(), 'typst-'));
beforeAll(start, 30_000);
afterAll(() => rmSync(folder, { recursive: true }));
const page = (html: string) => ({ title: 'Rain', html });

test('slices of a face become one, with the letters of all', async () => {
  // At once, as they are asked for: what unpacks them has one room for all.
  const [one, other] = await Promise.all([118, 119].map((n) => unpack(bytesOf(`@fontsource/noto-serif-sc/files/noto-serif-sc-${n}-400-normal.woff2`)))) as [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>];
  const both = together([one, other]);
  const { get_font_info: about } = await import('@myriaddreamin/typst-ts-web-compiler');
  const covers = (font: Uint8Array) => { const [{ coverage }] = (about(font) as { info: [{ coverage: number[] }] }).info; const all: number[] = []; let next = 0; coverage.forEach((run, index) => { if (index % 2) for (let n = 0; n < run; n += 1) all.push(next + n); next += run; }); return all; };
  const [a, b, all] = [covers(one), covers(other), covers(both)];
  expect(a.length).toBeGreaterThan(50);
  expect(all).toEqual([...new Set([...a, ...b])].sort((x, y) => x - y));
});

test('a letter the style sheet names and the font does not hold is missed', async () => {
  // Slice 105 of Noto Sans SC is said to have 한.
  const fonts = await Promise.all(['noto-sans-sc/files/noto-sans-sc-105', 'inter/files/inter-latin'].map((file) => unpack(bytesOf(`@fontsource/${file}-400-normal.woff2`))));
  expect(unshaped('a한é', fonts)).toBe('한');
});

test('only the letters a text has are asked for', () => {
  const slices = (name: string): [string, number][] => [[`${name}-latin`, 0], [`${name}-han`, 1]];
  const face = (name: string) => ({ '400': slices(name), '700': slices(`${name}-bold`), '400i': [], '700i': [] });
  const letters: Letters = { at: '', cuts: [[0x20, 0x7E], [0x4E00, 0x9FFF]], engine: '', painter: '', unpacker: '', faces: { Inter: { '400': [['inter', 0]] }, 'Noto Sans SC': face('sans'), 'LXGW WenKai': face('kai'), 'Geist Mono': { '400': [['mono', 0]] }, 'STIX Two Math': { '400': [['maths', 0]] } } };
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

test('words drawn in an SVG have their letters too', () => {
  const letters: Pick<Letters, 'cuts' | 'faces'> = { cuts: [[0x4E00, 0x4E00], [0x4E8C, 0x4E8C], [0x20, 0x7E]], faces: { Inter: { '400': [['inter', 2]] }, 'Noto Sans SC': { '400': [['one', 0], ['two', 1]], '700': [['bold-one', 0], ['bold-two', 1]] } } };
  const main = toTypst(page('<p>a</p>')).main;
  const of = (...svgs: string[]) => { const { fonts, lacks } = wanted(letters, main, svgs); return [fonts.flatMap((font) => font.files), lacks]; };
  expect(of('<svg><text x="1">一</text></svg>')).toEqual([['inter', 'one'], '']);
  expect(of('<svg><text><tspan>&#x4E00;</tspan> <![CDATA[二]]></text></svg>')).toEqual([['inter', 'one', 'two'], '']);
  expect(of('<svg><g font-weight="bold"><text>一</text></g></svg>', '<svg><text>&#20108;</text></svg>')).toEqual([['inter', 'one', 'two', 'bold-one'], '']);
  // What is not drawn asks for nothing.
  expect(of('<svg><title>二</title><!-- <text>二</text> --><text x="1"/><desc>二</desc></svg>')).toEqual([['inter'], '']);
  expect(of('<svg><text>비 😀</text></svg>')[1]).toBe('비😀');
  // A flag is two letters that are no pictures by themselves.
  expect(of('<svg><text>🇯🇵</text></svg>')[1]).toBe('🇯🇵');
  // What says of itself what it shows is not drawn, inside words either.
  expect(of('<svg><text><title>비</title><desc>二</desc>一</text></svg>')).toEqual([['inter', 'one'], '']);
  // A tag ends where no quoted word of it goes on.
  expect(of('<svg><text data-note=">비" data-other=\'>\'>一</text></svg>')).toEqual([['inter', 'one'], '']);
  // What is defined or taken from view is drawn only where something shows it.
  expect(of('<svg><defs><text id="unused">비</text></defs><g display="none"><text>비</text></g><g style="display: none"><text>비</text></g><text>一</text></svg>')).toEqual([['inter', 'one'], '']);
  expect(of('<svg><use href="#a"/><defs><g id="a"><text>一</text><use xlink:href="#b"/></g><text id="b">二</text><text id="c">비</text></defs></svg>')).toEqual([['inter', 'one', 'two'], '']);
  expect(of('<svg><g display="none"><text id="a">一</text></g><use xlink:href="#a"/></svg>')).toEqual([['inter', 'one'], '']);
  expect(of('<svg><defs><clipPath id="c"><text>一</text></clipPath></defs><rect clip-path="url(#c)"/></svg>')).toEqual([['inter', 'one'], '']);
  expect(of('<svg><style>rect { fill: url("#p") }</style><defs><pattern id="p"><text>一</text></pattern></defs><rect/></svg>')).toEqual([['inter', 'one'], '']);
  // Hidden itself, or used only by what is not drawn, it is not shown.
  expect(of('<svg><defs><text id="a" display="none">비</text><use href="#b"/><text id="b">비</text></defs><use href="#a"/></svg>')).toEqual([['inter'], '']);
  // A style sheet may show what the tag says is not.
  expect(of('<svg><style>g { display: inline }</style><g display="none"><text>一</text></g></svg>')).toEqual([['inter', 'one'], '']);
  // A tag that never ends is read once, and so is what looks like a font again and again.
  const before = performance.now();
  of(`<svg><${'a'.repeat(200_000)}`, `<svg><a ${'b="" '.repeat(40_000)}`, `<svg>${'<!--'.repeat(50_000)}`, `<svg><text data-note="${'font:'.repeat(40_000)}">a</text></svg>`, `<svg><text data-note="font-weight:${' '.repeat(200_000)}">a</text></svg>`);
  expect(performance.now() - before).toBeLessThan(1000);
  // Bold, also where it is said among the other words of `font`.
  expect(of('<svg><text style="font: bold 20px \'Noto Sans SC\'">一</text></svg>')[0]).toContain('bold-one');
  expect(of('<svg><style>text { font: italic 700 20px serif }</style><text>一</text></svg>')[0]).toContain('bold-one');
  expect(of('<svg><text style="font: 600px serif">一</text></svg>')[0]).not.toContain('bold-one');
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
  // A site that shows one of them has it already.
  mkdirSync(join(folder, 'files'));
  copyFileSync(join(modules, '@fontsource/inter/files/inter-latin-400-normal.woff2'), join(folder, 'files/of-the-site.woff2'));
  const script = await unpacker();
  const { has, lacks } = gather({ from: join(modules, '..'), files: join(folder, 'files'), unpacker: script, list });
  expect([has.length, lacks]).toEqual([7, []]);
  const letters = JSON.parse(readFileSync(list, 'utf8')) as Letters;
  expect(letters.at).toBe('../files/');
  expect(letters.faces.Inter!['400']!.map(([file]) => file)).toContain('of-the-site.woff2');
  const all = [letters.engine, letters.painter, letters.unpacker, ...Object.values(letters.faces).flatMap((face) => Object.values(face).flatMap((slices) => slices.map(([file]) => file)))];
  expect(all.length).toBeGreaterThan(500);
  expect(all.filter((file) => !existsSync(join(folder, 'lists', letters.at, file)))).toEqual([]);
  expect(wanted(letters, toTypst(page('<p>雨 a</p>')).main).lacks).toBe('');
  // Again, and nothing new comes of it.
  const files = readdirSync(join(folder, 'files'));
  gather({ from: join(modules, '..'), files: join(folder, 'files'), unpacker: script, list });
  expect(readdirSync(join(folder, 'files'))).toEqual(files);
  expect(() => gather({ from: folder, files: join(folder, 'none'), unpacker: script })).toThrow('typst-ts-web-compiler first');
}, 60_000);

test('what unpacks a font for a page keeps to the strictest rules, and unpacks the same', async () => {
  const script = join(folder, 'unpack.js');
  await Bun.write(script, await unpacker());
  expect(readFileSync(script, 'utf8')).not.toMatch(/new Function|\beval\(|\bFunction\(/u);
  const made = await import(script) as { unpack: typeof unpack };
  const packed = bytesOf('@fontsource/inter/files/inter-latin-400-normal.woff2');
  expect(await made.unpack(packed)).toEqual(await unpack(packed));
  await expect(made.unpack(new Uint8Array(64))).rejects.toThrow('Not a WOFF2 file');
});
