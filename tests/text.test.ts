import { describe, expect, test } from 'bun:test';
import { footnotes } from '../src/client/editor/Lint.ts';
import * as Y from 'yjs';

import { picturesIn, pictureIn, usedBefore, type Glimpse } from '../src/client/glimpses.ts';
import { codeInfo, withLanguage, withName } from '#text/info.ts';
import { withFootnotes } from '#text/footnotes.ts';
import { Texts } from '#core/server/text.ts';
import { saidMaths } from '#text/maths.ts';

const texts = new Texts([]);
const blank = () => texts.read(new Y.Doc());
const through = (markdown: string) => {
  const doc = new Y.Doc();
  texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)));
  return { doc, node: texts.read(doc) };
};

describe('Markdown through Yjs and back', () => {
  test.each([
    '## 标题\n\n正文里有**重点：**后面不空格，*强调*和`代码`。',
    '- 一\n- 二\n  - 二之一\n\n1. 甲\n2. 乙',
    '有<u>下划线</u>，也有<mark>高亮，**加粗**的</mark>，`<u>`是代码，==这个==不是',
    '> 引用的话\n\n---\n\n[链接](https://example.com/a) 后面',
    '![窗外](https://example.com/a.jpg "傍晚 {wide}")\n\n后面一段',
    '![海](https://example.com/a.jpg "摄影：[Ada](https://example.com/ada?a=1&b=2) / [Unsplash](https://unsplash.com/)")',
    '[!music id=1158040840]',
    '[!mood id="a_b" title=*]\n\n甲[^1]，*乙*[^2]\n\n[^1]: 注一\n\n[^2]: 注*二*',
    '```ts\nconst a = 1;\n```',
    '```html raw\n<script>1</script>\n```',
    '![海](https://example.com/a.jpg "傍晚 {wide link=https://example.com/b?a=1}")',
    ':::gallery\n![窗\\]外](https://example.com/a.jpg)\n![](<https://example.com/b (1).jpg>)\n\n**七年**转瞬即逝。\n:::',
    ':::video {src="https://example.com/a.mp4" poster="https://example.com/a.jpg" loop}\n海边\n:::',
    ':::audio {src="https://example.com/a.mp3"}\n雨声\n:::',
    ':::file {src="https://example.com/a.pdf" name="雨 季.pdf" size="1200000"}\n雨季报告\n:::',
    ':::bookmark {url="https://example.com/" title="说 &quot;你好&quot;" site="例子"}\n:::',
    ':::embed {src="https://example.com/frame?id=1&amp;b=2" title="一格" maxwidth="400" height="300"}\n:::',
    ':::callout 💡 {color="blue"}\n记得[带伞](https://example.com/)\n:::',
    ':::toggle 展开看看\n第一段\n\n- 甲\n- 乙\n\n:::callout 📌\n里面的\n:::\n:::',
    ':::button {href="https://example.com/"}\n去看看\n:::',
    ':::center\n甲 **乙**\n:::\n\n:::right\n## 标题\n:::',
    '> :::center\n> 引\n> :::\n>\n> 后',
    '- 一\n\n  :::center\n  二\n  :::\n- 三',
    ':::toggle 看\n:::center\n甲\n:::\n:::',
    '- 一\n  :::toggle 看\n  二\n  :::\n- 三',
    '| 甲    | 乙     |\n| ---- | -----: |\n| 一\\|二 | **三** |',
  ])('keeps %p', (markdown) => {
    expect(texts.toMarkdown(through(markdown).node)).toBe(markdown);
  });

  test('where lines stand, as far as Markdown lets it', () => {
    const { node } = through(':::center\na\n\n## b\n\n- c\n:::\n\nd');
    expect(texts.html(node)).toBe('<p style="text-align:center">a</p><h2 style="text-align:center">b</h2><ul><li><p>c</p></li></ul><p>d</p>');
    // One is written for each, so that a change to one leaves the others alone.
    expect(texts.toMarkdown(node)).toBe(':::center\na\n:::\n\n:::center\n## b\n:::\n\n- c\n\nd');
    // Beside the mark of a list and in a table there is no place to say it.
    const middle = { type: 'paragraph', attrs: { align: 'center' }, content: [{ type: 'text', text: 'x' }] };
    const of = (...content: object[]) => texts.toMarkdown(texts.schema.nodeFromJSON({ type: 'doc', content }));
    expect(of({ type: 'bulletList', content: [{ type: 'listItem', content: [middle] }] })).toBe('- x');
    expect(of({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content: [middle] }] }] })).not.toContain(':::');
  });

  test('writes HTML a reader can be given', () => {
    const { node } = through('## 标题\n\n**重点：**后面 <b>不是标签</b>\n\n![窗外](https://example.com/a.jpg "傍晚")\n\n```html raw\n<video src="a.mp4"></video>\n```');
    const html = texts.html(node);
    expect(html).toContain('<h2>标题</h2>');
    expect(html).toContain('<strong>重点：</strong>');
    expect(html).toContain('<figcaption>傍晚</figcaption>');
    expect(html).toContain('<video src="a.mp4"></video>');
  });
});

