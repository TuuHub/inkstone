import { expect, test } from 'bun:test';

import { readsLike } from '../src/shared/text/reads.ts';

const SAID: Record<string, string> = {
  zh: '第一把丢在四路车上，黑色，折叠，买了三天。', en: 'It rained for forty days, and I wrote down every one of them.', ja: '昨日は一日中雨が降っていたので、傘を持って出かけました。',
  ko: '어제는 하루 종일 비가 와서 우산을 들고 나갔습니다.', ru: 'Вчера весь день шёл дождь, и я взял с собой зонт.', ar: 'أمطرت طوال يوم أمس فأخذت مظلتي معي وخرجت.', th: 'เมื่อวานฝนตกทั้งวัน ฉันจึงถือร่มออกไปข้างนอก',
};

test('a text is told from one in other letters', () => {
  for (const [lang, text] of Object.entries(SAID)) expect(readsLike(Object.keys(SAID), text)).toBe(lang);
  expect([readsLike(['zh-Hant', 'en'], SAID.zh!), readsLike(['zh-CN', 'en-AU'], SAID.en!)]).toEqual(['zh-Hant', 'en-AU']);
  // Names in between do not make it another language.
  expect(readsLike(['zh', 'en'], '把 Astro 换成 Hugo 以后，构建从四十秒变成了两秒，GitHub Actions 的账单也少了一半。')).toBe('zh');
});

test('where the letters do not tell, nothing is said', () => {
  const none = (langs: string[], text: string) => expect([langs, text, readsLike(langs, text)]).toEqual([langs, text, null]);
  none(['fr', 'en'], SAID.en!);
  none(['zh', 'zh-Hant'], SAID.zh!);
  none(['zh', 'en'], SAID.ru!);
  // Serbian is written in either.
  none(['sr', 'en'], SAID.en!);
  none(['sr', 'en'], SAID.ru!);
  expect(readsLike(['sr-Cyrl', 'en'], SAID.ru!)).toBe('sr-Cyrl');
  none(['no such language', 'en'], SAID.en!);
  // A few words, a name, or as much of one as of the other.
  for (const text of ['', 'iPhone 17 Pro Max', '雨', '2026', `${SAID.zh!} The word is petrichor, and it is older than you think.`]) none(['zh', 'en'], text);
});
