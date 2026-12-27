import { expect, test } from 'bun:test';
import type { PhrasingContent, RootContent } from 'mdast';

import { Texts } from '../../text/src/index.ts';
import { documentOf, headersOf, indexOf, markdownOf, wantsMarkdown } from '../src/index.ts';
import { write } from '../src/write.ts';

const texts = new Texts();
const clean = (markdown: string, options?: Parameters<Texts['html']>[1]) => markdownOf(texts.html(texts.fromMarkdown(markdown), options));

test('what any Markdown has stays as it is', () => {
  for (const same of [
    '## Rain\n\nIt **rained**, *all* day, ~~not~~ `so`[^1].\n\n[^1]: All day.',
    '- One\n  - Two\n\n    With more.\n\n3. Three\n4. Four\n\n- [ ] To do\n- [x] Done',
    '> A quote.\n>\n> > And one in it.',
    '```ts title="a.ts"\nconst a = 1 < 2 && "&lt;";\n```',
    'So $x < y$ and:\n\n$$\ne^{i\\pi} = -1\n$$',
    '中文**加粗：**后面，5 < 6 && 7 > 6 & more.',
  ]) expect(clean(same)).toBe(same);
});

test('signs that would mean something are kept from it', () => {
  const doc = texts.fromJSON({ type: 'doc', content: ['<b>not</b> bold', '&amp; as it is', '> no quote', '# no heading', '2 * 3 * 4'].map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) });
  const markdown = markdownOf(texts.html(doc));
  expect(markdown).toBe('\\<b>not\\</b> bold\n\n\\&amp; as it is\n\n\\> no quote\n\n\\# no heading\n\n2 \\* 3 \\* 4');
});

test('pictures and what is under them', () => {
  expect(clean('![Sea](sea.jpg "The sea, by [Ada](https://example.com/) {#fig:sea wide link=https://example.com/sea}")\n\nSee [@fig:sea].', { lang: 'de' }))
    .toBe('[![Sea](sea.jpg)](https://example.com/sea)\\\n**Abbildung 1** The sea, by [Ada](https://example.com/)\n\nSee Abbildung 1.');
  expect(clean(':::gallery {full}\n![a](a.jpg "One")\n![b](<b c.jpg>)\n\nAll\n:::')).toBe('![a](a.jpg)\\\nOne\\\n![b](b%20c.jpg)\\\nAll');
  expect(clean('- ![a](a.jpg "In a list")')).toBe('- ![a](a.jpg)\\\n  In a list');
});

test('spaces without end take no longer than other letters', () => {
  const doc = (text: string) => texts.fromJSON({ type: 'doc', content: [{ type: 'figure', attrs: { src: 'a.jpg', alt: text } }, { type: 'codeBlock', content: [{ type: 'text', text: '\n'.repeat(100_000) }] }] });
  const from = performance.now();
  expect(markdownOf(texts.html(doc(`a${' '.repeat(100_000)}b`)))).toBe('![a b](a.jpg)\n\n```\n```');
  expect(performance.now() - from).toBeLessThan(1500);
  expect(markdownOf(texts.html(doc('One \n\n two\nthree')))).toStartWith('![One two three](a.jpg)');
});

test('films, sound, files and pages are links', () => {
  expect(clean(':::video {src="a.mp4" poster="a.jpg"}\nA puddle\n:::')).toBe('[Video](a.mp4)\\\nA puddle');
  expect(clean(':::audio {src="a.mp3"}\nBirds\n:::')).toBe('[Birds](a.mp3)');
  expect(clean(':::file {src="a.pdf" name="a.pdf" size="2082"}\nA diary\n:::')).toBe('[A diary](a.pdf)\\\nPDF · 2.1 KB');
  expect(clean(':::embed {src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?start=9" title="Bunny"}\n:::')).toBe('[Bunny](https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=9)');
  expect(clean(':::bookmark {url="https://example.com/a" title="Rain" description="Falls."}\n:::')).toBe('[Rain](https://example.com/a)\\\nFalls.');
  expect(clean(':::button {href="https://example.com/a"}\nGo\n:::')).toBe('[Go](https://example.com/a)');
  expect(clean('<https://example.com/a_b?c=1&d=2>')).toBe('<https://example.com/a_b?c=1&d=2>');
});