test('an empty line inside a paragraph does not end it', () => {
  const says = (text: string) => ({ type: 'paragraph', content: text.split('\n').flatMap((line, index) => [...(index ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : [])]) });
  const item = (text: string) => ({ type: 'bulletList', content: [{ type: 'listItem', content: [says(text)] }] });
  // As the form writes a field of several lines, too.
  for (const block of [says('雨\n\n停了'), says('a\n\n\nb'), item('a\nb'), item('a\n\nb'), says('[!book title=Rain note="One.\n\n- Two."]'), says('[!book note="C:\\new\nand more"]')]) {
    const node = texts.schema.nodeFromJSON({ type: 'doc', content: [block] });
    expect(through(texts.toMarkdown(node)).node.toJSON()).toEqual(node.toJSON());
  }
  expect(texts.toMarkdown(texts.schema.nodeFromJSON({ type: 'doc', content: [says('[!book note="One.\nTwo."]')] }))).toBe('[!book note="One.\nTwo."]');
});

test('blocks of more than text go out as markup that needs no script', () => {
  const { node } = through(':::gallery\n![a](https://example.com/1.jpg)\n![b](https://example.com/2.jpg)\n![c](https://example.com/3.jpg)\n![d](https://example.com/4.jpg)\n\n图注\n:::\n\n:::video {src="https://example.com/a.mp4" loop}\n:::\n\n:::toggle 标题\n里面\n:::\n\n| 甲 | 乙 |\n| --- | ---: |\n| 一 | 二 |');
  const html = texts.html(node);
  // Four pictures are two and two, not three and one.
  expect(html.match(/kg-gallery-row/gu)).toHaveLength(2);
  expect(html).toContain('<figcaption>图注</figcaption>');
  expect(html).toMatch(/<video src="https:\/\/example\.com\/a\.mp4"[^>]* loop="" autoplay="" muted="">/u);
  expect(html).toContain('<summary class="kg-toggle-heading"><span class="kg-toggle-heading-text">标题</span></summary><div class="kg-toggle-content"><p>里面</p></div>');
  expect(html).toContain('<table><tbody><tr><th>甲</th><th style="text-align:right">乙</th></tr><tr><td>一</td><td style="text-align:right">二</td></tr></tbody></table>');
});

test('a file goes out as a link that says what it is and keeps its name', () => {
  const kept = `https://ink.example/media/${'a'.repeat(32)}.pdf`;
  const html = texts.html(through(`:::file {src="${kept}" name="雨 季.pdf" size="1200000"}\n雨季 &lt;b&gt;报告&lt;/b&gt;\n:::`).node);
  expect(html).toContain(`href="${kept}?name=${encodeURIComponent('雨 季.pdf')}" download="雨 季.pdf"`);
  expect(html).toContain('<div class="kg-file-card-title">雨季 &lt;b&gt;报告&lt;/b&gt;</div>');
  expect(html).toContain('PDF · 1.2 MB');
  // One that lies elsewhere is asked for as it was given, and named after its address.
  expect(texts.html(through(':::file {src="https://example.com/a%20b.docx?v=2"}\n:::').node)).toMatch(/href="https:\/\/example\.com\/a%20b\.docx\?v=2" download="a b\.docx".*>DOCX</u);
});

