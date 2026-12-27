// A text in its own language: its faces, which way it runs, and how close its letters and lines stand.
// The fonts named are not all on every machine, so what is asked is what the page was told.

import type { Page } from '@playwright/test';

import { page as published, renderList } from '../../packages/core/src/server/reader.ts';
import type { Published } from '../../packages/core/src/server/release.ts';
import { dirOf, NEW_SETTINGS } from '../../packages/core/src/shared/model.ts';
import { expect, test, textOf, wantTools } from './page.ts';

const JOINED = { ar: 'Noto Sans Arabic', fa: 'Noto Sans Arabic', he: 'Noto Sans Hebrew', hi: 'Noto Sans Devanagari', bn: 'Noto Sans Bengali', ta: 'Noto Sans Tamil', th: 'Noto Sans Thai' };
const LANGS = ['en', 'zh', 'zh-Hant', 'ja', 'ko', ...Object.keys(JOINED)];
const text = '<h2>A</h2><p>A <em>b</em></p><ul><li><p>c</p></li></ul><blockquote><p>d</p></blockquote><table><tbody><tr><td><p>12</p></td></tr></tbody></table>';

const styleOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => {
  const s = getComputedStyle(element);
  return {
    family: s.fontFamily, style: s.fontStyle, slant: s.getPropertyValue('font-synthesis-style'), weight: s.fontWeight, spacing: s.letterSpacing, align: s.textAlign, breaks: s.wordBreak, bidi: s.unicodeBidi,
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
    expect(await of(lang, 'em'), lang).toMatchObject({ style: 'italic', slant: 'none', weight: '600' });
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
  expect(await of('ko', 'em')).toMatchObject({ style: 'italic', slant: 'none', weight: '500' });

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
    expect(em, lang).toMatchObject({ style: 'italic', slant: 'none', weight: '600' });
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

/** Whether words in italics are drawn otherwise than the same ones upright, as heavy as they are. */
async function slants(page: Page, lang: string, words: string, around = ''): Promise<boolean> {
  const place = page.locator('#slant');
  await place.evaluate((element, [of, html]) => { element.setAttribute('lang', of!); element.innerHTML = html!; }, [lang, `<p>${around && `<${around}>`}<em>${words}</em>${around && `</${around}>`}</p>`]);
  const em = place.locator('em');
  // The first look asks for the letters.
  await em.boundingBox();
  await page.evaluate(() => document.fonts.ready);
  const slanted = await place.screenshot();
  await em.evaluate((element) => { element.style.fontWeight = getComputedStyle(element).fontWeight; element.style.fontStyle = 'normal'; });
  return !slanted.equals(await place.screenshot());
}
const place = '<div id="slant" class="prose" style="position:fixed;inset:0 auto auto 0;z-index:9999;width:300px;height:60px;background:#fff"></div>';

for (const [where, open] of [
  ['the editor', async (page: Page) => {
    await page.goto('/docs/start');
    await expect(page.locator('.prose').first()).toBeVisible();
    await page.evaluate((html) => document.body.insertAdjacentHTML('beforeend', html), place);
  }],
  ['the public page', async (page: Page, lang: string) => {
    // At an address of the server, which has the letters. Its own answer there only lets run what it wrote itself.
    await page.route('**/read', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: published(lang, { accent: '', font: 'sans' }, '', place) }));
    await page.goto('/read');
  }],
] as const) {
  test(`italics are to be seen in every language in ${where}`, async ({ page }) => {
    for (const [lang, han] of [['zh', '召唤'], ['zh-Hant', '召喚'], ['ja'], ['ko'], ['en'], ['ar'], ['th']] as const) {
      if (lang === 'zh' || where === 'the public page') await open(page, lang);
      expect(await slants(page, lang, 'swarm it'), `Latin letters in ${lang}`).toBe(true);
      expect(await slants(page, lang, 'swarm it', 'strong'), `bold ones in ${lang}`).toBe(true);
      // Only Han in Chinese slants without an italic of its own. A machine may have another face for upright kana than for others, so there a picture would not tell.
      if (han) expect(await slants(page, lang, han), han).toBe(true);
      expect((await styleOf(page, '#slant em')).slant, lang).toBe(han || lang === 'en' ? 'auto' : 'none');
    }
    // Italics take nothing from what is bold already.
    for (const lang of ['zh', 'ja', 'ko']) {
      if (where === 'the public page') await open(page, lang);
      await slants(page, lang, 'swarm it', 'strong');
      const weights = await page.locator('#slant').evaluate((element) => ['strong', 'em'].map((name) => Number(getComputedStyle(element.querySelector(name)!).fontWeight)));
      expect(weights[1], lang).toBe(weights[0]);
    }
  });
}

test('a word in a Chinese text slants when Italic is pressed, also where the app is in Japanese', async ({ inside: page }) => {
  await wantTools(page);
  await page.evaluate(() => { document.documentElement.lang = 'ja'; });
  await page.locator('.prose[lang]').first().evaluate((element) => element.setAttribute('lang', 'zh'));
  await textOf(page).locator('p').first().click();
  await page.keyboard.press('Home');
  await page.keyboard.type('swarm ');
  await page.keyboard.press('ArrowLeft');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Shift+ArrowLeft');
  await page.getByRole('button', { name: 'Italic' }).click();
  await expect(textOf(page).locator('em', { hasText: 'swarm' }).first()).toHaveCSS('font-style', 'italic');
  await expect(textOf(page).locator('em', { hasText: 'swarm' }).first()).toHaveCSS('font-synthesis-style', 'auto');
});
