import { describe, expect, test } from 'bun:test';
import { Fragment } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { Texts } from '../src/server/text.ts';
import { hunks, makeHunk, pieces } from '../src/shared/text/hunks.ts';
import { findPlace, makePlace } from '../src/shared/text/places.ts';

const texts = new Texts([]);
const write = (markdown: string) => {
  const doc = new Y.Doc();
  texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)));
  return doc;
};
const read = (doc: Y.Doc) => texts.read(doc);
const words = (doc: Y.Doc, part: string) => {
  let found = { from: -1, to: -1 };
  read(doc).descendants((node, pos) => { const at = node.isText ? node.text!.indexOf(part) : -1; if (at >= 0) found = { from: pos + at, to: pos + at + part.length }; });
  return found;
};
const change = (doc: Y.Doc, make: (markdown: string) => string) => { texts.difference(doc, texts.fromMarkdown(make(texts.toMarkdown(read(doc))), read(doc))); };

const TEXT = '# 不算\n\n## 海边\n\n傍晚的**海边**没有人，*风*很大。\n\n- 带伞\n- 带水\n  - 冷的水\n\n![海](https://example.com/a.jpg)\n\n最后一段。';

describe('a place in a text', () => {
  test.each(['海边没有', '风', '冷的水', '最后一段。', '傍晚'])('finds %p again', (part) => {
    const doc = write(TEXT.replace('**海边**', '海边'));
    const at = words(doc, part);
    expect(at.from).toBeGreaterThan(0);
    expect(findPlace(texts.fragment(doc), read(doc), makePlace(texts.fragment(doc), read(doc), at))).toEqual(at);
  });

  test('stays on its words while others are written around and into them', () => {
    const doc = write(TEXT);
    const place = makePlace(texts.fragment(doc), read(doc), words(doc, '没有人'));
    const now = () => { const at = findPlace(texts.fragment(doc), read(doc), place)!; return read(doc).textBetween(at.from, at.to); };
    change(doc, (markdown) => `新的开头\n\n${markdown.replace('傍晚的', '昨天傍晚的').replace('，*风*', '了，*风*')}`);
    expect(now()).toBe('没有人');
    change(doc, (markdown) => markdown.replace('没有人', '没有一个人'));
    expect(now()).toBe('没有一个人');
  });

  test('is wide as nothing, or nowhere, once its words are gone', () => {
    const doc = write(TEXT);
    const place = makePlace(texts.fragment(doc), read(doc), words(doc, '没有人'));
    const line = makePlace(texts.fragment(doc), read(doc), words(doc, '最后一段'));
    change(doc, (markdown) => markdown.replace('没有人', '').replace('\n\n最后一段。', ''));
    const at = findPlace(texts.fragment(doc), read(doc), place)!;
    expect(at.to - at.from).toBe(0);
    // Put back somewhere else, they are found by what they say.
    change(doc, (markdown) => `${markdown}\n\n这里没有人。`);
    expect(findPlace(texts.fragment(doc), read(doc), { ...place, quote: '没有人' })).toEqual(words(doc, '没有人'));
    const gone = findPlace(texts.fragment(doc), read(doc), line);
    expect(gone === null || gone.from === gone.to).toBe(true);
  });

  test('holds whole blocks and the gaps between them', () => {
    const doc = write(TEXT);
    let picture = { from: 0, to: 0 };
    read(doc).forEach((node, from) => { if (node.type.name === 'figure') picture = { from, to: from + node.nodeSize }; });
    const [around, before, first] = [picture, { from: picture.from, to: picture.from }, { from: 0, to: 0 }].map((range) => makePlace(texts.fragment(doc), read(doc), range));
    change(doc, (markdown) => `先来一句\n\n${markdown}`);
    const moved = '先来一句'.length + 2;
    const find = (place: typeof around) => findPlace(texts.fragment(doc), read(doc), place!);
    expect(find(around)).toEqual({ from: picture.from + moved, to: picture.to + moved });
    expect(find(before)).toEqual({ from: picture.from + moved, to: picture.from + moved });
    expect(find(first)).toBeTruthy();
  });
});

describe('two texts told apart', () => {
  const between = (was: string, now: string) => {
    const [before, after] = [texts.piece(was), texts.piece(now)];
    const found = hunks(before, after);
    // Taken one by one from the end, they add up to the other text.
    let whole = before;
    for (const hunk of [...found].reverse()) whole = makeHunk(whole, hunk);
    expect(whole.toJSON()).toEqual(after.toJSON());
    return found.map(({ from, to, content, inline }) => ({ was: before.textBetween(from, to, '|'), now: content.textBetween(0, content.size, '|'), inline }));
  };

  test('a word in a line is that word', () => {
    expect(between('一\n\n傍晚的海边没有人，风很大。\n\n三', '一\n\n傍晚的海边空无一人，风很大。\n\n三')).toEqual([{ was: '没有', now: '空无一', inline: true }]);
    expect(between('The quick fox jumps.', 'The slow fox jumps.')).toEqual([{ was: 'quick', now: 'slow', inline: true }]);
  });
  test('each line and block apart', () => {
    expect(between('甲乙丙丁\n\n要去掉的一段\n\n戊己庚辛', '甲乙丙丁戊\n\n戊己庚辛\n\n新来的')).toEqual([
      { was: '', now: '戊', inline: true }, { was: '要去掉的一段', now: '', inline: false }, { was: '', now: '新来的', inline: false },
    ]);
  });
  test('inside a list only the item', () => {
    expect(between('- 带伞\n- 带水\n- 带钱', '- 带伞\n- 带冰水\n- 带钱\n- 带人')).toEqual([{ was: '', now: '冰', inline: true }, { was: '', now: '带人', inline: false }]);
  });
  test('another kind of block takes the place of the old one', () => {
    expect(between('一句话', '## 一句话')).toEqual([{ was: '一句话', now: '一句话', inline: false }]);
    expect(between('甲\n\n![海](https://example.com/a.jpg)', '甲\n\n![海](https://example.com/b.jpg)').map(({ inline }) => inline)).toEqual([false]);
  });
  test('marks count', () => {
    expect(between('这是重点吗', '这是**重点**吗')).toEqual([{ was: '重点', now: '重点', inline: true }]);
  });
  test('a line written anew is shown whole, not in crumbs', () => {
    const line = (markdown: string) => texts.piece(markdown).firstChild!.content;
    expect(pieces(line('今天下雨了所以没有出门'), line('窗外的声音很轻，像谁在翻书'))).toHaveLength(1);
    expect(pieces(line('我觉得这个地方真的非常好看'), line('我觉得这个地方很好看')).filter((piece) => !piece.same)).toHaveLength(1);
    expect(pieces(Fragment.empty, line('新的'))).toEqual([{ from: 0, to: 0, newFrom: 0, newTo: 2, same: false }]);
  });
});