test('an agent\'s edit keeps the sizes of pictures it did not touch', () => {
  const { doc } = through(':::gallery\n![](https://example.com/1.jpg)\n![](https://example.com/2.jpg)\n:::');
  const json = texts.read(doc).toJSON();
  json.content[0].attrs.pictures[0].w = 40;
  json.content[0].attrs.pictures[0].h = 30;
  const node = texts.fromMarkdown(':::gallery\n![窗](https://example.com/1.jpg)\n:::', texts.schema.nodeFromJSON(json));
  expect(node.firstChild!.attrs.pictures).toEqual([{ src: 'https://example.com/1.jpg', alt: '窗', w: 40, h: 30 }]);
});

test('an edit of one paragraph leaves the others as they are', () => {
  const { doc, node } = through('第一段\n\n第二段\n\n第三段');
  // Someone else types in the third paragraph at the same time.
  const other = new Y.Doc();
  Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
  const third = other.getXmlFragment('default').get(2) as Y.XmlElement;
  (third.get(0) as Y.XmlText).insert(3, '，接着写');

  const change = texts.difference(doc, texts.fromMarkdown(texts.toMarkdown(node).replace('第二段', '改过的第二段'), node))!;
  expect(change.length).toBeLessThan(120);
  Y.applyUpdate(other, change);
  expect(texts.toMarkdown(texts.read(other))).toBe('第一段\n\n改过的第二段\n\n第三段，接着写');
});

test('writing what is already there changes nothing', () => {
  const { doc, node } = through('一段\n\n二段');
  expect(texts.difference(doc, texts.fromMarkdown(texts.toMarkdown(node), node))).toBeNull();
  expect(texts.toMarkdown(blank())).toBe('');
});

test('a text goes out without the empty lines it was left with', () => {
  const node = texts.fromMarkdown('一段', blank());
  const json = node.toJSON();
  json.content.push({ type: 'paragraph' }, { type: 'paragraph' });
  expect(texts.html(texts.schema.nodeFromJSON(json))).toBe('<p>一段</p>');
});

test('footnotes become links to notes at the end, and code keeps its marks', () => {
  const html = withFootnotes('<p>甲[^a]，乙[^b]，又甲[^a]</p><pre><code>x[^a]</code></pre><p>[^b]: 乙的</p><p>[^a]: 甲的</p>');
  expect(html).toContain('甲<sup><a href="#fn1" id="ref1">1</a></sup>，乙<sup><a href="#fn2" id="ref2">2</a></sup>，又甲<sup><a href="#fn1">1</a></sup>');
  expect(html).toContain('<code>x[^a]</code>');
  expect(html).toContain('<ol class="notes"><li id="fn1">甲的 ');
});

test('footnotes written line under line are notes of their own', () => {
  const { node } = through('甲[^1]乙[^2]\n\n[^1]: 注一\n[^2]: 注二');
  expect(texts.toMarkdown(node)).toBe('甲[^1]乙[^2]\n\n[^1]: 注一\n\n[^2]: 注二');
});

test('marks are not part of what a text says', () => {
  const { node } = through('[!mood id=12]\n\n正文从这里开始[^1]\n\n[^1]: 注');
  expect(texts.opening(node)).toBe('正文从这里开始');
  expect(texts.words(through('[!mood id=12]\n\n四个字啊').node)).toBe(4);
  expect(texts.opening(through('第一句。\n\n第二句。\n\nThird one.\n\nFourth.').node)).toBe('第一句。第二句。Third one. Fourth.');
});

test('a formula is said in the first lines too, in plain signs', () => {
  expect(texts.opening(through('直径为 $d$ 的球，$mg = \\tfrac{1}{2} \\rho_a C_d A v^2$。得\n\n$$\nv = \\sqrt{2gh}\n$$\n\n取 $d = 2$ 毫米。').node)).toBe('直径为 d 的球，mg = 1/2 ρₐ C_d A v²。得 v = √(2gh) 取 d = 2 毫米。');
  for (const [tex, said] of [['O(n^2 \\log n)', 'O(n² log n)'], ['x_{i+1} = x_i', 'xᵢ₊₁ = xᵢ'], ['d_{\\text{model}}', 'd_model'], ['\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)', '(QK^T/√dₖ)'], ['90^\\circ', '90°'], ['\\{a\\} \\subset \\mathbb{R}^n', '{a} ⊂ Rⁿ'], ['\\begin{matrix}1&2\\end{matrix}', '…'], ['\\unknown{x}', '…']]) expect(saidMaths(tex!)).toBe(said!);
});

