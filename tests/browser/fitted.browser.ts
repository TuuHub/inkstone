// The Chinese letters that come with Inkstone (src/parts/fitted.ts), which every computer is set in, and no iPhone.

import { expect, test } from './page.ts';

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const WINDOWS = LINUX.replace('X11; Linux x86_64', 'Windows NT 10.0; Win64; x64');

for (const path of ['/docs/zh/start', '/read']) {
  test(`every computer is set in ours, whatever it has of its own: ${path}`, async ({ browser, baseURL }) => {
    for (const userAgent of [LINUX, WINDOWS]) {
      const context = await browser.newContext({ userAgent, baseURL });
      const page = await context.newPage();
      const sheet = page.waitForRequest('**/faces/face-han.css');
      await page.goto(path);
      await sheet;
      await expect.poll(() => page.evaluate(async () => (await document.fonts.load("420 16px 'Chinese Fitted'", '\u96e8')).map(({ weight, status }) => `${weight} ${status}`).join())).toBe('1 499 loaded');
      await context.close();
    }
  });
}

test('an iPhone keeps its own letters, and is not sent the list of ours', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  // It is known by what only Safari there knows.
  await context.addInitScript(() => { const asked = CSS.supports.bind(CSS); CSS.supports = ((...of: [string]) => String(of[0]) === '-webkit-touch-callout' || asked(...of)) as typeof CSS.supports; });
  const page = await context.newPage();
  const sheets: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/faces/face-han.css')) sheets.push(page.url()); });
  for (const path of ['/docs/zh/start', '/read', '/zh']) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', /^zh/u);
    expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter(({ family }) => family.includes('Chinese Fitted')).length; }), path).toBe(0);
    // Without them it is the next in the row, and those are the computer's own.
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily), path).toMatch(/Chinese Fitted"?, -apple-system, "?PingFang SC/u);
  }
  expect(sheets).toEqual([]);
  await context.close();
});

test('the first page asks for the list of them only where it is in Chinese', async ({ page }) => {
  const sheets: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/faces/face-han.css')) sheets.push(new URL(page.url()).pathname); });
  for (const path of ['/en', '/ja', '/zh']) { await page.goto(path); await page.waitForLoadState('load'); }
  await expect.poll(() => sheets).toEqual(['/zh']);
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
