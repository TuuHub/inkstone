import { describe, expect, test } from 'bun:test';
import { footnotes } from '../src/client/editor/Lint.ts';
import * as Y from 'yjs';

import { pictureIn } from '../src/client/glimpses.ts';
import { withFootnotes } from '../src/server/body.ts';
import { Texts } from '../src/server/text.ts';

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
    '| 甲    | 乙     |\n| ---- | -----: |\n| 一\\|二 | **三** |',
  ])('keeps %p', (markdown) => {
    expect(texts.toMarkdown(through(markdown).node)).toBe(markdown);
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
  const html = texts.html(through(`:::file {src="${kept}" name="雨 季.pdf" size="1200000"}\n雨季 <b>报告</b>\n:::`).node);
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
