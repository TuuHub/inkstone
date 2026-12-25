// What is set by the letters a text is in, and not by its language alone.

import { expect, test } from 'bun:test';

import { isLatin, LATIN } from '#core/shared/model.ts';

const SHEETS = ['packages/ui/src/tokens.css', 'packages/ui/src/base.css', 'src/client/styles.css', 'packages/theme/src/styles/page.css', 'packages/theme/src/styles/essays.css'];

test('every style sheet means the same languages by Latin letters', async () => {
  for (const file of SHEETS) {
    const lists = [...(await Bun.file(file).text()).matchAll(/:is\((:lang\(en\), [^{]*?\))\)/gu)].map(([, list]) => [...list!.matchAll(/:lang\(([\w-]+)\)/gu)].map(([, lang]) => lang!));
    // Browsers do not know `:lang(en, fr)` yet, and a sheet from npm is not built again.
    expect([file, lists.length > 0]).toEqual([file, true]);
    for (const list of lists) expect([file, list]).toEqual([file, LATIN]);
  }
});

test('a language is known by its first part', () => {
  expect(['en', 'en-GB', 'pt-BR', 'DE'].map(isLatin)).toEqual([true, true, true, true]);
  // Signs over and under the letters, or letters that are joined: neither may stand closer.
  expect(['zh', 'zh-Hant', 'ja', 'ko', 'ar', 'hi', 'th', 'vi', ''].filter(isLatin)).toEqual([]);
});

test('Han and kana keep Safari from breaking them short of the edge', async () => {
  for (const file of SHEETS.slice(2, 4)) {
    const css = await Bun.file(file).text();
    expect([file, /@supports \(hanging-punctuation: first\) \{[^}]*:lang\(zh\)/u.test(css)]).toEqual([file, true]);
  }
});