test('footnotes are numbered by where they are first used, once there is a note', () => {
  const { node } = through('甲[^b]乙[^a]，又[^b]，没有[^c]\n\n[^a]: 一\n\n[^b]: 二');
  expect(footnotes(node).marks.map(({ label, number }) => [label, number])).toEqual([[false, 1], [false, 2], [false, 1], [false, undefined], [true, 2], [true, 1]]);
});

test('a list shows the first picture of a text, one inside kept markup too', () => {
  expect(pictureIn(through('没有图').node)).toBe('');
  expect(pictureIn(through('先写字\n\n![甲](https://example.com/a.jpg)\n\n![乙](https://example.com/b.jpg)').node)).toBe('https://example.com/a.jpg');
  expect(pictureIn(through('```html raw\n<div class="gallery"><img width="9" src="https://example.com/c.jpg?a=1&amp;b=2"></div>\n```').node)).toBe('https://example.com/c.jpg?a=1&b=2');
});

test('what other places write in Markdown reads as blocks', () => {
  const read = (markdown: string) => texts.fromMarkdown(markdown, blank());
  const said = (markdown: string) => read(markdown).toString();
  // A picture in a line, and the line in italics under one.
  expect(said('前 ![](https://e.com/a.png)\n*图注*\n\n后')).toBe('doc(paragraph("前"), figure("图注"), paragraph("后"))');
  expect(said('- ![](https://e.com/a.png)\n- b')).toBe('doc(bulletList(listItem(paragraph, figure), listItem(paragraph("b"))))');
  expect(said('- [ ] a\n  - [x] b\n- [x] c')).toBe('doc(taskList(taskItem(paragraph("a"), taskList(taskItem(paragraph("b")))), taskItem(paragraph("c"))))');
  expect(said('> [!TIP]\n> a\n>\n> b')).toBe('doc(callout("a", hardBreak, "b"))');
  expect(said('> [!warning] 小心\n> a')).toBe('doc(callout(bold("小心"), hardBreak, "a"))');
  expect(said('<details>\n<summary>x</summary>\n\n- a\n\n</details>\n\nb')).toBe('doc(toggle(bulletList(listItem(paragraph("a")))), paragraph("b"))');
  expect(said('a<br>b <kbd>K</kbd> Array<string> `<details>` <!-- c -->')).toBe('doc(paragraph("a", hardBreak, "b K Array<string> ", code("<details>"), " "))');
  // Markup waits for a browser to read it, whole.
  expect(read('<figure><img src="https://e.com/a.png"></figure>\n\na').firstChild!.attrs.html).toBe('<figure><img src="https://e.com/a.png"></figure>');
  for (const markdown of ['- ![](https://e.com/a.png)\n- b', '- [ ] ![](https://e.com/a.png)', '- [ ] a\n  - [x] b\n- [x] c']) expect(texts.toMarkdown(read(markdown))).toBe(markdown);
});

test('a long text takes no longer for each paragraph than a short one, and a table is not blown up', () => {
  const took = (markdown: string) => { const began = performance.now(); texts.fromMarkdown(markdown, blank()); return performance.now() - began; };
  took('Word\n\n'.repeat(500));
  // It took fifty times as long as this before.
  expect(took('Word\n\n'.repeat(12_000))).toBeLessThan(2500);
  const wide = `|${'a|'.repeat(1000)}\n|${'-|'.repeat(1000)}\n${'|a|b\n'.repeat(500)}`;
  expect(texts.fromMarkdown(wide, blank()).nodeSize).toBeLessThan(20_000);
  // What comes next to a paragraph is still found.
  expect(texts.fromMarkdown('a\n- [ ] b\n\nc\n:::callout\nd\n:::\n\ne\n\n| f | g |\n| - | - |\n| h | i |', blank()).toString()).toBe('doc(paragraph("a"), taskList(taskItem(paragraph("b"))), paragraph("c"), callout("d"), paragraph("e"), table(tableRow(tableHeader(paragraph("f")), tableHeader(paragraph("g"))), tableRow(tableCell(paragraph("h")), tableCell(paragraph("i")))))');
});

