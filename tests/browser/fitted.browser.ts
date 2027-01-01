// The Chinese letters that come with Inkstone, for a Windows, and for a Linux that has none (src/parts/fitted.ts).
// Machines have other fonts, so what a page finds on one is said here.

import type { Browser } from '@playwright/test';

import { expect, quiet, test, watchRequests } from './page.ts';

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const WINDOWS = LINUX.replace('X11; Linux x86_64', 'Windows NT 10.0; Win64; x64');
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const PHONE = LINUX.replace('X11; Linux x86_64', 'Linux; Android 10; K');

/** What of ours a page with Chinese on it asks for. `has`: a font that is there. */
async function asked(browser: Browser, origin: string, path: string, userAgent: string, has = ''): Promise<{ sheet: boolean; drawn: string }> {
  const context = await browser.newContext({ userAgent, baseURL: origin });
  await context.addInitScript((name) => {
    const { measureText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.measureText = function (this: CanvasRenderingContext2D, text) { return text === 'mmmiiiWWW' ? { width: name && this.font.includes(name) ? 2 : 1 } as TextMetrics : measureText.call(this, text); };
  }, has);
  const page = await context.newPage();
  watchRequests(page);
  const wants: string[] = [];
  page.on('request', (request) => wants.push(new URL(request.url()).pathname));
  await page.goto(path);
  await quiet(page);
  const sheet = wants.includes('/faces/face-han.css');
  const drawn = await page.evaluate(async () => (await document.fonts.load("420 16px 'Chinese Fitted'", '雨')).map(({ weight, status }) => `${weight} ${status}`).join());
  await context.close();
  return { sheet, drawn };
}

for (const path of ['/docs/zh/start', '/read']) {
  test(`a Windows, and a Linux without Chinese letters, asks for ours, and nobody else: ${path}`, async ({ browser, baseURL }) => {
    for (const one of [LINUX, WINDOWS]) expect([one, await asked(browser, baseURL!, path, one)]).toEqual([one, { sheet: true, drawn: '1 499 loaded' }]);
    const nothing = { sheet: false, drawn: '' };
    for (const one of [LINUX, WINDOWS]) expect([one, await asked(browser, baseURL!, path, one, 'Noto Sans CJK SC')]).toEqual([one, nothing]);
    for (const one of [MAC, IPHONE, PHONE]) expect([one, await asked(browser, baseURL!, path, one)]).toEqual([one, nothing]);
  });
}

test('a Linux without Chinese letters asks for the list of ours only where there is Chinese', async ({ browser, baseURL }) => {
  // The first page, in three languages. A page of the reader is asked about in tests/letters.test.ts.
  for (const [path, sheet] of [['/en', false], ['/ja', false], ['/zh', true]] as const) expect([path, (await asked(browser, baseURL!, path, LINUX)).sheet]).toEqual([path, sheet]);
});

test('a line of them is as high as one of PingFang', async ({ page }) => {
  await page.goto('/read');
  const high = await page.evaluate(async () => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/faces/face-han.css' });
    await new Promise((done) => { link.onload = done; document.head.append(link); });
    // The space too, which lies in another slice: WebKit takes the height of a line from the font it has for that.
    await document.fonts.load("100px 'Chinese Fitted'", ' 雨');
    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = "100px 'Chinese Fitted'";
    const { fontBoundingBoxAscent, fontBoundingBoxDescent } = pen.measureText('雨');
    return [fontBoundingBoxAscent, fontBoundingBoxDescent].map(Math.round);
  });
  expect(high).toEqual([106, 34]);
});

test('where there are no Chinese letters at all, a page waits for them, but not for ever', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ userAgent: LINUX, baseURL });
  // Boxes are narrower than letters.
  await context.addInitScript(() => { CanvasRenderingContext2D.prototype.measureText = () => ({ width: 12 }) as TextMetrics; });
  const page = await context.newPage();
  let come = () => {};
  await page.route('**/faces/face-han.css', async (route) => { await new Promise<void>((done) => { come = done; }); await route.continue().catch(() => undefined); });
  const seen = page.locator('.prose').first();
  for (const path of ['/docs/zh/start', '/docs/zh/write']) {
    await page.goto(path, { waitUntil: 'commit' });
    await expect(seen).toBeAttached();
    await expect(seen).toBeHidden();
    if (path.endsWith('start')) come();
    await expect(seen).toBeVisible({ timeout: 6000 });
  }
  come();
  // One in Latin letters does not wait for these.
  await page.goto('/docs/en/start', { waitUntil: 'commit' });
  await expect(seen).toBeVisible({ timeout: 2000 });
  await context.close();
});

test('a page of the manual is seen once its Latin letters are there, so that no line breaks anew, but does not wait long', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) seen.push((entry as PerformanceEntry & { value: number }).value); }).observe({ type: 'layout-shift', buffered: true });
  });
  // A computer may have the same letters of its own, by whatever name. Those that stand in here are as wide as no others.
  await page.route(/\/docs\/start$|\/assets\/index-[^/]*\.css$/u, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, body: (await answer.text()).replaceAll(/(["']?)Inter Variable\1,/gu, '$&monospace,') }); });
  let come = () => {};
  await page.route('**/assets/inter-latin-wght-normal-*', async (route) => { await new Promise<void>((done) => { come = done; }); await route.continue().catch(() => undefined); });
  const words = page.locator('.prose').first();
  await page.goto('/docs/start', { waitUntil: 'commit' });
  await expect(words).toBeAttached();
  await expect(words).toBeHidden();
  come();
  await expect(words).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { seen: number[] }).seen)).toEqual([]);
  await page.goto('/docs/write', { waitUntil: 'commit' });
  await expect(words).toBeVisible({ timeout: 5000 });
  expect(await page.evaluate(() => document.fonts.check("450 16px 'Inter Variable'"))).toBe(false);
  come();
});

test('offline mode does not fetch them for everybody', async ({ request }) => {
  const files = await (await request.get('/files.json')).json() as string[];
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((name) => /fitted|face-han/u.test(name))).toEqual([]);
});
