// A page that must not break: whatever goes wrong in it while a test runs fails that test.

import { expect, test as base, type BrowserContext, type Page, type Request } from '@playwright/test';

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
    // Whether others answer today says nothing about this. The service worker asks for pictures by itself, which only the context hears of.
    await page.context().route((url) => url.origin !== baseURL, (route) => route.abort());
    watchRequests(page);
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

/** What `quiet` goes by. A page of a test has it; one that a test opens itself is given it before it goes anywhere. */
const requests = new WeakMap<Page, { open: Set<Request>; changed: number }>();
export function watchRequests(page: Page): void {
  const now = { open: new Set<Request>(), changed: Date.now() };
  requests.set(page, now);
  let leaving = false;
  page.on('request', (request) => { leaving ||= request.isNavigationRequest() && request.frame() === page.mainFrame(); now.open.add(request); now.changed = Date.now(); });
  const over = (request: Request) => { if (now.open.delete(request)) now.changed = Date.now(); };
  page.on('requestfinished', over);
  page.on('requestfailed', over);
  // Of what the page before was fetching Firefox does not always say that it ended.
  page.on('framenavigated', (frame) => { if (leaving && frame === page.mainFrame()) { leaving = false; now.open.clear(); now.changed = Date.now(); } });
}
/** Nothing has been fetched for half a second. Playwright's own `networkidle` now and then never comes in Firefox and WebKit, in Firefox though every request had ended. */
export async function quiet(page: Page): Promise<void> {
  const now = requests.get(page)!;
  await expect.poll(() => now.open.size === 0 && Date.now() - now.changed >= 500, { message: 'the page goes on fetching', timeout: 30_000, intervals: [100] }).toBe(true);
}

/** The water on the first page is drawn with WebGL. Without a graphics card, and with others beside it, that holds up the page for longer than anything else takes. */
export const FRONT = { timeout: 40_000 };

/** The text that can be written in. */
export const textOf = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });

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

/** A computer that has no Chinese letters of its own by what it says it is. Playwright has WebKit say it is a Mac, which has. */
export const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
/** Of the Chinese fonts that the site looks for (core/src/shared/fitted.ts), only `font` is on this computer, or none. */
export const onlyWith = (context: BrowserContext, font = '') => context.addInitScript((name) => {
  const { measureText } = CanvasRenderingContext2D.prototype;
  CanvasRenderingContext2D.prototype.measureText = function (this: CanvasRenderingContext2D, text) { return text === 'mmmiiiWWW' ? { width: name && this.font.includes(name) ? 2 : 1 } as TextMetrics : measureText.call(this, text); };
}, font);