test('code inside bold or a link is read as one of the two', () => {
  const said = (markdown: string) => texts.toMarkdown(texts.fromMarkdown(markdown, blank()));
  expect(said('**`a`** and *b `c`*')).toBe('`a` and *b* `c`');
  expect(said('- **[`a`](https://e.com)**')).toBe('- [**a**](https://e.com)');
});

test('a list of things to do goes out the way themes know it', () => {
  expect(texts.html(texts.fromMarkdown('- [x] a', blank()))).toBe('<ul class="contains-task-list" data-type="taskList"><li class="task-list-item" data-type="taskItem" data-checked="true"><input type="checkbox" disabled="" checked=""/><div><p>a</p></div></li></ul>');
});

/** What was said, with the marks on it. */
const said = (node: ReturnType<typeof texts.piece>) => {
  const parts: string[] = [];
  node.descendants((child) => {
    parts.push(child.isText ? `${child.text}${child.marks.map((mark) => `|${mark.type.name}`).join('')}` : `<${child.type.name}>`);
  });
  return parts;
};
const line = (text: string, ...marks: object[]) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const [bold, italic, strike] = ['bold', 'italic', 'strike'].map((type) => ({ type }));
const link = { type: 'link', attrs: { href: 'https://example.com/' } };

test.each([
  ...['# not a heading', '## x', '#', '- not a list', '+ x', '-', '---', '=', '1. not a list', '2026. x', '12) x', '|---|'].map((text) => [text, [line(text)]] as const),
  ['a rule under a line', [line('a'), { type: 'hardBreak' }, line('---')]],
  ['a table under a line', [line('a | b'), { type: 'hardBreak' }, line('--- | ---')]],
  ['formulas that are none', [line('$x$ and $y$ and $5')]],
  ['a link whose words look like one', [line('see '), line('[a](b) and [@key]', link)]],
  ['a note before a bracket', [line('so [^1](as said)')]],
  ['an address', [line('files at C:\\a_b')]],
  ['italics between a sign and a letter', [line('（注）', italic!), line('后面')]],
  ['bold between a sign and a letter', [line('it'), line('"so"', bold!), line('far')]],
  ['struck out between a sign and a letter', [line('a'), line('(b)', strike!), line('c')]],
  ['bold right after italics', [line('a -', italic!), line('[b]', bold!)]],
] as const)('words that look like Markdown stay words: %s', (_name, content) => {
  for (const type of ['paragraph', 'blockquote', 'bulletList']) {
    const paragraph = { type: 'paragraph', content: [...content] };
    const block = type === 'paragraph' ? paragraph : { type, content: [type === 'blockquote' ? paragraph : { type: 'listItem', content: [paragraph] }] };
    const node = texts.schema.nodeFromJSON({ type: 'doc', content: [block] });
    expect(said(texts.piece(texts.toMarkdown(node)))).toEqual(said(node));
  }
});

test('an address with no link on it keeps its letters', () => {
  for (const text of ['see https://example.com/a_b_c?x=*y* now', 'www.example.com/_a_', 'write to john_smith@example.com']) {
    const node = texts.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: [line(text)] }] });
    expect(texts.toMarkdown(node)).toBe(text);
    expect(texts.piece(text).textContent).toBe(text);
  }
});

test('code that holds a fence stays in one block', () => {
  const node = texts.schema.nodeFromJSON({ type: 'doc', content: [
    { type: 'codeBlock', attrs: { language: 'md' }, content: [line('```js\n1\n```\n````')] },
    { type: 'htmlBlock', attrs: { html: '<pre>\n```\n</pre>' } },
  ] });
  expect(texts.toMarkdown(node)).toStartWith('`````md\n');
  expect(texts.piece(texts.toMarkdown(node)).toJSON()).toEqual(node.toJSON());
});