test('boxes are what is in them', () => {
  expect(clean(':::callout 💡 {color="blue"}\nTake **care**\n:::')).toBe('> 💡 Take **care**');
  expect(clean(':::toggle More\nOne\n\n:::callout\nTwo\n:::\n:::')).toBe('**More**\n\nOne\n\n> Two');
  expect(clean(':::center\nIn the middle\n:::')).toBe('In the middle');
});

test('numbers and works are written out', () => {
  const markdown = clean(`## Drops {#sec:drops}

As [@eq:fall], [@tbl:drops] and [@sec:drops] say [@b; @a].

$$
v = 1
$$ {#eq:fall}

| D | v |
| --- | --- |
| long enough to be wide | $a\\|b$ |

: How fast {#tbl:drops}

\`\`\`bibtex references
@article{a, title = {A}, author = {Ada, L.}, journal = {J}, year = {1949}, doi = {10.1/x<1>}}
@book{b, title = {B}, year = {1950}}
\`\`\``, { lang: 'en', numbering: 'sections' });
  expect(markdown).toContain('## 1 Drops\n\nAs Equation (1), Table 1 and Section 1 say [1, 2].');
  expect(markdown).toContain('$$\nv = 1 \\tag{1}\n$$');
  expect(markdown).toContain('**Table 1** How fast\n\n| D | v |\n| - | - |\n| long enough to be wide | $a\\|b$ |');
  expect(markdown).toEndWith('1. B. 1950.\n2. L. Ada. [A](https://doi.org/10.1/x%3C1%3E). *J*, 1949.');
});

test('a cell over several leaves the others empty', () => {
  const cell = (text: string, attrs = {}) => ({ type: 'tableCell', attrs, content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] });
  const markdown = markdownOf(texts.html(texts.fromJSON({ type: 'doc', content: [{ type: 'table', content: [
    { type: 'tableRow', content: [cell('a', { rowspan: 2 }), cell('b', { colspan: 2 })] },
    { type: 'tableRow', content: [cell('c'), cell('d')] },
  ] }] })));
  const rows = markdown.split('\n').filter((line) => !line.includes('| - |')).map((line) => line.split('|').slice(1, -1).map((one) => one.trim()));
  expect(rows.slice(-2)).toEqual([['a', 'b', ''], ['', 'c', 'd']]);
});

test('a block that only the site knows stays as it was written', () => {
  expect(clean('[!mood id=1 say="a_b"]\n\n[!mood] and more')).toBe('[!mood id=1 say="a_b"]\n\n\\[!mood] and more');
});

test('a page says whose it is, on top and at the end', () => {
  expect(documentOf({ title: 'A [b]\nc', description: 'Short', authors: [{ name: 'Ada', url: 'https://example.com/ada' }, { name: '' }], published: '2026-01-02T03:04:05.000Z', updated: '2026-02-03T00:00:00.000Z', url: 'https://example.com/a', cover: { src: 'a.jpg', alt: 'Sea', caption: 'By Bo' } }, 'Text.'))
    .toBe('# A \\[b] c\n\n> Short\n\n- Author: [Ada](https://example.com/ada)\n- Published: 2026-01-02T03:04Z\n- Updated: 2026-02-03T00:00Z\n- Original: <https://example.com/a>\n\n![Sea](a.jpg)\\\nBy Bo\n\nText.\n\n---\n\nBy [Ada](https://example.com/ada). The original is at <https://example.com/a>.\n');
  expect(indexOf({ title: 'Blog', parts: [{ title: 'Posts', pages: [{ title: 'A', url: 'https://example.com/a.md', description: 'One\nline' }] }, { title: 'Pages', pages: [] }] })).toBe('# Blog\n\n## Posts\n\n- [A](https://example.com/a.md): One line\n');
});

