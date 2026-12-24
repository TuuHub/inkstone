// The manual by itself, without the app around it.

import { readdirSync } from 'node:fs';

import { expect, test } from './page.ts';

const pages = readdirSync('src/manual/en').map((file) => file.replace('.md', ''));

test('Edit pressed before the code is there is not lost', async ({ page }) => {
  let come = () => undefined as void;
  const held = new Promise<void>((resolve) => { come = resolve; });
  await page.route('**/assets/reader-*.js', async (route) => { await held; await route.continue(); });
  await page.goto('/docs/en/write', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('.ProseMirror')).toHaveCount(0);
  come();
  await expect(page.locator('.ProseMirror')).toBeFocused();
});

for (const [tongue, edit] of [['en', 'Edit'], ['zh', '编辑']] as const) {
  test.describe(tongue, () => {
    test.use({ locale: tongue === 'zh' ? 'zh-CN' : 'en-US' });
    for (const id of pages) {
      test(`${id} can be read, written in, and is there again`, async ({ page }) => {
        await page.goto(`/docs/${tongue}/${id}`);
        await expect(page.locator('.doc h1')).not.toBeEmpty();
        // The text came with the page. Its buttons work once the app has taken it over.
        await expect(page.locator('[data-of]')).toHaveCount(0);
        await page.getByRole('button', { name: edit, exact: true }).click();
        const text = page.locator('.ProseMirror');
        await expect(text).toBeFocused();
        await page.keyboard.type('Hello. ');
        await expect(text).toContainText('Hello.');
        await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain('Hello.');
        await page.reload();
        await expect(text).toContainText('Hello.');
      });
    }
  });
}

for (const [on, device] of [['a phone', { viewport: { width: 440, height: 836 }, hasTouch: true, isMobile: true }], ['a computer', {}]] as const) {
  test.describe(`on ${on}`, () => {
    test.use(device);
    for (const id of pages) {
      test(`${id} looks the same while it is written in`, async ({ page }) => {
        await page.goto(`/docs/en/${id}`);
        await expect(page.locator('[data-of]')).toHaveCount(0);
        const read = await page.evaluate(lettersOf);
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await expect(page.locator('.ProseMirror')).toBeFocused();
        expect(await page.evaluate(lettersOf)).toEqual(read);
      });
    }
  });
}

/** How the title, and every kind of line under it, is set. */
function lettersOf(): Record<string, string[]> {
  const found: Record<string, string[]> = {};
  const tell = (name: string, all: Iterable<Element>) => {
    const looks = [...all].map((one) => { const { fontFamily, fontSize, fontWeight, lineHeight } = getComputedStyle(one); return [fontFamily, fontSize, fontWeight, lineHeight].join(' '); });
    if (looks.length > 0) found[name] = [...new Set(looks)].sort();
  };
  tell('title', document.querySelectorAll('.doc h1, .doc-title'));
  for (const name of ['h2', 'h3', 'p:not(:is(li, td, th) > p)', 'li', 'strong', 'a', 'td', 'th']) tell(name, document.querySelectorAll(`.doc ${name}`));
  return found;
}