test('tags for bold, italics and code are read, also one inside another', () => {
  expect(said(texts.piece('<b>a</b> <em>b *c*</em> <del>d</del> <code>&lt;p&gt;</code> <T>'))).toEqual(['<paragraph>', 'a|bold', ' ', 'b c|italic', ' ', 'd|strike', ' ', '<p>|code', ' <T>']);
  // A title is words alone.
  expect(texts.piece(':::button {href="https://example.com/"}\nGo **on**\n:::').firstChild!.textContent).toBe('Go on');
});

test('a picture that is a link leads there', () => {
  const node = texts.piece('[![雨](https://example.com/a.png "下雨")](https://example.com/b)');
  expect(node.firstChild!.attrs).toMatchObject({ src: 'https://example.com/a.png', alt: '雨', href: 'https://example.com/b' });
  expect(node.textContent).toBe('下雨');
  expect(texts.html(node)).toContain('<a href="https://example.com/b"><img src="https://example.com/a.png"');
});

describe('what stands after the three marks of code', () => {
  test.each([
    ['js', 'js', ''], ['', '', ''], ['c++', 'c++', ''], ['text', '', ''],
    ['js title="src/a b.js" {1,3}', 'js', 'src/a b.js'],
    ["ts {1} filename='a.ts'", 'ts', 'a.ts'],
    ['go {linenos=true, title="main.go"}', 'go', 'main.go'],
    ['js{1,3}', 'js', ''],
    ['js [vite.config.js]', 'js', 'vite.config.js'],
    ['ts:src/a.ts', 'ts', 'src/a.ts'],
    ['title="notes"', '', 'notes'],
  ])('%s', (said, language, name) => {
    expect(codeInfo(said)).toEqual({ language, name });
    // The name can be changed and taken away, and nothing else goes with it.
    expect(codeInfo(withName(said, 'b "1".js'))).toEqual({ language, name: "b '1'.js" });
    expect(codeInfo(withName(said, ''))).toEqual({ language, name: '' });
    expect(codeInfo(withLanguage(said, 'rust'))).toEqual({ language: 'rust', name });
    expect(codeInfo(withLanguage(said, null))).toEqual({ language: '', name });
  });

  test('the rest stays', () => {
    expect(withName('js {1,3} showLineNumbers', 'a.js')).toBe('js {1,3} showLineNumbers title="a.js"');
    expect(withName('go {linenos=true, title="main.go"}', 'b.go')).toBe('go {linenos=true, title="b.go"}');
    expect(withName(null, '')).toBe(null);
  });

  test('a site gets the name over the code, and the language alone', () => {
    const markdown = '```js title="src/a.js" {1}\nlet a\n```';
    const { node } = through(markdown);
    expect(texts.html(node)).toBe('<figure class="kg-card kg-code-card"><figcaption>src/a.js</figcaption><pre><code class="language-js">let a</code></pre></figure>');
    expect(texts.toMarkdown(node)).toBe(markdown);
  });

});

test('a long text with no address in it is written at once', () => {
  const node = texts.schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content: [line('a'.repeat(200_000))] }] });
  const from = performance.now();
  texts.toMarkdown(node);
  expect(performance.now() - from).toBeLessThan(1000);
});

test('pictures used before: each once, the last first, with what any place says of them', () => {
  const seen = (markdown: string): Glimpse => ({ rev: 1, opening: '', picture: '', words: 0, pictures: picturesIn(texts.piece(markdown)) });
  const post = (id: string, updatedAt: string, more = {}) => ({ id, title: id, lang: 'en', langs: [], shareImage: '', shareImageAlt: '', updatedAt, ...more }) as unknown as Parameters<typeof usedBefore>[0][number];
  const found = usedBefore(
    [post('old', '2026-01-01'), post('new', '2026-02-01', { langs: ['zh'], shareImage: 'https://example.com/a.png' })],
    {
      old: seen('![](https://example.com/b.png)\n\n![rain](https://example.com/a.png)\n\n:::gallery\n![c](https://example.com/c.png)\n![d](https://example.com/d.png)\n:::'),
      'new:zh': seen('![](https://images.unsplash.com/photo-1)\n\n![雨](https://example.com/e.png)'),
    },
  );
  expect(found.map(({ src, alt, title }) => [src.at(-5), alt, title])).toEqual([['a', 'rain', 'new'], ['e', '雨', 'new'], ['b', '', 'old'], ['c', 'c', 'old'], ['d', 'd', 'old']]);
});

