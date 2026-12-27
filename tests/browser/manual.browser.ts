// The manual by itself, without the app around it.

import { readdirSync } from 'node:fs';

import { copied, expect, letCopy, test } from './page.ts';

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
        await expect(page.locator('.manual h1')).not.toBeEmpty();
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
    test.use({ ...device, locale: 'zh-CN' });
    for (const id of pages) {
      test(`${id} looks the same while it is written in`, async ({ page }) => {
        await page.goto(`/docs/zh/${id}`);
        // Without Chinese letters it stays hidden until ours are there (`fitted`): that is the first picture.
        await expect(page.locator('.manual')).toBeVisible();
        const came = await page.evaluate(linesOf);
        await expect(page.locator('[data-of]')).toHaveCount(0);
        const read = await page.evaluate(linesOf);
        expect(read).toEqual(came);
        await page.getByRole('button', { name: '编辑', exact: true }).click();
        await expect(page.locator('.ProseMirror')).toBeFocused();
        expect(await page.evaluate(linesOf)).toEqual(read);
      });
    }
  });
}

for (const [came, chosen, wanted, title] of [['en-US', 'zh', 'zh', '发布到 Astro'], ['zh-CN', 'en', 'en', 'Publish to Astro'], ['en-US', 'ja', 'ja', 'Publish to Astro'], ['ja-JP', null, 'ja', 'Publish to Astro']] as const) {
  test.describe(`${came} with ${chosen ?? 'nothing'} chosen`, () => {
    test.use({ locale: came });
    test('is in one language from the first picture on', async ({ page }) => {
      await page.addInitScript((chosen) => {
        if (chosen) localStorage.setItem('tongue', chosen);
        // What was on the screen of the page before this one counts too.
        const look = () => {
          const page = document.querySelector('.app');
          const title = page?.querySelector('.manual .title')?.textContent;
          if (page && title && getComputedStyle(page).visibility === 'visible') {
            const words = JSON.stringify([title, page.querySelector('.side')?.textContent]);
            const seen = new Set(JSON.parse(sessionStorage.getItem('seen') ?? '[]') as string[]);
            sessionStorage.setItem('seen', JSON.stringify([...seen.add(words)]));
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, chosen);
      await page.goto('/docs/astro#publish');
      await expect(page.locator('.manual .title')).toHaveText(title);
      await expect(page.locator('[data-of]')).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('seen')!) as string[])).toHaveLength(1);
      await expect(page.locator('html')).toHaveAttribute('lang', wanted);
      expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(`${came.startsWith(wanted) ? '/docs' : `/docs/${wanted}`}/astro#publish`);
    });
  });
}

