import type { Locator } from '@playwright/test';

import { expect, test, textOf, type Page } from './page.ts';

const paste = (field: Locator, words: string) => field.evaluate((el, given) => {
  const data = new DataTransfer();
  data.setData('text/plain', given);
  el.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
}, words);

async function start(page: Page) {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  return text;
}

for (const undo of [false, true]) {
  test(`a late player leaves an identical caption alone, undo ${undo}`, async ({ inside: page }) => {
    const url = 'https://163cn.tv/Rain01';
    const hold = Promise.withResolvers<void>();
    await page.route('**/api/player?*', async (route) => {
      await hold.promise;
      await route.fulfill({ json: { player: { type: 'embed', attrs: { src: 'https://example.org/embed', w: null, h: 86 } } } });
    });
    const text = await start(page);
    await paste(text, `![](https://example.org/a.jpg "${url}")\n\nBetween`);
    await expect(text.locator('.ed-caption')).toHaveText(url);
    await text.locator('p', { hasText: 'Between' }).click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    const requested = page.waitForRequest('**/api/player?*');
    await paste(text, url);
    await requested;
    if (undo) await page.keyboard.press('ControlOrMeta+z');
    const response = page.waitForResponse('**/api/player?*');
    hold.resolve();
    await (await response).finished();
    await expect(text.locator('.ed-embed')).toHaveCount(undo ? 0 : 1);
    await expect(text.locator('.ed-caption').first()).toHaveText(url);
    if (undo) {
      await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
      await page.reload();
      await expect(text.locator('.ed-figure .ed-caption')).toHaveText(url);
    }
  });

  test(`a page title belongs only to its own quotation, undo ${undo}`, async ({ inside: page }) => {
    const url = 'https://example.com/rain#:~:text=Rain';
    const hold = Promise.withResolvers<void>();
    await page.route('**/api/face?*', async (route) => {
      await hold.promise;
      await route.fulfill({ json: { face: { title: 'Weather' } } });
    });
    const text = await start(page);
    await paste(text, `[example.com](${url})\n\nBetween`);
    await expect(text.locator('a').first()).toHaveText('example.com');
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    const requested = page.waitForRequest('**/api/face?*');
    await paste(text, url);
    await requested;
    if (undo) await page.keyboard.press('ControlOrMeta+z');
    const response = page.waitForResponse('**/api/face?*');
    hold.resolve();
    await (await response).finished();
    if (!undo) await expect(text.locator('blockquote a')).toHaveText('Weather');
    await expect(text.locator('a').first()).toHaveText('example.com');
  });
}
