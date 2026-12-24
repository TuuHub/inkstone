// A page that must not break: whatever goes wrong in it while a test runs fails that test.

import { expect, test as base, type Page } from '@playwright/test';

export { expect };
/** Keeps others away from a page, and puts into `wrong` whatever goes wrong in it. */
export async function watch(page: Page, origin: string, wrong: string[]): Promise<void> {
  // Whether others answer today says nothing about this.
  await page.route((url) => url.origin !== origin, (route) => route.abort());
  page.on('pageerror', (error) => wrong.push(error.message));
  // React says here what broke a part of the page. An address that is not there is for the test to notice, and so is a network that is not.
  page.on('console', (said) => { if (said.type() === 'error' && !/^Failed to load resource|^WebSocket connection .*ERR_INTERNET_DISCONNECTED/u.test(said.text())) wrong.push(said.text()); });
}

export const test = base.extend<{ inside: Page }>({
  page: async ({ page, baseURL }, use) => {
    const wrong: string[] = [];
    await watch(page, new URL(baseURL!).origin, wrong);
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
    await expect(textOf(page)).toContainText('Inkstone is a writing app');
    await use(page);
  },
});

/** The text that can be written in. */
export const textOf = (page: Page) => page.getByRole('textbox', { name: 'Text', exact: true });
