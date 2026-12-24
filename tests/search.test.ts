import { expect, test } from 'bun:test';

import { aroundOf, hitOf, plain, readied, type Searched } from '../src/client/search.ts';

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

test('a large library is looked through quickly', () => {
  const [one, texts] = post({ names: 'A title', text: 'word after word, é and 雨 '.repeat(2000) });
  const from = performance.now();
  for (let n = 0; n < 1000; n += 1) hitOf('nothing here', one, texts);
  expect(performance.now() - from).toBeLessThan(1500);
});
