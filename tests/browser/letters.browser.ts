// A text in its own language: its faces, which way it runs, and how close its letters and lines stand.
// The fonts named are not all on every machine, so what is asked is what the page was told.

import type { Page } from '@playwright/test';

import { page as published, renderList } from '../../packages/core/src/server/reader.ts';
import type { Published } from '../../packages/core/src/server/release.ts';
import { dirOf, NEW_SETTINGS } from '../../packages/core/src/shared/model.ts';
import { expect, test } from './page.ts';

const JOINED = { ar: 'Noto Sans Arabic', fa: 'Noto Sans Arabic', he: 'Noto Sans Hebrew', hi: 'Noto Sans Devanagari', bn: 'Noto Sans Bengali', ta: 'Noto Sans Tamil', th: 'Noto Sans Thai' };
const LANGS = ['en', 'zh', 'zh-Hant', 'ja', 'ko', ...Object.keys(JOINED)];
const text = '<h2>A</h2><p>A <em>b</em></p><ul><li><p>c</p></li></ul><blockquote><p>d</p></blockquote><table><tbody><tr><td><p>12</p></td></tr></tbody></table>';

const styleOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => {
  const s = getComputedStyle(element);
  return {
    family: s.fontFamily, style: s.fontStyle, weight: s.fontWeight, spacing: s.letterSpacing, align: s.textAlign, breaks: s.wordBreak, bidi: s.unicodeBidi,
    leading: parseFloat(s.lineHeight) / parseFloat(s.fontSize),
    barLeft: s.borderLeftWidth, barRight: s.borderRightWidth, roomLeft: parseFloat(s.paddingLeft), roomRight: parseFloat(s.paddingRight),
  };
});

test('each language has its faces, its side and its room in the editor', async ({ page }) => {
  await page.goto('/docs/start');
  await expect(page.locator('.prose').first()).toBeVisible();
  // The classes of a post and of a row in a list, with the app's own sheet.
  await page.evaluate((all) => {
    const made = document.createElement('div');
    made.innerHTML = all;
    document.body.append(made);
    // Only Inter's own letters are drawn closer: with any other face no title is, and nothing below would tell.
    document.documentElement.dataset.font = 'sans';
  }, LANGS.map((lang) => `<article id="${lang}" class="column"><h1 class="title" lang="${lang}">T</h1><div class="prose" lang="${lang}" dir="${dirOf(lang)}">${text}<div class="ed-code"></div></div><h3 class="entry-title"><a lang="${lang}">T</a></h3></article>`).join(''));
  const of = (lang: string, what: string) => styleOf(page, `[id="${lang}"] ${what}`);

  for (const [lang, face] of Object.entries(JOINED)) {
    const title = await of(lang, '.title');
    expect(title.family, lang).toContain(face);
    expect(title.spacing, lang).toMatch(/^(?:normal|0px)$/u);
    expect((await of(lang, 'h2')).spacing, lang).toMatch(/^(?:normal|0px)$/u);
    if (lang !== 'he') expect(title.leading, lang).toBeGreaterThanOrEqual(1.5);
    expect(await of(lang, 'em'), lang).toMatchObject({ style: 'normal', weight: '600' });
  }
  for (const lang of ['ar', 'fa', 'he']) {
    expect(await of(lang, 'blockquote'), lang).toMatchObject({ barRight: '1px', barLeft: '0px' });
    expect((await of(lang, 'ul')).roomRight, lang).toBeGreaterThan(10);
    expect((await of(lang, 'td > p')).align, lang).toBe('right');
    expect((await of(lang, '.title')).bidi, lang).toBe('plaintext');
  }
  expect(await of('en', 'blockquote')).toMatchObject({ barLeft: '1px', barRight: '0px' });
  expect((await of('en', 'em')).style).toBe('italic');
  expect(parseFloat((await of('en', '.title')).spacing)).toBeLessThan(0);
  await expect(page.locator('[id="ar"] .ed-code')).toHaveCSS('direction', 'ltr');

  for (const what of ['.title', 'p', '.entry-title > a']) {
    expect((await of('zh-Hant', what)).family, what).toContain('PingFang TC');
    expect((await of('zh-Hant', what)).family, what).not.toContain('PingFang SC');
    expect((await of('ko', what)).family, what).toContain('Apple SD Gothic Neo');
    expect((await of('ko', what)).breaks, what).toBe('keep-all');
    expect((await of('ja', what)).family, what).toContain('Hiragino Sans');
  }
  expect(await of('ko', 'em')).toMatchObject({ style: 'normal', weight: '500' });

  await page.evaluate(() => { document.documentElement.dataset.font = 'serif'; });
  expect((await of('zh-Hant', 'p')).family).toContain('Songti TC');
  expect((await of('zh-Hant', 'p')).family).not.toContain('Songti SC');
  expect((await of('ko', 'p')).family).toContain('Noto Serif CJK KR');
  expect((await of('ar', 'p')).family).toContain('Noto Naskh Arabic');
});

test('and on the public page', async ({ page }) => {
  const read = async (lang: string) => {
    await page.setContent(published(lang, { accent: '', font: 'sans' }, '', `<h1>T</h1><div class="prose">${text}<p><code>x</code></p></div>`));
    return { title: await styleOf(page, 'h1'), h2: await styleOf(page, 'h2'), p: await styleOf(page, 'p'), em: await styleOf(page, 'em'), quote: await styleOf(page, 'blockquote'), cell: await styleOf(page, 'td > p'), code: await styleOf(page, 'code') };
  };
  for (const [lang, face] of Object.entries(JOINED)) {
    const { title, h2, em } = await read(lang);
    expect(title.family, lang).toContain(face);
    expect([title.spacing, h2.spacing], lang).toEqual(['normal', 'normal']);
    if (lang !== 'he') expect(title.leading, lang).toBeGreaterThanOrEqual(1.49);
    expect(em, lang).toMatchObject({ style: 'normal', weight: '600' });
  }
  const arabic = await read('ar');
  expect(arabic.quote).toMatchObject({ barRight: '1px', barLeft: '0px' });
  expect([arabic.cell.align, arabic.code.bidi]).toEqual(['right', 'isolate']);
  expect((await read('zh-Hant')).p.family).toContain('PingFang TC');
  // In a list each title says its language, where it is not the page's.
  const post = (lang: string, title: string) => ({ lang, visibility: 'public', featured: false, publishedAt: '2026-01-01', texts: { [lang]: { title, url: '/x' } } }) as unknown as Published;
  await page.setContent(renderList([post('en', 'One'), post('zh-Hant', '寫'), post('he', 'ש')], { ...NEW_SETTINGS }, '/feed'));
  expect((await styleOf(page, 'a[lang="zh-Hant"]')).family).toContain('PingFang TC');
  expect((await styleOf(page, 'a[lang="he"]')).family).toContain('Noto Sans Hebrew');
  await expect(page.getByRole('link', { name: 'One' })).not.toHaveAttribute('lang');
  const korean = await read('ko');
  expect(korean.p.family).toContain('Apple SD Gothic Neo');
  expect(korean.p.breaks).toBe('keep-all');
});
