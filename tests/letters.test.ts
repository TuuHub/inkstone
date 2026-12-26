// What is set by the letters a text is in, and not by its language alone.

import { expect, test } from 'bun:test';

import { heldEnds } from '#core/server/reader.ts';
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
