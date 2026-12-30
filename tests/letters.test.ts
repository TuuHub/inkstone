// What is set by the letters a text is in, and not by its language alone.

import { expect, test } from 'bun:test';

import { FITTED, heldEnds, page } from '#core/server/reader.ts';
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

test('the public page names the same letters for the scripts as the editor does', async () => {
  const [styles, reader] = await Promise.all(['src/client/styles.css', 'packages/core/src/server/reader.ts'].map((file) => Bun.file(file).text()));
  const names = (list: string) => list.split(',').map((name) => name.trim().replaceAll("'", ''));
  const said = (text: string, pattern: RegExp) => names(pattern.exec(text)![1]!);
  expect(said(reader!, /const SCRIPTS = "(.+)";/u)).toEqual(said(styles!, /--scripts: (.+);/u));
  expect(said(reader!, /const SERIF_SCRIPTS = "(.+)";/u)).toEqual(said(styles!, /--serif-scripts: (.+);/u));
});

test('ours come after every good Chinese font that a computer may have itself, and before that of Windows', async () => {
  const [code, ...sheets] = await Promise.all(['packages/core/src/shared/fitted.ts', 'packages/ui/src/tokens.css', 'packages/core/src/server/reader.ts', 'demo/landing/landing.css'].map((file) => Bun.file(file).text()));
  const asked = [.../\[('PingFang SC'[^\]]*)\]/u.exec(code!)![1]!.matchAll(/'([^']+)'/gu)].map(([, name]) => name!);
  // On Cloudflare, `navigator.userAgent` is written over while the server is built, and the page would ask about that.
  expect(FITTED).toMatch(/^\(function fitted\(\) \{/u);
  expect(FITTED).not.toContain('navigator.userAgent');
  // The reader has two: for a page, and for a title in a list.
  const stacks = sheets.map((css) => [...css.matchAll(/'Chinese Gothic',\s?-apple-system,([^;}]*sans-serif)/gu)].map(([, names]) => names!.split(',').map((name) => name.trim().replaceAll("'", ''))));
  expect(stacks.map((all) => all.length)).toEqual([1, 2, 1]);
  for (const names of stacks.flat()) {
    expect(names.slice(-3)).toEqual(['Chinese Fitted', 'Microsoft YaHei', 'sans-serif']);
    expect(asked).toEqual(expect.arrayContaining(names.slice(0, -3)));
  }
  expect(stacks[0]).toEqual([[...asked, 'Chinese Fitted', 'Microsoft YaHei', 'sans-serif']]);
  // PingFang by its weights, or Chrome takes Medium for all over 400.
  for (const css of sheets.slice(0, 2)) expect(css).toMatch(/'PingFang(?:SC|\$\{of\})-/u);
});

test('a page for readers asks for those letters only where something in it would be set in them', () => {
  const asks = (lang: string, body: string, font: 'sans' | 'mono' = 'sans') => page(lang, { accent: '', font }, '', body).includes(FITTED);
  for (const [lang, body] of [['zh', '<p>雨</p>'], ['zh-CN', '<p>雨</p>'], ['en', '<p>Rain is 雨</p>'], ['fr', '<p>« 雨 »</p>'], ['ja', '<a lang="zh">雨</a>'], ['ko', '<a lang="zh-CN">雨</a>']] as const) expect([lang, body, asks(lang, body)]).toEqual([lang, body, true]);
  for (const [lang, body] of [['en', '<p>“Rain” — it’s…</p>'], ['zh', '<p>Rain</p>'], ['ja', '<p>雨、かな</p>'], ['ja-JP', '<p>雨</p>'], ['ko', '<p>비 雨</p>'], ['zh-Hant', '<p>雨</p>'], ['zh-TW', '<p>雨</p>'], ['ja', '<a lang="zh-Hant">雨</a>']] as const) expect([lang, body, asks(lang, body)]).toEqual([lang, body, false]);
  // Code names them after its own letters in every language, and so does all of a page in the letters of code.
  for (const [lang, body, is] of [['ja', '<pre><code>// 雨</code></pre>', true], ['zh-Hant', '<p><code>雨</code></p>', true], ['ko', '<pre><code>a</code> 雨</pre>', true], ['ja', '<p>雨</p><pre><code>rain()</code></pre><p>雨</p>', false], ['ja', '</code><p>雨</p>', false]] as const) expect([lang, body, asks(lang, body)]).toEqual([lang, body, is]);
  expect([asks('ja', '<p>雨</p>', 'mono'), asks('ja', '<p>Rain</p>', 'mono')]).toEqual([true, false]);
  // A letter may be written as its number.
  for (const [body, is] of [['<p>&#38632;</p>', true], ['<p>&#x96e8;</p>', true], ['<p>&#X96E8;</p>', true], ['<p>&amp;#38632;</p>', false], ['<p>&#39;&#99999999999;</p>', false]] as const) expect([body, asks('en', body)]).toEqual([body, is]);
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

test('a paragraph of Han never ends with one character on a line of its own', () => {
  expect(heldEnds('<p>最后加盐。</p><li><p>都<strong>擦干。</strong></p></li>')).toBe('<p>最后<span class="together">加盐。</span></p><li><p>都<strong><span class="together">擦干。</span></strong></p></li>');
  // Nothing in the middle of one, nor in Latin letters or code.
  for (const html of ['<p>一行<br>two</p>', '<p>The end.</p>', '<pre><code>// 完了</code></pre>', '<h2>最后加盐</h2>']) expect(heldEnds(html)).toBe(html);
});