test('nothing moves or is gone for a moment when the editor comes, however far down', async ({ page }) => {
  await page.goto('/docs/en/astro');
  await expect(page.locator('[data-of]')).toHaveCount(0);
  await page.evaluate(() => {
    const scroller = document.querySelector('.scroll:has(> .doc-page)')!;
    scroller.scrollTo({ top: 600 });
    const seen = new Set<string>();
    Object.assign(window, { seen });
    const look = () => {
      const shown = [...document.querySelectorAll('.manual')].filter((one) => getComputedStyle(one).visibility === 'visible');
      seen.add(JSON.stringify([shown.length, scroller.scrollTop, scroller.scrollHeight, shown[0]?.querySelectorAll('pre [class^="ink-"]').length]));
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('.ProseMirror')).toBeFocused();
  // The editor looks once more where the caret is, a little after it was given one.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBe(1);
  // It begins with what is on the screen.
  await page.keyboard.type('Here');
  expect(await page.locator('.scroll:has(> .doc-page)').evaluate((one) => one.scrollTop)).toBe(600);
});

test('code can be copied while it is read', async ({ page }) => {
  await letCopy(page);
  await page.goto('/docs/en/astro');
  await expect(page.locator('[data-of]')).toHaveCount(0);
  await page.locator('.ed-code', { hasText: 'npm install' }).getByRole('button', { name: 'Copy' }).click();
  expect(await copied(page)).toBe('npm install @tuuhub/inkstone');
  await expect(page.locator('.ProseMirror')).toHaveCount(0);
});

for (const [on, device] of [['a phone', { viewport: { width: 440, height: 836 }, hasTouch: true, isMobile: true }], ['a computer', {}]] as const) {
  test.describe(`on ${on}`, () => {
    test.use({ ...device, colorScheme: on === 'a phone' ? 'dark' : 'light' });
    test('the first picture waits for no other file, and nothing in it changes when the rest comes', async ({ page }) => {
      test.setTimeout(60_000);
      let come = () => undefined as void;
      let held = Promise.resolve();
      await page.route(/\/(?:theme|assets\/.*)\.js$/u, (route) => route.abort());
      await page.route('**/assets/index-*.css', async (route) => { await held; await route.continue(); });
      await page.addInitScript({ content: `Object.assign(window, { stylesOf: ${stylesOf.toString()}, askForLetters: ${askForLetters.toString()} })` });
      const tongue = on === 'a phone' ? 'zh' : 'en';
      for (const id of pages) {
        held = new Promise<void>((resolve) => { come = resolve; });
        await page.goto(`/docs/${tongue}/${id}`, { waitUntil: 'commit' });
        await page.locator('link[rel="stylesheet"][href^="/assets/"]').waitFor({ state: 'attached' });
        await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length);
        // The Chinese letters stand in a sheet of their own, and until that is there nobody knows of them.
        await page.waitForFunction(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]:not([href^="/assets/"])')].every(({ sheet }) => sheet));
        // `ready` would wait for the held file too, but for in Chromium. WebKit says of letters that are on their way, as of those a computer has not got, that they failed. And of those that are not asked for yet nobody says that they are missing.
        const many = await page.evaluate(async () => { await (window as unknown as Seen).askForLetters(); while ([...document.fonts].some(({ family, status }) => status === 'loading' || (status === 'error' && / Variable$/u.test(family.replaceAll('"', ''))))) await new Promise(requestAnimationFrame); const here = window as unknown as Seen; here.first = here.stylesOf(); return here.first.length; });
        expect(many, id).toBeGreaterThan(150);
        come();
        await page.waitForLoadState('load');
        const others = await page.evaluate(async () => { await document.fonts.ready; const { first, stylesOf } = window as unknown as Seen; const then = stylesOf(); return first.flatMap((one, at) => (one.join() === then[at]!.join() ? [] : [one.filter((said, nth) => said !== then[at]![nth])])).slice(0, 5); });
        expect(others, id).toEqual([]);
      }
    });
  });
}

interface Seen { first: string[][]; stylesOf: () => string[][]; askForLetters: () => Promise<unknown> }
/** After this all that the words here are written in has been asked for: it is on its way, here, or not to be had. */
function askForLetters(): Promise<unknown> {
  const words = new Map<string, string>();
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (all.nextNode()) {
    const { fontWeight, fontFamily } = getComputedStyle(all.currentNode.parentElement!);
    // One at a time: a list is given up at the first that the computer has not got.
    for (const family of fontFamily.split(',')) words.set(`${fontWeight} 16px ${family}`, (words.get(`${fontWeight} 16px ${family}`) ?? '') + all.currentNode.textContent!);
  }
  return Promise.allSettled([...words].map(([font, text]) => document.fonts.load(font, text)));
}
/** All that the browser made of the rules, once for each kind of element in each kind of place. */
function stylesOf(): string[][] {
  const kind = (one: Element | null) => (one ? `${one.tagName}.${one.getAttribute('class') ?? ''}` : '');
  const kinds = new Map([document.documentElement, document.body, ...document.querySelectorAll('#root *')].map((one) => [[kind(one.parentElement?.parentElement ?? null), kind(one.parentElement), kind(one.previousElementSibling), kind(one), !one.nextElementSibling].join(' '), one]));
  return [...kinds.values()].flatMap((one) => [null, '::before', '::after'].map((part) => {
    const style = getComputedStyle(one, part);
    if (part && style.content === 'none') return [kind(one) + part];
    // Measures have names in the whole sheet that nothing here asks for.
    return [`${kind(one)}${part ?? ''}`, ...[...style].filter((name) => !name.startsWith('--')).map((name) => `${name}: ${style.getPropertyValue(name)}`)];
  }));
}

/** Where every block and every line in it stands, and what its letters look like. */
function linesOf(): string[] {
  const look = (one: Element) => { const { fontFamily, fontSize, fontWeight, lineHeight, color } = getComputedStyle(one); return [fontFamily, fontSize, fontWeight, lineHeight, color].join(' '); };
  const place = ({ x, y, width, height }: DOMRect) => [x, y, width, height].map(Math.round).join(' ');
  const blocks = [...document.querySelectorAll('.doc-page .title, .manual > :not(.title)')];
  return blocks.flatMap((block) => {
    const lines: string[] = [];
    const words = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const around = words.currentNode.parentElement!;
      if (!words.currentNode.textContent!.trim() || around.closest('.title, .ed-code-head')) continue;
      const range = document.createRange();
      range.selectNodeContents(words.currentNode);
      for (const line of range.getClientRects()) lines.push(`${place(line)} ${look(around)}`);
    }
    return [`${place(block.getBoundingClientRect())} ${look(block)}`, ...lines];
  });
}
