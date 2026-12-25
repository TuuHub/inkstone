import { expect, test } from 'bun:test';

import { getSchema } from '@tiptap/core';

import { plain, saidIn } from '#core/shared/find.ts';
import { bareNodes } from '#core/shared/text/nodes.ts';
import { aroundOf, hitOf, readied, type Searched } from '../src/client/search.ts';

const post = (over: Partial<Omit<Searched, 'texts'>> & { text?: string } = {}) => {
  const texts = new Map([['a:content:en', over.text ?? '']]);
  return [readied({ names: over.names ?? '', about: over.about ?? '', texts }), texts] as const;
};
const hit = (query: string, over: Parameters<typeof post>[0]) => hitOf(query, ...post(over));

test('a title is found by its words in any order', () => {
  const names = 'Tomato Beef Stew for a Cold Evening tomato-beef';
  expect(hit('tomato', { names })?.rank).toBe(6);
  expect(hit('cold  evening', { names })?.rank).toBe(5);
  expect(hit('stew tomato', { names })).toEqual({ named: true, rank: 4 });
  expect(hit('stew rice', { names })).toBeNull();
  expect(hit(' ', { names })).toBeNull();
});

test('accents and wide letters make no difference', () => {
  expect(hit('cafe', { names: 'Un Café à Paris' })?.named).toBe(true);
  expect(hit('CAFÉ', { names: 'cafe' })?.named).toBe(true);
  expect(hit('abc', { names: 'ＡＢＣ' })?.named).toBe(true);
  // Every letter keeps its place.
  for (const text of ['Café ﬁ İstanbul ẞ 한글 が 雨']) expect(plain(text)).toHaveLength(text.length);
});

test('simplified and traditional characters find each other', () => {
  const traditional = { names: '尋覓', text: '波浪都從花蓮來，後來頭髮乾了，裏面和裡面都著了涼。' };
  const simple = { names: '寻觅', text: '波浪都从花莲来，后来头发干了，里面和里面都着了凉。' };
  for (const query of ['尋覓', '寻觅']) for (const over of [traditional, simple]) expect(hit(query, over)?.rank).toBe(6);
  for (const query of ['都从花莲', '都從花蓮', '头发干了', '頭髮乾了', '里面', '裏面', '裡面', '着了凉', '著了涼']) for (const over of [traditional, simple]) expect(hit(query, over)?.text).toBeDefined();
  // Shown as it is written there.
  expect(hit('头发', traditional)?.text?.words).toBe('頭髮');
  expect(hit('寻找', traditional)).toBeNull();
  // Not every two that look alike are one.
  expect(hit('好像', { text: '好多大象' })).toBeNull();
});

test('curly quotes are found with straight ones', () => {
  expect(hit("it's \"fine\"", { text: 'She said it’s “fine” now' })?.text?.words).toBe('it’s “fine”');
});

test('the mark of a note is not in what a text says, unless it is code', () => {
  const schema = getSchema(bareNodes([]));
  const line = (type: string, text: string) => ({ type, content: [{ type: 'text', text }] });
  const doc = schema.nodeFromJSON({ type: 'doc', content: [line('paragraph', '那是人生[^1]奥利奥时期。'), line('codeBlock', 's/[^a]//'), line('paragraph', '[^1]: 夹心的部分')] });
  expect(saidIn(doc)).toBe('那是人生奥利奥时期。 s/[^a]// 夹心的部分');
});

test('a text is found by its words, with the title helping', () => {
  const over = { names: 'Stew', about: 'cooking winter', text: 'Cook half of the tomatoes at the start and the other half late.' };
  expect(hit('other half', over)?.text).toEqual({ body: 'a:content:en', words: 'other half', around: '…start and the other half late.' });
  expect(hit('half stew late', over)?.text?.words).toBe('half');
  expect(hit('winter', over)).toEqual({ named: false, rank: 3 });
  expect(hit('o', over)).toBeNull();
  expect(hit('雨', { names: '出门', text: '早上下了一场雨。' })?.text?.words).toBe('雨');
  // Written as it is in the text, and not as it was typed.
  expect(hit('cook half', over)?.text?.words).toBe('Cook half');
});

test('what is around a find has no half words', () => {
  const text = 'Whether it tastes of anything depends on the tomatoes, and those of December are not like those of August at all.';
  expect(aroundOf(text, text.indexOf('tomatoes'), 8)).toBe('…depends on the tomatoes, and those of December are not like those of…');
  const words = '早上下了一场雨，到中午才停，我们把伞收起来，沿着河走到了桥的另一头，又回来。';
  expect(aroundOf(words, words.indexOf('桥'), 1)).toContain('桥的另一头');
});

test('what is around a find has nothing in it that is only for a block', () => {
  expect(aroundOf('[!map at="121.560,31.328"] 下雨照常', 27, 1)).toBe('…下雨照常');
  expect(aroundOf('回屋烤火 --- 07:30 被雨声吵醒 --- 11:20', 18, 1)).toBe('…烤火 07:30 被雨声吵醒 11:20');
});

test('a large library is made ready quickly', () => {
  const texts = new Map([['a', '尋覓良藥，波浪都從花蓮來。Word after word, é. '.repeat(40_000)]]);
  const from = performance.now();
  readied({ names: '', about: '', texts });
  expect(performance.now() - from).toBeLessThan(1500);
});

test('a large library is looked through quickly', () => {
  const [one, texts] = post({ names: 'A title', text: 'word after word, é and 雨 '.repeat(2000) });
  const from = performance.now();
  for (let n = 0; n < 1000; n += 1) hitOf('nothing here', one, texts);
  expect(performance.now() - from).toBeLessThan(1500);
});
