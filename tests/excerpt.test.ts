// What was copied to be quoted, and lines a PDF has broken.

import { expect, test } from 'bun:test';
import type { JSONContent } from '@tiptap/core';

import { owesWords } from '#core/shared/text/owed.ts';
import { excerptIn, quoted } from '../src/client/outside/excerpt.ts';
import { plainAs } from '../src/client/outside/plain.ts';

const words = (json: JSONContent): string => json.text ?? (json.content ?? []).map(words).join('');
const quote = (text: string) => { const it = excerptIn(text); return it && quoted(it).content!.map(words); };

test('a link to words on a page is a quote of them', () => {
  expect(quote('https://www.example.com/a?b=1#:~:text=It%20rained%2C%20all%20day.')).toEqual(['It rained, all day.', '— example.com']);
  expect(quote('https://example.com/a#part:~:text=before-,%E4%B8%8B%E9%9B%A8%E4%BA%86,-after')).toEqual(['下雨了', '——example.com']);
  expect(quote('https://example.com/a#:~:text=one&text=two')).toEqual(['one', 'two', '— example.com']);
  // Of a long one there are only the ends.
  expect(quote('https://example.com/a#:~:text=It%20rained,all%20day.')).toBeNull();
  expect(quote('https://example.com/a#text=one')).toBeNull();
  expect(quote('https://example.com/a#:~:text=%E4%B8')).toBeNull();
  expect(quote('see https://example.com/a#:~:text=one')).toBeNull();
});

test('an excerpt of Apple Books says what it is from', () => {
  expect(quote('“It rained all day.”\n\nExcerpt From\nThe Rain Reader\nAda Lake\nhttps://books.apple.com/au/book/id1\nThis material may be protected by copyright.')).toEqual(['It rained all day.', '— Ada Lake, The Rain Reader']);
  expect(quote('“雨下了一整天。\n没有人在意。”\n\n摘录来自\n雨天读本\n某某\n此材料可能受版权保护。')).toEqual(['雨下了一整天。', '没有人在意。', '——某某《雨天读本》']);
  expect(quote('“It rained.”\n\nExcerpt From: Ada Lake. “The Rain Reader.” Apple Books. https://books.apple.com/au/book/id1')).toEqual(['It rained.', '— Ada Lake, The Rain Reader']);
  expect(quote('“It rained.”\n\nExcerpt From: Ada Lake. “The Rain Reader.” Apple Books.\nThis material may be protected by copyright.')).toEqual(['It rained.', '— Ada Lake, The Rain Reader']);
  // Somebody's own words.
  expect(quote('I read this.\nExcerpt from a letter\nthat came today')).toBeNull();
  expect(quote('Excerpt From\nA\nB\nThis material may be protected by copyright.')).toBeNull();
});

const joined = (text: string) => plainAs(text)?.map(words) ?? null;

test('lines a PDF has broken are paragraphs again', () => {
  expect(joined('Rain fell all day over the harbour and no-\nbody minded, since the boats had been in\nsince noon and the kettle was on.')).toEqual(['Rain fell all day over the harbour and nobody minded, since the boats had been in since noon and the kettle was on.']);
  expect(joined('雨下了一整天，港口里没有人在意，因为船中午\n就回来了，水壶也已经放在炉子上，等着烧\n开。')).toEqual(['雨下了一整天，港口里没有人在意，因为船中午就回来了，水壶也已经放在炉子上，等着烧开。']);
  expect(joined('雨下了一整天，港口里没有人在意，因为船中午\n就回来了，水壶也已经放在炉子上，等着烧\n开。\n第二天放晴了，大家都到码头上去看那条新来\n的船，它比别的都要大，帆是红色的。')).toEqual(['雨下了一整天，港口里没有人在意，因为船中午就回来了，水壶也已经放在炉子上，等着烧开。', '第二天放晴了，大家都到码头上去看那条新来的船，它比别的都要大，帆是红色的。']);
});

test('lines that are meant stay', () => {
  for (const text of [
    '大雪三日，湖中人鸟声俱绝。\n是日更定矣，余拏一小舟，\n拥毳衣炉火，独往湖心亭看雪。',
    'Shall I compare thee to a summer’s day?\nThou art more lovely and more temperate:\nRough winds do shake the darling buds of May,\nAnd summer’s lease hath all too short a date.',
    '基于注意力机制的中文长文本自动摘要方法研究\n面向低资源语言的神经机器翻译模型综述研究\n大规模预训练语言模型的可解释性问题研究综述',
    'Ada Lake\n12 Harbour Street, Rainford\nPhone 555 0100, any day but Monday',
    '2026-12-26 10:00:01 server started on port 4680\n2026-12-26 10:00:02 server took a request for /a\n2026-12-26 10:00:03 server took a request for /b',
    'The first thing was said on a line that goes on for a while.\nThe second thing was said on a line as long as the first.\nThe third thing was said, and then everybody went home.',
  ]) expect(joined(text)).toBeNull();
});

test('what is still to be written is found, and words with the same letters are not', () => {
  const found = (text: string) => owesWords(text).map(({ from, to }) => text.slice(from, to));
  expect(found('涨了 TK%，见【待补】。这里待补，数字TK元')).toEqual(['TK', '待补', '待补', 'TK']);
  expect(found('ATK, TKO, tk, x-TK, 有待补充，待补充说明，尚待补充')).toEqual([]);
  expect(found('內容待補充。')).toEqual(['待補充']);
});
