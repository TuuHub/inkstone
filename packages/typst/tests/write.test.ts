// What a page is in Typst, and that Typst takes it.

import { beforeAll, expect, test } from 'bun:test';

import { bringMaths, drawMaths } from '../../text/src/maths.ts';
import { byTemml } from '../../text/src/temml.ts';
import { isSetup, LOOKS, setUp, type PageSetup } from '../src/setup.ts';
import { toTypst } from '../src/write.ts';
import { against, start } from './engine.ts';

bringMaths(byTemml);
beforeAll(start, 30_000);

const sheet = (html: string, lang = 'en', setup: PageSetup | null = null) => ({ title: 'Rain: "a" #study', about: 'Ada · 1843', date: '1843', authors: ['Ada'], description: '', lang, cover: null, html, setup });
const said = (html: string, lang?: string) => toTypst(sheet(html, lang), { font: 'sans' }).main.split('#v(1em)\n\n')[1]!.trim();

test('words stay words, whatever they look like', () => {
  const words = '= no title # $5 *a* _b_ `c` @d <e> [f] ~ "g" \' // h /* i */ -- ... https://a.b/c -1 1. \\ j';
  const html = `<p>${words.replace(/&/gu, '&amp;').replace(/</gu, '&lt;')}</p>`;
  expect(against(toTypst(sheet(html), { font: 'sans' }).main)).toEqual([]);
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
  expect(said('<p>a[^1] b[^1]</p><p>[^1]: c</p>')).toBe('a#footnote[c]<fn1> b#footnote(<fn1>)');
  expect(against(toTypst(sheet('<p>a[^1](b) b[^1].</p><p>[^1]: c</p>')).main)).toEqual([]);
  // What comes right after code is not more of it.
  expect(said('<p><u>a</u>(b) <u>c</u>.d <u>e</u>[f]</p>')).toBe('#underline[a];(b) #underline[c];.d #underline[e]\\[f\\]');
  expect(said('<table><tr><th>a</th><th style="text-align:right">b</th></tr><tr><td>c</td><td style="text-align:right">d</td></tr></table>')).toContain('align: (start, right,),\n  table.header([a], [b]),\n  [c], [d],');
});

test('a formula is written as in Typst where it can be, and always taken', () => {
  const of = (tex: string) => said(`<div class="math"><span class="math-box">${drawMaths(tex, true)}</span></div>`);
  expect(of('\\frac{a}{b}+\\sqrt[3]{x}')).toBe('$ a/b + root(3, x) $');
  const all = ['x \\tag{3}', '\\boxed{x}', '\\lVert v \\rVert', '\\begin{gathered}a\\\\b\\end{gathered}', '\\xrightarrow{f}', '\\color{red}x', '\\begin{cases} 1 & x>0 \\\\ 0 & \\text{otherwise, "否则"} \\end{cases}', '\\begin{array}{c|c}1&2\\end{array}', '\\left\\{ \\frac12 \\right.', '\\underbrace{a+b}_{n}', '\\overbrace{a+b}^{n}', '\\substack{a\\\\b}', '\\%\\$\\#', '\\langle a,b\\rangle', '\\not= \\ldots \\cdots', '\\operatorname*{arg\\,max}_x f(x)', '\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}', '\\ce{H2O}', '\\sum_{i=1}^n \\int_0^\\infty e^{-x^2}\\,dx', '\\hat{\\theta}\\bar x\\vec{v}\\dot x\\ddot y\\widehat{abc}\\overline{ab}', '\\mathbf{x}\\boldsymbol{\\beta}\\mathcal{L}\\mathfrak{g}\\mathscr{F}\\mathsf{a}\\mathtt{b}', 'a_1\'^2', '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\phantom{x}y', '\\genfrac{}{}{0pt}{}{a}{b}', '\\text{a // b}', '\\stackrel{a}{\\to}', '\\alpha\\beta\\gamma\\varepsilon\\vartheta\\hbar\\ell\\Re\\partial\\nabla', 'f(x;y) \\mid z', '\\max_{x} \\limsup \\Pr', '{}_a^b X', '\\int\\limits_0^1 f', '\\int\\nolimits_a^b', "f''(x) + x'^2", 'x^10', '\\left. x \\right|_0', '\\left\\langle a \\middle| b \\right\\rangle', '\\begin{split} a &= b \\\\\n &= c \\end{split}', 'a % so\n+ b'];
  const wrong = all.map((tex) => [tex, of(tex), against(toTypst(sheet(`<p>${drawMaths(tex, false)}</p><div class="math">${drawMaths(tex, true)}</div>`), { font: 'serif' }).main)] as const).filter(([, , bad]) => bad.length);
  expect(wrong).toEqual([]);
});

