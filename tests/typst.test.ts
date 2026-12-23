// A post on pages: what it is in Typst, that Typst takes it, and the letters it is given.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import init, { TypstCompilerBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler';

import { asTypst } from '#core/server/sheets/typst.ts';
import { readFields } from '#core/shared/model.ts';
import { habitIn, LOOKS, setUp, type PageSetup } from '#core/shared/sheet.ts';
import { drawMaths } from '#core/shared/text/maths.ts';
import '#core/shared/text/temml.ts';
import { together, wanted, type Letters } from '../src/client/paper/letters.ts';
import { unpack } from '../src/client/paper/unpack.ts';
import { unzip } from '#import/zip.ts';
import { Place } from './fakes.ts';

const root = join(import.meta.dir, '..');
const at = new Place();
let typst: TypstCompiler;
beforeAll(async () => {
  await init({ module_or_path: readFileSync(join(root, 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm')) });
  const builder = new TypstCompilerBuilder();
  builder.set_dummy_access_model();
  for (const file of ['stix-two-math/files/stix-two-math-latin-400-normal.woff2', 'inter/files/inter-latin-400-normal.woff2']) await builder.add_raw_font(await unpack(readFileSync(join(root, 'node_modules/@fontsource', file))));
  typst = await builder.build();
  await at.start();
}, 30_000);
afterAll(() => at.stop());

/** What Typst says against it. */
function against(main: string): string[] {
  typst.reset_shadow();
  typst.add_source('/main.typ', main.replaceAll(/image\("[^"]+"/gu, 'image(bytes("<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'9\' height=\'9\'/>")'));
  const { result, diagnostics } = typst.compile('/main.typ', undefined, 'pdf', 2) as { result?: Uint8Array; diagnostics?: string[] };
  return result ? [] : diagnostics ?? ['nothing'];
}
const sheet = (html: string, lang = 'en', setup: PageSetup | null = null) => ({ title: 'Rain: "a" #study', about: 'Ada · 1843', date: '1843', authors: ['Ada'], description: '', lang, cover: null, html, setup });
const said = (html: string, lang?: string) => asTypst(sheet(html, lang), 'sans').main.split('#v(1em)\n\n')[1]!.trim();

test('words stay words, whatever they look like', () => {
  const words = '= no title # $5 *a* _b_ `c` @d <e> [f] ~ "g" \' // h /* i */ -- ... https://a.b/c -1 1. \\ j';
  const html = `<p>${words.replace(/&/gu, '&amp;').replace(/</gu, '&lt;')}</p>`;
  expect(against(asTypst(sheet(html), 'sans').main)).toEqual([]);
  expect(said(html).replace(/\\(?=.)/gu, '')).toBe(words.replace('\\ j', ' j'));
  for (const first of ['- a', '+ a', '1. a', '/ a: b', '= a']) expect(said(`<p>${first}</p>`)).toMatch(/^\\?\d?\\/u);
});

test('what a text is made of is what Typst has for it', () => {
  expect(said('<h2>A</h2><h3>B</h3>')).toBe('= A\n\n== B');
  expect(said('<p>a <strong>b</strong> c<strong>d</strong>e <em>f</em></p>')).toBe('a *b* c#strong[d]e _f_');
  expect(said('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')).toBe('- a\n\n  - b\n- c');
  expect(said('<ol start="7"><li>a</li><li>b</li></ol>')).toBe('7. a\n+ b');
  expect(said('<pre><code class="language-js">const a = "```";\n</code></pre>')).toBe('````js\nconst a = "```";\n````');
  expect(said('<p>a<br>b</p>')).toBe('a \\\nb');
  expect(said('<p>a[^1] b[^1]</p><p>[^1]: c</p>')).toBe('a#footnote[c] <fn1> b#footnote(<fn1>)');
  // What comes right after code is not more of it.
  expect(said('<p><u>a</u>(b) <u>c</u>.d <u>e</u>[f]</p>')).toBe('#underline[a];(b) #underline[c];.d #underline[e]\\[f\\]');
  expect(said('<table><tr><th>a</th><th style="text-align:right">b</th></tr><tr><td>c</td><td style="text-align:right">d</td></tr></table>')).toContain('align: (start, right,),\n  table.header([a], [b]),\n  [c], [d],');
});

test('a formula is written as in Typst where it can be, and always taken', () => {
  const of = (tex: string) => said(`<div class="math"><span class="math-box">${drawMaths(tex, true)}</span></div>`);
  expect(of('\\frac{a}{b}+\\sqrt[3]{x}')).toBe('$ a/b + root(3, x) $');
  const all = ['x \\tag{3}', '\\boxed{x}', '\\lVert v \\rVert', '\\begin{gathered}a\\\\b\\end{gathered}', '\\xrightarrow{f}', '\\color{red}x', '\\begin{cases} 1 & x>0 \\\\ 0 & \\text{otherwise, "否则"} \\end{cases}', '\\begin{array}{c|c}1&2\\end{array}', '\\left\\{ \\frac12 \\right.', '\\underbrace{a+b}_{n}', '\\overbrace{a+b}^{n}', '\\substack{a\\\\b}', '\\%\\$\\#', '\\langle a,b\\rangle', '\\not= \\ldots \\cdots', '\\operatorname*{arg\\,max}_x f(x)', '\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}', '\\ce{H2O}', '\\sum_{i=1}^n \\int_0^\\infty e^{-x^2}\\,dx', '\\hat{\\theta}\\bar x\\vec{v}\\dot x\\ddot y\\widehat{abc}\\overline{ab}', '\\mathbf{x}\\boldsymbol{\\beta}\\mathcal{L}\\mathfrak{g}\\mathscr{F}\\mathsf{a}\\mathtt{b}', 'a_1\'^2', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\phantom{x}y', '\\genfrac{}{}{0pt}{}{a}{b}', '\\text{a // b}', '\\stackrel{a}{\\to}', '\\alpha\\beta\\gamma\\varepsilon\\vartheta\\hbar\\ell\\Re\\partial\\nabla', 'f(x;y) \\mid z', '\\max_{x} \\limsup \\Pr', '{}_a^b X'];
  const wrong = all.map((tex) => [tex, of(tex), against(asTypst(sheet(`<p>${drawMaths(tex, false)}</p><div class="math">${drawMaths(tex, true)}</div>`), 'serif').main)] as const).filter(([, , bad]) => bad.length);
  expect(wrong).toEqual([]);
});

test('every kind of content in the demo is taken, and comes as a folder with its pictures', async () => {
  const words = readFileSync(join(root, 'demo/bench/one-of-everything.md'), 'utf8').replace(/^---[\s\S]*?\n---\n/u, '').replaceAll('../media/', 'http://localhost:9/media/');
  const { app } = at.up!;
  app.store.apply({ id: 'change-1', model: 'post', record: 'post-all', op: 'create', at: new Date().toISOString(), set: { title: 'All', lang: 'en' } }, 'owner');
  app.store.write('post-all', app.texts.difference(app.store.doc('post-all'), app.texts.piece(words))!, 'owner');
  const { main, pictures } = await app.sheets.typst(app.store.get('post', 'post-all')!, 'en');
  expect(against(main)).toEqual([]);
  for (const part of ['#footnote[', '#ref(<tbl:', '<eq:', '#task(done: true)', '#card(', 'table.header(', '#work(', '```ts', '#quote(', 'grid(columns:']) expect(main).toContain(part);
  expect(Object.values(pictures as Record<string, string>).some((src) => src.startsWith('data:image/svg+xml,'))).toBe(true);

  const answer = await fetch(`${at.origin}/api/export/post-all?as=typst`, { headers: { cookie: at.cookie } });
  expect(answer.headers.get('content-type')).toBe('application/zip');
  const files = await unzip(await answer.blob());
  const source = await files.get('main.typ')!.text();
  for (const [, name] of source.matchAll(/image\("([^"]+)"/gu)) expect([...files.keys()]).toContain(name!);
  // A page of the app asks here for what lies elsewhere, and only for what is in the text.
  const near = await (await fetch(`${at.origin}/api/pages/post-all`, { headers: { cookie: at.cookie } })).json() as { pictures: Record<string, string> };
  expect(Object.values(near.pictures).every((src) => /^(?:\/|data:)/u.test(src))).toBe(true);
  expect((await fetch(`${at.origin}/api/pages/post-all/picture?of=${encodeURIComponent('http://localhost:9/else')}`, { headers: { cookie: at.cookie } })).status).toBe(404);
  expect((await fetch(`${at.origin}/api/pages/post-all`)).status).toBe(401);
}, 30_000);

test('slices of a face become one, with the letters of all', async () => {
  // At once, as they are asked for: what unpacks them has one room for all.
  const [one, other] = await Promise.all([118, 119].map((n) => unpack(readFileSync(join(root, `node_modules/@fontsource/noto-serif-sc/files/noto-serif-sc-${n}-400-normal.woff2`))))) as [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>];
  const both = together([one, other]);
  const { get_font_info: about } = await import('@myriaddreamin/typst-ts-web-compiler');
  const covers = (font: Uint8Array) => { const [{ coverage }] = (about(font) as { info: [{ coverage: number[] }] }).info; const all: number[] = []; let next = 0; coverage.forEach((run, index) => { if (index % 2) for (let n = 0; n < run; n += 1) all.push(next + n); next += run; }); return all; };
  const [a, b, all] = [covers(one), covers(other), covers(both)];
  expect(a.length).toBeGreaterThan(50);
  expect(all).toEqual([...new Set([...a, ...b])].sort((x, y) => x - y));
});

test('only the letters a text has are asked for', () => {
  const slices = (name: string): [string, number][] => [[`${name}-latin`, 0], [`${name}-han`, 1]];
  const face = (name: string) => ({ '400': slices(name), '700': slices(`${name}-bold`), '400i': [], '700i': [] });
  const letters: Letters = { cuts: [[0x20, 0x7E], [0x4E00, 0x9FFF]], engine: '', painter: '', unpacker: '', faces: { Inter: { '400': [['inter', 0]] }, 'Noto Sans SC': face('sans'), 'LXGW WenKai': face('kai'), 'Geist Mono': { '400': [['mono', 0]] }, 'STIX Two Math': { '400': [['maths', 0]] } } };
  const files = (html: string) => wanted(letters, asTypst(sheet(html), 'sans').main).fonts.flatMap((font) => font.files);
  expect(files('<p>Rain</p>')).toEqual(['inter']);
  expect(files('<p>雨</p>')).toEqual(['inter', 'sans-han']);
  // In every language, whose fonts are named in different ways.
  for (const lang of ['en', 'zh']) expect(wanted(letters, asTypst({ ...sheet('<p>Rain</p>'), lang }, 'mono').main).fonts[0]?.files).toEqual(['mono']);
  expect(files('<p><strong>雨</strong></p>')).toEqual(['inter', 'sans-han', 'sans-bold-han']);
  expect(files('<p><code>a</code></p>')).toEqual(['inter', 'mono']);
  expect(files(`<p>${drawMaths('x', false)}</p>`)).toEqual(['inter', 'maths']);
  // The letters of a formula are its own, and ask for none of the text's.
  expect(files(`<p>a ${drawMaths('\\alpha', false)}</p>`)).toEqual(['inter', 'maths']);
  expect(wanted(letters, asTypst(sheet('<p>비</p>'), 'sans').main).lacks).toBe('비');
});

test('a page is set up as somebody chose, and only that is kept', () => {
  const html = '<h2>A</h2><p>b</p><h3>C</h3><p>d</p>';
  const setup: PageSetup = { paper: 'b5', margins: 'narrow', size: 12, spacing: 2, indent: true, columns: 2, contents: true, header: '{author} | {title}', footer: '{page} / {pages}' };
  const { main } = asTypst({ ...sheet(html, 'zh', setup), numbering: 'sections' }, 'serif');
  for (const part of ['"iso-b5"', 'x: 15mm', 'columns: 2', 'size: 12pt', 'leading: 1.9em', 'first-line-indent', '#outline()', '#set heading(numbering: "1.1")', '[Ada], [], [Rain: \\"a\\" \\#study]', '#counter(page).final().first()']) expect(main).toContain(part);
  for (const more of [setup, { cover: true, contents: true }, { cover: true, columns: 2 }, { header: '*{title}* #a | b | $c', footer: '' }] as PageSetup[]) expect(against(asTypst(sheet(html, 'en', more), 'sans').main)).toEqual([]);

  expect(setUp(null, { size: 12 })).toEqual({ size: 12 });
  expect(setUp({ size: 12, indent: true }, { size: 10.5 })).toEqual({ indent: true });
  expect(setUp({ size: 12 }, { size: 10.5 })).toBeNull();
  // What the next text begins with leaves out what was about this one.
  expect(habitIn({ look: 'book', paper: 'a5', columns: 2, cover: true, header: 'Week 3' })).toEqual({ look: 'book', paper: 'a5' });
  expect([habitIn({ contents: true }), habitIn(null)]).toEqual([null, null]);
  for (const good of [null, {}, setup]) expect(readFields('post', { sheet: good })).toHaveProperty('fields');
  for (const bad of [[], 'a4', { paper: 'a1' }, { size: 11.3 }, { toString: 1 }, { header: 'x'.repeat(301) }]) expect(readFields('post', { sheet: bad })).toEqual({ bad: 'sheet' });
});

test('every look is taken, with what it says of itself and its questions', () => {
  const facts = [{ name: 'Course', value: 'Physics #1' }, { name: '学号', value: '123*' }, { name: 'Due', value: '' }];
  const html = '<h2>One</h2><p>雨 a</p><h3>Two</h3><p>b</p><h2></h2><blockquote><p>c</p></blockquote>';
  const mains = LOOKS.flatMap((look) => ['en', 'zh'].map((lang) => asTypst({ ...sheet(html, lang, { look }), facts, numbering: 'questions' }, 'sans').main));
  for (const main of mains) {
    expect(against(main)).toEqual([]);
    expect(main).toContain('Physics \\#1');
  }
  expect(new Set(mains).size).toBe(mains.length);
  // Nothing of it where nobody asked.
  expect(asTypst(sheet(html), 'sans').main).not.toContain('Course');
  for (const more of [{ cover: true, contents: true }, { columns: 2 }] as PageSetup[]) for (const look of LOOKS) expect(against(asTypst({ ...sheet(html, 'zh', { ...more, look }), facts, numbering: 'sections' }, 'serif').main)).toEqual([]);
});

test('a line stands where it was put', () => {
  const { main } = asTypst(sheet('<h2 style="text-align:center">A</h2><p style="text-align:right">b<br>c</p><p style="text-align:center"></p>'), 'sans');
  expect(main).toContain('#align(center)[\n  = A\n]\n\n#align(right)[\n  b \\\n  c\n]');
  expect(main.match(/#align/gu)).toHaveLength(2);
  expect(against(main)).toEqual([]);
});

test('a widget the text names by its number has one on paper too', async () => {
  const { app } = at.up!;
  app.store.apply({ id: 'change-w', model: 'post', record: 'post-widget', op: 'create', at: new Date().toISOString(), set: { title: 'One', lang: 'en' } }, 'owner');
  app.store.write('post-widget', app.texts.difference(app.store.doc('post-widget'), app.texts.piece(`See [@fig:tide].\n\n:::widget {src="${at.origin}/widget/${'a'.repeat(32)}.html" title="The tide" label="fig:tide"}\nTwice a day\n:::`))!, 'owner');
  const { main } = await app.sheets.typst(app.store.get('post', 'post-widget')!, 'en');
  expect(main).toContain('caption: [Twice a day], kind: image) <fig:tide>');
  expect(against(main)).toEqual([]);
});