test('a picture in a gallery has a caption of its own', () => {
  const written = ':::gallery\n![a](https://example.com/1.jpg "Before “it”")\n![b](https://example.com/2.jpg)\n\nFor both\n:::';
  const { node } = through(written);
  const [first, second] = node.child(0).attrs.pictures as { said?: string }[];
  expect([first!.said, Object.hasOwn(second!, 'said'), node.child(0).textContent]).toEqual(['Before “it”', false, 'For both']);
  expect(texts.toMarkdown(node)).toBe(written);
  const html = texts.html(node);
  expect(html).toContain('<p class="kg-gallery-caption">Before “it”</p></div>');
  // The one for all of them is the only figcaption, which is where a number goes.
  expect(html.match(/<figcaption>/gu)).toHaveLength(1);
});

test('waves that say from and to strike nothing out', () => {
  const html = (markdown: string) => texts.html(through(markdown).node);
  for (const words of ['大概 3~5 天，7~9 元', '周一~周五，9:00~18:00', '好呀~今天~见', 'H~2~O']) expect(html(words)).toBe(`<p>${words}</p>`);
  expect(html('~gone~ and ~~gone~~, （~没了~）')).toBe('<p><s>gone</s> and <s>gone</s>, （<s>没了</s>）</p>');
  expect(html('3~~5~~7')).toBe('<p>3<s>5</s>7</p>');
});

test('letters written by their name in HTML are those letters', () => {
  const said = (markdown: string) => through(markdown).node.textContent;
  expect(said('&emsp;&emsp;缩进 &copy; 2026&nbsp;&mdash; &rarr; &#8364;')).toBe('\u2003\u2003缩进 © 2026\u00a0— → €');
  // Not in code, not when it is spelled out, and not what nobody knows.
  expect(said('`&nbsp;` &amp;nbsp; &nothing; &constructor;')).toBe('&nbsp; &nbsp; &nothing; &constructor;');
  expect(texts.toMarkdown(through('&amp;nbsp;').node)).toBe('&amp;nbsp;');
});

test('a paragraph set in with wide spaces stays set in', () => {
  const written = '一\n\n　　第二段\n\n\u00a0\u00a0第三段';
  const { node } = through(written);
  expect(texts.toMarkdown(node)).toBe(written);
  expect(texts.inBlocks(node)).toEqual(['一', '　　第二段', '\u00a0\u00a0第三段']);
});

test('marks that nothing closes do not hold everybody up', () => {
  for (const words of ['*a ', '_a ', '**a ', '~a ', '~~a ', '<b>a ', '<u>a ', '\\(a ', '[[a ']) {
    const text = words.repeat(30_000 / words.length);
    const from = performance.now();
    const { node } = through(text);
    expect(performance.now() - from).toBeLessThan(2500);
    expect(node.textContent.match(/a/gu)).toHaveLength(text.match(/a/gu)!.length);
  }
  // And the next text is read as ever, as is what comes far into a long line.
  expect(texts.html(through(`${'a '.repeat(3000)}*b* **c** $x^2$`).node)).toMatch(/<em>b<\/em> <strong>c<\/strong> <span class="math">/u);
}, 30_000);

test('spaces before a footnote belong to its marker', () => {
  expect(withFootnotes('<p>[^a]: unfinished<p>Next</p>')).toBe('<p>[^a]: unfinished<p>Next</p>');
  expect(withFootnotes('<p>Rain[^a]</p><p>[^a]:    More</p>')).toContain('<li id="fn1">More ');
});

test('footnotes leave unfinished code alone and do not join adjacent markers', () => {
  const text = withFootnotes('<p>[^a]: Rain</p><p>[^b]: Snow</p>[^b][^a][^b]<pre><code>[^a]</code>[^b]</pre><code>[^a]');
  expect(text).toContain('<li id="fn1">Snow ');
  expect(text).toContain('<li id="fn2">Rain ');
  expect(text.match(/id="ref1"/gu)).toHaveLength(1);
  expect(text).toContain('<pre><code>[^a]</code>[^b]</pre><code>[^a]');
});