test('a page is set up as somebody chose, and only that is kept', () => {
  const html = '<h2>A</h2><p>b</p><h3>C</h3><p>d</p>';
  const setup: PageSetup = { paper: 'b5', margins: 'narrow', size: 12, spacing: 2, indent: true, columns: 2, contents: true, header: '{author} | {title}', footer: '{page} / {pages}' };
  const { main } = toTypst({ ...sheet(html, 'zh', setup), numbering: 'sections' }, { font: 'serif' });
  for (const part of ['"iso-b5"', 'x: 15mm', 'columns: 2', 'size: 12pt', 'leading: 1.9em', 'first-line-indent', '#outline()', '#set heading(numbering: "1.1")', '[Ada], [], [Rain: \\"a\\" \\#study]', '#counter(page).final().first()']) expect(main).toContain(part);
  for (const more of [setup, { cover: true, contents: true }, { cover: true, columns: 2 }, { header: '*{title}* #a | b | $c', footer: '' }] as PageSetup[]) expect(against(toTypst(sheet(html, 'en', more), { font: 'sans' }).main)).toEqual([]);

  expect(setUp(null, { size: 12 })).toEqual({ size: 12 });
  expect(setUp({ size: 12, indent: true }, { size: 10.5 })).toEqual({ indent: true });
  expect(setUp({ size: 12 }, { size: 10.5 })).toBeNull();
  for (const good of [null, {}, setup]) expect(isSetup(good)).toBe(true);
  for (const bad of [[], 'a4', { paper: 'a1' }, { size: 11.3 }, { toString: 1 }, { header: 'x'.repeat(301) }]) expect(isSetup(bad)).toBe(false);
});

test('every look is taken, with what it says of itself and its questions', () => {
  const facts = [{ name: 'Course', value: 'Physics #1' }, { name: '学号', value: '123*' }, { name: 'Due', value: '' }];
  const html = '<h2>One</h2><p>雨 a</p><h3>Two</h3><p>b</p><h2></h2><blockquote><p>c</p></blockquote>';
  const mains = LOOKS.flatMap((look) => ['en', 'zh'].map((lang) => toTypst({ ...sheet(html, lang, { look }), facts, numbering: 'questions' }, { font: 'sans' }).main));
  for (const main of mains) {
    expect(against(main)).toEqual([]);
    expect(main).toContain('Physics \\#1');
  }
  expect(new Set(mains).size).toBe(mains.length);
  // Nothing of it where nobody asked.
  expect(toTypst(sheet(html), { font: 'sans' }).main).not.toContain('Course');
  for (const more of [{ cover: true, contents: true }, { columns: 2 }] as PageSetup[]) for (const look of LOOKS) expect(against(toTypst({ ...sheet(html, 'zh', { ...more, look }), facts, numbering: 'sections' }, { font: 'serif' }).main)).toEqual([]);
});

test('a line stands where it was put', () => {
  const { main } = toTypst(sheet('<h2 style="text-align:center">A</h2><p style="text-align:right">b<br>c</p><p style="text-align:center"></p>'), { font: 'sans' });
  expect(main).toContain('#align(center)[\n  = A\n]\n\n#align(right)[\n  b \\\n  c\n]');
  expect(main.match(/#align/gu)).toHaveLength(2);
  expect(against(main)).toEqual([]);
});

test('any page will do, however much it says of itself', () => {
  const { main, pictures } = toTypst({ title: 'Rain', html: '<h1>One</h1><h2>Two</h2><blockquote><h2>Three</h2></blockquote><img src="cup.png" alt="A cup">', authors: ['Ada', 'Bo'], date: '1843', numbering: 'sections' });
  expect(against(main)).toEqual([]);
  expect(main).toContain('Ada · Bo · 1843');
  expect(main.split('\n').filter((line) => /^\s*(?:=|#heading)/u.test(line))).toEqual(['= One', '== Two', '  #heading(level: 2, numbering: none)[Three]']);
  expect(pictures).toEqual({ 'pictures/1.png': 'cup.png' });
  expect(against(toTypst({ title: '', html: '' }).main)).toEqual([]);
  // A font of its own, that of its look, or the usual one.
  const fontOf = (setup: PageSetup | null) => toTypst({ title: 'A', html: '', setup }, { font: 'kai' }).main.match(/^#set text\(font: \("[^"]+", "([^"]+)"/mu)![1];
  expect([null, { look: 'book' }, { look: 'book', font: 'mono' }].map((setup) => fontOf(setup as PageSetup | null))).toEqual(['LXGW WenKai', 'Noto Serif SC', 'Noto Sans SC']);
});

test('a formula KaTeX drew is said once, in its line or in one of its own', () => {
  const math = (tex: string, more = '') => `<math${more}><semantics><mi>x</mi><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
  const katex = (tex: string, more = '') => `<span class="katex"><span class="katex-mathml">${math(tex, more)}</span><span class="katex-html" aria-hidden="true">${tex}</span></span>`;
  expect(said(`<p>a ${katex('x^2')} b</p>`)).toBe('a $x^2$ b');
  expect(said(`<span class="katex-display">${katex('x^2', ' display="block"')}</span>`)).toBe('$ x^2 $');
});
