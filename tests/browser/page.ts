// A page that must not break: whatever goes wrong in it while a test runs fails that test.

import { expect, test as base, type Page } from '@playwright/test';

export { expect, type Page };

/** What a browser says of a page that is fine: what it does not know, and what it was still fetching for one that has just been left. */
const FINE: Record<string, RegExp> = {
  chromium: /^WebSocket connection .*ERR_INTERNET_DISCONNECTED/u,
  // 2152398850 is NS_BINDING_ABORTED. A picture that broke off is fine from elsewhere: the app itself is at http: here.
  firefox: /downloadable font: download failed.*status=2152398850|A ServiceWorker intercepted the request and encountered an unexpected error|^error loading dynamically imported module|"Image corrupt or truncated\." \{file: "https:/u,
  webkit: /^FetchEvent\.respondWith received an error: TypeError: Load failed|^Fetch API cannot load|^Viewport argument key "interactive-widget" not recognized|^Cache API operation failed: Context is stopped|^TypeError: Importing a module script failed|^ResizeObserver loop completed/u,
};
export const test = base.extend<{ inside: Page }>({
  page: async ({ page, baseURL, browserName }, use) => {
    // Without a window WebKit says of every place of the pointer that it is 0, 0 on the screen, so that it seems never to move.
    if (browserName === 'webkit') await page.addInitScript(() => { for (const [name, of] of [['screenX', 'clientX'], ['screenY', 'clientY']] as const) Object.defineProperty(MouseEvent.prototype, name, { get(this: MouseEvent) { return this[of]; } }); });
    // Firefox says of an error only that it is an object.
    if (browserName === 'firefox') await page.addInitScript(() => { const say = console.error; console.error = (...of: unknown[]) => { say(...of.map((one) => (one instanceof Error ? one.message : one))); }; });
    // Whether others answer today says nothing about this.
    await page.route((url) => url.origin !== baseURL, (route) => route.abort());
    const wrong: string[] = [];
    const fine = (words: string) => /^Failed to load resource/u.test(words) || FINE[browserName]!.test(words);
    page.on('pageerror', ({ message }) => { if (!fine(message)) wrong.push(message); });
    // React says here what broke a part of the page. An address that is not there is for the test to notice, and so is a network that is not.
    page.on('console', (said) => { if (said.type() === 'error' && !fine(said.text())) wrong.push(said.text()); });
    await use(page);
    expect(wrong).toEqual([]);
  },
  /** In the app, with a copy of the demo of one's own. */
  inside: async ({ page, baseURL }, use) => {
    // Not through the door: its water is drawn with WebGL, which takes a machine without a graphics card half a minute for four at once.
    const { origin } = new URL(baseURL!);
    // An address of its own, as strangers have: one address may only begin so many copies in an hour.
    const from = `test-${crypto.randomUUID()}`;
    const made = await page.request.post('/api/demo', { headers: { origin, 'x-test-from': from }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } });
    expect(made.status(), await made.text()).toBe(200);
    await page.goto('/p/demo-start');
    await expect(textOf(page)).toContainText('Inkstone is where you write');
    await use(page);
  },
});

/** The text that can be written in. */
export const textOf = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });

/** The bar over chosen words, the + and the handle, which are away until somebody wants them. */
export async function wantTools(page: Page): Promise<void> {
  const set = await page.request.patch('/api/account/prefs', { headers: { origin: new URL(page.url()).origin }, data: { tools: true } });
  expect(set.status()).toBe(200);
}

/** Chromium lets nobody copy in a test unless it is allowed to; the others know no such thing. */
export async function letCopy(page: Page): Promise<void> {
  if (isChromium(page)) await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
}
/** What was copied. Only Chromium tells when it is asked; elsewhere it is pasted, as somebody would, and in what is open, which would close behind them. */
export async function copied(page: Page): Promise<string> {
  if (isChromium(page)) return page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => { const field = Object.assign(document.createElement('textarea'), { id: 'pasted' }); (document.querySelector('[role="dialog"]') ?? document.body).append(field); field.focus(); });
  await page.keyboard.press('ControlOrMeta+v');
  const field = page.locator('#pasted');
  await expect(field).not.toHaveValue('');
  const words = await field.inputValue();
  await field.evaluate((element) => element.remove());
  return words;
}
const isChromium = (page: Page) => page.context().browser()?.browserType().name() === 'chromium';
