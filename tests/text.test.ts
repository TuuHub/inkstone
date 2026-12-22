import { describe, expect, test } from 'bun:test';
import * as Y from 'yjs';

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
    '> 引用的话\n\n---\n\n[链接](https://example.com/a) 后面',
    '![窗外](https://example.com/a.jpg "傍晚 {wide}")\n\n后面一段',
    '[!music id=1158040840]',
    '```ts\nconst a = 1;\n```',
    '```html raw\n<table><tr><td>一格</td></tr></table>\n```',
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
