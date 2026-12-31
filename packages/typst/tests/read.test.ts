// What somebody wrote in Typst, as Markdown.

import { expect, test } from 'bun:test';

import { texOf } from '../src/read-maths.ts';
import { fromTypst } from '../src/read.ts';
import { typstOf } from '../src/say-maths.ts';
import { toTypst } from '../src/write.ts';

test('what a page is in Typst reads back as the same text', () => {
  const html = '<h2>One</h2><p>A <strong>bold</strong> and <em>slanted</em> * _ # $ line, <a href="https://a.example/">a link</a>, <code>x | y</code>.</p><ul><li><p>a</p></li><li><p>b</p></li></ul><p style="text-align:center">In the middle</p><blockquote><p>Said</p></blockquote><pre><code class="language-js">let a = 1;</code></pre><table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>';
  const { main } = toTypst({ title: 'Back: "again" #1', about: 'Ada · 1843', date: '1843', authors: ['Ada'], description: 'Short.', lang: 'en', cover: null, html, setup: { size: 12, spacing: 1.5, columns: 2, contents: true }, numbering: 'sections' });
  const [back] = fromTypst(main);
  expect(back).toMatchObject({ title: 'Back: "again" #1', description: 'Short.', authors: ['Ada'], setup: { size: 12, spacing: 1.5, columns: 2, contents: true }, numbering: 'sections' });
  expect(back!.markdown).toBe('## One\n\nA **bold** and *slanted* \\* \\_ # \\$ line, [a link](<https://a.example/>), `x | y`.\n\n- a\n- b\n\n:::center\nIn the middle\n:::\n\n> Said\n\n```js\nlet a = 1;\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('questions read back as questions, without the numbers in the text', () => {
  for (const [lang, numbering, first, look] of [['en', 'questions', 'Question 1', 'worksheet'], ['zh', 'questions', '第一题', 'book'], ['en', 'Part {n}', 'Part 1', 'academic'], ['zh', '第{一}章', '第一章', 'plain']] as const) {
    const html = `<h2 id="sec:limits"><span data-number>${first} </span>Limits</h2><p>A</p><h2><span data-number>2 </span>Sums</h2><p>As in <span class="cite"><a href="#sec:limits">${first}</a></span>.</p>`;
    const facts = [{ name: 'Course', value: 'Physics "1" #2' }, { name: 'Due', value: '' }];
    const { main } = toTypst({ title: 'Homework 1', about: '', date: '', authors: ['Ada'], description: '', lang, cover: null, html, setup: { look, font: 'sans' }, numbering, facts });
    const [back] = fromTypst(main);
    expect(back).toMatchObject({ title: 'Homework 1', numbering, facts });
    expect(back!.setup).toEqual({ ...(look === 'plain' ? {} : { look }), font: 'sans' });
    expect(back!.markdown).toBe('## Limits {#sec:limits}\n\nA\n\n## Sums\n\nAs in [@sec:limits].');
  }
});

test('formulas of Typst, as LaTeX', () => {
  for (const [typst, tex] of [
    ['frac(a, b) + (a+b)/(2 c)', '\\frac{a}{b} + \\frac{a + b}{2 c}'], ['sum_(i=1)^n x_i^2', '\\sum_{i = 1}^n x_i^2'], ['a &= b \\ &<= c', '\\begin{aligned} a & = b \\\\ & \\leq c \\end{aligned}'],
    ['cases(1 "if" x > 0, 0 "else")', '\\begin{cases} 1 \\text{ if } x > 0 \\\\ 0 \\text{ else} \\end{cases}'], ['mat(delim: "[", 1, 2; 3, 4)', '\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}'],
    ['x in RR, norm(v), hat(x)', 'x \\in \\mathbb{R} , \\left\\| v \\right\\| , \\hat{x}'], ['lim_(x -> oo) sin(x)/x', '\\lim_{x \\to \\infty} \\frac{\\sin(x)}{x}'], ['integral_0^1 f dif x', '\\int_0^1 f \\, \\mathrm{d} x'],
  ] as const) expect(texOf(typst)).toBe(tex);
  // Whatever it is, it comes to an end.
  for (const odd of ['(', ')', 'mat(', '_', '^^', '/', '"', '#', 'a_', 'frac(', '\\', '&', 'f(;,']) expect(typeof texOf(odd)).toBe('string');
  for (const odd of ['#', '#(', '#let', '#let x', '#let f(', '#f[', '[', ']', '#{', '#if', '#for', '#for x in', '#show', '#set', '$', '`', '*', '_', '@', '<a>', '#table(', '#figure', '#let f(x) = f(x)\n#f[a]', '= ', '- ', '#a.b.c(', '\\', '\\u{', '#"', '/ a', '#import "x.typ": *', '#include "main.typ"']) expect(fromTypst(`Words\n${odd}`).length).toBeLessThanOrEqual(1);
});

test('formulas go from LaTeX to Typst and back', () => {
  for (const [tex, typst, back] of [
    ['\\frac{a}{\\sqrt{b}}', 'a/sqrt(b)', '\\frac{a}{\\sqrt{b}}'],
    ['\\sum_{i=1}^n x_i', 'sum_(i = 1)^n x_i', '\\sum_{i = 1}^n x_i'],
    ['\\prod_{k} \\alpha_k \\otimes \\beta', 'product_k alpha_k times.circle beta', '\\prod_k \\alpha_k \\otimes \\beta'],
    ['x \\notin \\mathbb{Q}', 'x in.not QQ', 'x \\notin \\mathbb{Q}'],
    ['\\begin{aligned}\na &= b \\\\\n &= c\n\\end{aligned}', 'a &= b \\ &= c', '\\begin{aligned} a & = b \\\\ & = c \\end{aligned}'],
    ['\\int\\limits_0^1 f', 'limits(integral)_0^1 f', '\\int\\limits_0^1 f'],
    ["f''(x) + x'^2", "f'' (x) + x'^2", "f'' (x) + x'^2"], ['x^10', 'x^1 0', 'x^1 0'], ['x^{10}', 'x^10', 'x^{10}'],
    ['\\left\\langle x, y \\right\\rangle', 'lr(chevron.l x, y chevron.r)', '\\left\\langle x , y \\right\\rangle'],
    ['\\left. x \\right|_0', 'lr(x|)_0', '\\left. x \\right|_0'],
    ['\\sum_{\\substack{i < n \\\\ j < m}} a', 'sum_(i < n \\ j < m) a', '\\sum_{\\substack{i < n \\\\ j < m}} a'],
  ] as const) {
    expect(typstOf(tex)).toBe(typst);
    expect(texOf(typst)).toBe(back);
  }
  // What Typst has no word for is not made up.
  for (const odd of ['\\ce{H2O}', '\\boxed{x}', '\\color{red} x', '\\foo', '\\frac{a}{']) expect(typstOf(odd)).toBeNull();
  // Its other names for signs.
  for (const [typst, tex] of [['prod_i x', '\\prod_i x'], ['a times.o b', 'a \\otimes b'], ['gradient f', '\\nabla f'], ['upright(bold(x))', '\\mathbf{x}']] as const) expect(texOf(typst)).toBe(tex);
});

test('of several files those are texts that no other takes in', () => {
  const files = { 'thesis/main.typ': '#import "look.typ": note\n#set document(title: "Rain")\n#include "parts/one.typ"\n#note[Wet] @ada', 'thesis/look.typ': '#let note(body) = strong(body)', 'thesis/parts/one.typ': '= One\n#image("cup.png")\n#bibliography("/thesis/all.bib")', 'thesis/all.bib': '@book{ada, title={Notes}}\n@book{bo, title={None}}', 'letter.typ': 'Dear Bo' };
  const [thesis, letter, ...more] = fromTypst(files);
  expect(more).toEqual([]);
  expect(thesis).toMatchObject({ path: 'thesis/main.typ', title: 'Rain', authors: [] });
  expect(thesis!.markdown).toBe('## One\n\n![](</thesis/parts/cup.png>)\n\n```bibtex references\n@book{ada, title={Notes}}\n```\n\n**Wet** [@ada]');
  expect(letter).toEqual({ path: 'letter.typ', title: 'letter', markdown: 'Dear Bo', description: '', authors: [] });
});

test('alignment outside a matrix is separate from the rows inside', () => {
  expect(texOf('mat(a,b;c,d) & = x')).toContain('\\begin{aligned}');
  expect(texOf('mat(a,b;c,d)')).not.toContain('\\begin{aligned}');
});

test('comments in a formula stop at their end or the end of the input', () => {
  expect(texOf('a /* words */ + b // note')).toBe(texOf('a + b'));
  expect(texOf('a /* unfinished')).toBe('a');
  expect(texOf('x  ^  2')).toBe(texOf('x^2'));
});
