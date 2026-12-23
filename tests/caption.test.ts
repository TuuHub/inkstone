import { expect, test } from 'bun:test';

import { captionOf, htmlOf, lineOf, piecesOf, plainOf, readLine, underCover } from '../src/shared/caption.ts';

const ada = { name: 'Ada (Sea)', url: 'https://unsplash.com/@ada?utm_source=inkstone&utm_medium=referral' };
const bob = { name: 'Bob', url: 'https://example.com/bob' };

test('one line under a cover, kept as what was written and whose picture it is', () => {
  expect(plainOf(lineOf({ caption: '', by: ada }, 'en'))).toBe('Photo by Ada (Sea) / Unsplash');
  expect(plainOf(lineOf({ caption: '雨', by: ada }, 'zh-Hant'))).toBe('雨 · 摄影：Ada (Sea) / Unsplash');
  expect(plainOf(lineOf({ caption: 'Rain', by: bob }, 'en'))).toBe('Rain · Bob');
  expect(lineOf({ caption: '', by: null }, 'en')).toEqual([]);
  for (const lang of ['en', 'zh']) for (const caption of ['', 'Rain', 'See [this](https://example.com/a) too', 'Ends in [this](https://example.com/a)']) for (const by of [ada, bob, null]) {
    const line = lineOf({ caption, by }, lang);
    expect(lineOf(readLine(line, lang), lang)).toEqual(line);
    if (by) expect(readLine(line, lang)).toEqual({ caption, by });
  }
});

test('whatever is typed in it stays as it was typed', () => {
  const line = lineOf({ caption: 'Rain', by: ada }, 'en');
  const letters = line.flatMap(({ text, href }) => [...text].map((letter) => ({ text: letter, href })));
  const joined = (some: typeof letters) => some.reduce<{ text: string; href?: string }[]>((all, { text, href }) => {
    if (all.length && all.at(-1)!.href === href) all.at(-1)!.text += text; else all.push(href ? { text, href } : { text });
    return all;
  }, []);
  // Any one letter gone, any one more, and all of it typed from the start.
  for (let at = 0; at <= letters.length; at += 1) {
    for (const some of [letters.toSpliced(at, 1), letters.slice(0, at), letters.slice(at), ...['x', ' ', '[', ']', '\\', '('].map((text) => letters.toSpliced(at, 0, { text, href: undefined }))]) {
      const typed = joined(some);
      expect(lineOf(readLine(typed, 'en'), 'en')).toEqual(typed);
    }
  }
  expect(readLine([{ text: 'Photo by ' }, { text: 'Ada', href: ada.url }], 'en').by).toBeNull();
});

test('what was written before there were links reads as it did', () => {
  for (const old of ['a [b] c', 'C:\\x', 'one (two)', '[a](b)', 'x\\']) {
    expect(plainOf(piecesOf(old))).toBe(old);
    expect(captionOf([{ text: old }])).toBe(old);
  }
  expect(captionOf([{ text: '[a](https://e.com)' }])).toBe('\\[a\\](https://e.com)');
  expect(piecesOf('[a](javascript:1)')).toEqual([{ text: '[a](javascript:1)' }]);
  expect(htmlOf([{ text: '<b>' }, { text: 'x', href: 'https://e.com/?a="&b' }])).toBe('&lt;b&gt;<a href="https://e.com/?a=&quot;&amp;b">x</a>');
  // Out before there was HTML of it.
  expect(underCover({ shareImageCaption: 'A < B', shareImageBy: bob }, 'en')).toBe('A &lt; B · <a href="https://example.com/bob">Bob</a>');
});
