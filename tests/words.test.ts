// The interface in its other languages.

import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { firstOf, tellIn, TONGUES, type Words } from '#core/shared/words.ts';
import { ja } from '#core/shared/words/ja.ts';
import { zh } from '#core/shared/words/zh.ts';
import { creditOf } from '#core/shared/caption.ts';
import { givenName, nameTaken } from '#core/shared/spaces.ts';
import { builtIns } from '#core/shared/templates.ts';
import { matchItems } from '../src/client/editor/matches.ts';

const blanks = (text: string) => [...new Set(text.match(/\{\w+\}/gu) ?? [])].sort();

describe('every language', () => {
  for (const [name, book] of Object.entries({ zh, ja } as Record<string, Record<Words, string>>)) {
    test(`${name} has all words, and what they are filled with`, () => {
      expect(Object.keys(book)).toEqual(Object.keys(zh));
      for (const [words, said] of Object.entries(book)) {
        expect([words, said.trim() === said && said !== '']).toEqual([words, true]);
        expect([words, blanks(said)]).toEqual([words, blanks(words)]);
      }
    });
  }

  test('the first there are words in is taken', () => {
    expect(TONGUES.map(([id]) => id)).toEqual(['en', 'zh', 'ja']);
    expect([['ja-JP', 'en'], ['fr', 'ja'], ['en-GB', 'ja'], ['zh-Hant-TW'], ['de'], []].map(firstOf)).toEqual(['ja', 'ja', 'en', 'zh', 'en', 'en']);
  });
});

describe('Chinese', () => {
  test('has a blank between a name that is filled in and what stands beside it, where one of them is Latin', () => {
    const say = tellIn('zh');
    expect([say('Sign in to {name}', { name: 'Inkstone' }), say('Sign in to {name}', { name: '西湖' })]).toEqual(['登录 Inkstone', '登录西湖']);
    expect(say('Delete {title} for good?', { title: say('“{title}”', { title: 'Rain' }) })).toBe('彻底删除《Rain》？');
    expect(tellIn('ja')('Sign in to {name}', { name: 'Inkstone' })).not.toContain(' ');
  });
});

describe('Japanese', () => {
  test('has no blank between its own letters and others', () => {
    const own = '[\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Han}ー、。]';
    for (const [words, said] of Object.entries(ja)) {
      // Kundoku of the poem, and marks that are written out.
      if (words === 'Moonlight before my bed' || words === 'perhaps frost on the ground') continue;
      expect([words, said.match(new RegExp(`${own} [\\p{Script=Latin}\\p{N}{]|[\\p{Script=Latin}\\p{N}}] ${own}`, 'u'))?.[0]]).toEqual([words, undefined]);
    }
  });

  test('is said with what it is filled with', () => {
    const say = tellIn('ja');
    expect(say('{n} post|{n} posts', { n: 1200 })).toBe('1,200件');
    expect(say('Delete {title} for good?', { title: say('“{title}”', { title: '雨' }) })).toBe('「雨」を完全に削除しますか？');
    expect(say('Edit@may')).toBe('編集');
  });

  test('names what is made without a name', () => {
    expect(givenName({ name: '', kind: 'notes' }, 'ja', [])).toBe('ノート');
    expect(givenName({ name: '', kind: 'site' }, 'ja-JP', [])).toBe('サイト');
    expect(nameTaken({ name: 'ノート', kind: 'notes' }, [{ id: 'a', name: '', kind: 'notes' }])).toBe(true);
    expect(builtIns('ja').map(({ title }) => title)).toEqual(['課題{n}', '実験レポート', '議事録']);
    expect(creditOf({ name: 'Ada', url: 'https://unsplash.com/@ada' }, 'ja')[0]!.text).toBe('撮影：');
  });

  test('finds what to insert by how it sounds, also half typed', () => {
    const items = ([['image', '画像'], ['gallery', 'ギャラリー'], ['h2', '見出し1'], ['table', '表']] as const).map(([id, label]) => ({ id, label, words: [id] }));
    const found = (query: string) => matchItems(items, query).map(({ id }) => id);
    expect(found('がz')).toEqual(['image']);
    expect(found('がぞう')).toEqual(['image']);
    expect(found('ぎゃらり')).toEqual(['gallery']);
    expect(found('見出し')).toEqual(['h2']);
    expect(found('ひょう')).toEqual(['table']);
    expect(found('image')).toEqual(['image']);
  });
});

test('the titles at the door have all their letters', async () => {
  const { lettersOfTitles } = await import('../src/parts/titles.ts');
  const css = await Bun.file(join(import.meta.dir, '../src/client/fonts/font-title.css')).text();
  const [there, needed] = [new Set(css.match(/U\+[0-9A-F]+/gu)), await lettersOfTitles()];
  expect(needed.length).toBeGreaterThan(20);
  expect(needed.filter((letter) => !there.has(`U+${letter.codePointAt(0)!.toString(16).toUpperCase()}`)), 'after `bun run letters` they are').toEqual([]);
});
