import { expect, test } from 'bun:test';
import { Node } from '@tiptap/core';
import * as Y from 'yjs';

import { cardStyles, findProblems, songRule, Texts, told } from '../src/index.ts';
import { findPlace, makePlace, readShared, textIn, writeShared } from '../src/yjs.ts';

const texts = new Texts();

test('Markdown becomes HTML that needs nothing else', () => {
  const html = texts.html(texts.fromMarkdown('## Rain\n\nIt **rained**[^1], and $e^{i\\pi} = -1$.\n\n> [!tip] Take an umbrella\n\n[^1]: All day.'));
  expect(html).toContain('<h2>Rain</h2><p>It <strong>rained</strong><sup><a href="#fn1" id="ref1">1</a></sup>, and <span class="math"><math>');
  expect(html).toContain('<div class="kg-card kg-callout-card kg-callout-card-green">');
  expect(html).toEndWith('<ol class="notes"><li id="fn1">All day. <a href="#ref1" aria-label="↑">↑</a></li></ol>');
  expect(cardStyles(html)).toContain('.kg-callout-card{');
  expect(cardStyles(html)).not.toContain('.kg-gallery-card');
});

test('a mark goes out as its letters, whatever was put on them', () => {
  const html = (markdown: string) => texts.html(texts.fromMarkdown(markdown));
  const link = '[7](https://example.com/7)';
  expect(html(`[!entry id=${link}]`)).toBe('<p>[!entry id=7]</p>');
  expect(html(`- one\n\n  **[!entry** id=${link}]`)).toContain('<p>[!entry id=7]</p>');
  // Among other words, and as an example of itself, it is not one.
  expect(html(`See [!entry id=${link}]`)).toContain('<a href="https://example.com/7">7</a>');
  expect(html('`[!entry id=7]`')).toBe('<p><code>[!entry id=7]</code></p>');
});

test('JSON is the text itself', () => {
  const doc = texts.fromMarkdown('甲**乙：**丙\n\n- [ ] 带伞');
  expect(texts.fromJSON(doc.toJSON()).eq(doc)).toBe(true);
  expect(texts.toMarkdown(doc)).toBe('甲**乙：**丙\n\n- [ ] 带伞');
  expect(texts.words(doc)).toBe(5);
  expect(texts.blank().childCount).toBe(1);
});

test('what Markdown cannot say survives a change somewhere else', () => {
  const doc = texts.fromJSON({ type: 'doc', content: [
    { type: 'figure', attrs: { src: 'sea.jpg', alt: '', w: 800, h: 600 } }, { type: 'paragraph', content: [{ type: 'text', text: 'one' }] },
  ] });
  const next = texts.fromMarkdown(texts.toMarkdown(doc).replace('one', 'two'), doc);
  expect(next.firstChild!.attrs).toMatchObject({ w: 800, h: 600 });
  expect(next.lastChild!.textContent).toBe('two');
});

test('headings and figures are counted in the language of the text', () => {
  const doc = texts.fromMarkdown('## 起因 {#sec:why}\n\n![](sea.jpg "海 {#fig:sea}")\n\n### 雨\n\n见[@fig:sea]和[@sec:why]。');
  const html = texts.html(doc, { lang: 'zh', numbering: 'sections' });
  expect(html).toMatch(/<h2 id="sec:why"><span data-number>1\s<\/span>起因<\/h2>/u);
  expect(html).toMatch(/<h3><span data-number>1\.1\s<\/span>雨<\/h3>/u);
  expect(html).toContain('<strong data-number>图 1</strong>');
  expect(html).toContain('第 1 节');
  expect(texts.html(doc)).not.toContain('data-number>1');
});

test('what is wrong is said in words that can be said in another language', () => {
  const doc = texts.fromMarkdown('a[^2]\n\n[!mood id=x]\n\n$\\frac{$');
  expect(findProblems(doc).map(({ note }) => told(note))).toContain('[^2] has no note');
  expect(findProblems(doc).map(({ note }) => told(note))).toContain('No mark called mood');
  const mine = findProblems(doc, { ...songRule(), mood: { kind: 'block', attributes: { id: { pattern: '^\\d+$' } } } });
  expect(mine.map(({ note }) => note)).toContainEqual({ say: '{key} cannot be “{value}”', with: { key: 'id', value: 'x' } });
});

test('what is only true of one site is handed over', () => {
  const Poem = Node.create({ name: 'poem', group: 'block', content: 'text*', renderHTML: () => ['blockquote', { class: 'poem' }, 0] });
  const mine = new Texts({
    more: [Poem], songs: [{ key: 'tape', label: 'Tapes', address: /^https:\/\/tapes\.example\/(\d+)/u }],
    files: { link: (src, name) => `${src}?as=${name}` },
  });
  expect(mine.html(mine.fromJSON({ type: 'doc', content: [{ type: 'poem', content: [{ type: 'text', text: 'rain' }] }] }))).toBe('<blockquote class="poem">rain</blockquote>');
  expect(mine.fromMarkdown('[!music tape=7]').firstChild!.attrs).toEqual({ id: '7', source: 'tape' });
  expect(mine.html(mine.fromMarkdown(':::file {src="/a.pdf" name="rain.pdf"}\n:::'))).toContain('href="/a.pdf?as=rain.pdf"');
});

test('a shared text changes where it differs and nowhere else', () => {
  const doc = new Y.Doc();
  const shared = textIn(doc);
  expect(writeShared(shared, texts.fromMarkdown('It rained in spring.\n\nThen it stopped.'))).not.toBeNull();
  const place = makePlace(shared, readShared(shared, texts.schema), { from: 14, to: 20 });
  const before = readShared(shared, texts.schema);
  expect(before.textBetween(14, 20)).toBe('spring');
  const update = writeShared(shared, texts.fromMarkdown('In the north it rained in spring.\n\nThen it stopped.', before));
  expect(update).not.toBeNull();
  const now = readShared(shared, texts.schema);
  const { from, to } = findPlace(shared, now, place)!;
  expect(now.textBetween(from, to)).toBe('spring');
  expect(writeShared(shared, now)).toBeNull();
});