test('what goes with a page says where the original is, and about how long it is', () => {
  const headers = headersOf('下雨了 and it rained all day.', { url: 'https://example.com/雨', isHidden: true });
  expect(headers).toMatchObject({ Vary: 'Accept', Link: '<https://example.com/%E9%9B%A8>; rel="canonical"', 'X-Robots-Tag': 'noindex' });
  expect(Number(headers['X-Markdown-Tokens'])).toBeWithin(6, 14);
});

test('only who asks for Markdown gets it', () => {
  for (const yes of ['text/markdown', 'text/markdown, text/html, */*', 'text/html;q=0.8, text/markdown;q=0.9']) expect(wantsMarkdown(yes)).toBe(true);
  for (const no of [null, '', '*/*', 'text/html,application/xhtml+xml,*/*;q=0.8', 'text/html, text/markdown;q=0.5', 'text/markdown;q=0']) expect(wantsMarkdown(no)).toBe(false);
});

test('markup becomes the blocks it is made of', () => {
  expect(markdownOf('<h3>Head</h3> loose <b>bold <i>both</i></b><br>line<hr><ul><li>one<ul><li>two</li></ul></li><li><p>three</p></li></ul>')).toBe('### Head\n\nloose **bold *both***\\\nline\n\n---\n\n- one\n  - two\n- three');
  expect(markdownOf('<a href="https://example.com/"><img src="a.png" alt="x"><div><b>Card</b> <small>of it</small></div></a>')).toBe('[Card of it](https://example.com/)');
  expect(markdownOf('<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table><blockquote><p>q</p></blockquote><pre><code>x\n  y</code></pre>')).toBe('| a | b |\n| - | - |\n| 1 | 2 |\n\n> q\n\n```\nx\n  y\n```');
  expect(markdownOf('<p><a href="javascript:alert(1)">no</a></p><video><source src="a.mp4"></video><p><svg aria-label="Drops"><g></g></svg>')).toBe('no\n\n[Video](a.mp4)\n\nDrops');
});

test('what is struck out is written between tildes, and a tilde in the words stays one', () => {
  const t = (value: string) => ({ type: 'text' as const, value });
  const del = (...children: PhrasingContent[]) => ({ type: 'delete' as const, children });
  const p = (...children: PhrasingContent[]) => ({ type: 'paragraph' as const, children });
  const written = (node: RootContent) => write({ type: 'root', children: [node] });
  expect([
    p(t('a '), del(t('gone')), t(' b')),
    p(del(t('one '), del(t('two')), t(' three'))),
    p(t('~ about ~~this~~ and ~5')),
    p(t('这是'), del(t('旧的。')), t('新的')),
    p(del({ type: 'strong', children: [t('bold')] }, t(' and '), { type: 'inlineCode', value: 'x~y' })),
    { type: 'heading' as const, depth: 2 as const, children: [del(t('old')), t(' new')] },
    p({ type: 'link', url: 'http://a.example/~me', title: '~ home', children: [t('~me')] }),
    p(del(t(' spaced ')), del(t('a'))),
  ].map(written)).toEqual([
    'a ~~gone~~ b',
    '~~one ~~two~~ three~~',
    '\\~ about \\~\\~this\\~\\~ and \\~5',
    '这是~~旧的。~~&#x65B0;的',
    '~~**bold** and `x~y`~~',
    '## ~~old~~ new',
    '[\\~me](http://a.example/~me "~ home")',
    '~~&#x20;spaced&#x20;~~~~a~~',
  ]);
});

test('a page says about how many tokens it is', () => {
  const said = (markdown: string) => Number(headersOf(markdown)['X-Markdown-Tokens']);
  expect([said(''), said('abcd'.repeat(100)), said('雨'.repeat(100)), said('かなカナ한글'), said('雨 rain'), said('😀😀😀😀')]).toEqual([0, 100, 100, 6, 3, 1]);
});
