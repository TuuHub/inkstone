// Nothing answers: neither the server nor anybody else. The app is opened anew.

import { expect, test, textOf } from './page.ts';

test('with offline mode everything is there without a network', async ({ inside: page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'In the others Playwright cuts the line before the service worker is asked, or not for the WebSocket');
  test.slow();
  await page.goto('/settings/write');
  await page.getByRole('switch', { name: 'Offline mode' }).click();
  await expect(page.getByText('Ready to use offline')).toBeVisible({ timeout: 60_000 });

  // Another face, put on only now: no text changes with it.
  const kept = () => page.evaluate(async () => (await (await caches.open('offline')).keys()).map(({ url }) => new URL(url).pathname));
  expect(await kept()).not.toContain('/face/77.svg');
  await page.goto('/settings/account');
  await page.evaluate(async () => {
    const { person } = await (await fetch('/api/me')).json() as { person: { name: string; email: string } };
    await fetch('/api/account', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: person.name, email: person.email, avatar: '/face/77.svg' }) });
  });
  await expect.poll(kept).toContain('/face/77.svg');
  await context.setOffline(true);

  // A post nobody has opened here, with its pictures.
  await page.goto('/p/demo-trip');
  await expect(textOf(page)).not.toBeEmpty();
  await expect(async () => {
    const pictures = await page.evaluate(() => [...document.images].filter(({ src }) => src.includes('/media/')).map(({ complete, naturalWidth }) => complete && naturalWidth > 0));
    expect(pictures.length).toBeGreaterThan(0);
    expect(pictures).not.toContain(false);
  }).toPass();
  // Letters nobody has needed yet.
  expect(await page.evaluate(async () => { await document.fonts.load('16px "LXGW WenKai"', '雨'); return (await caches.match([...(await (await caches.open('offline')).keys())].find(({ url }) => url.includes('lxgw'))!))?.ok; })).toBe(true);

  await page.goto('/');
  await page.getByRole('main').waitFor();
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Up in the air');
  await textOf(page).click();
  await page.keyboard.type('No line at all.');
  await expect(page.getByRole('button', { name: 'Offline, saved here' })).toBeVisible();
  await page.reload();
  await expect(textOf(page)).toContainText('No line at all.');

  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible({ timeout: 40_000 });

  // Off again: the downloads go, what was written does not.
  await page.goto('/settings/write');
  await page.getByRole('switch', { name: 'Offline mode' }).click();
  await expect.poll(() => page.evaluate(() => caches.has('offline'))).toBe(false);
  await context.setOffline(true);
  await page.goto('/drafts');
  await expect(page.getByRole('main').getByRole('link', { name: 'Up in the air' }).first()).toBeVisible();
});

test('nobody else is asked for a picture while a test runs, by the service worker either', async ({ inside: page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only there Playwright hears what a service worker asks for');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  const refused = context.waitForEvent('requestfailed', (request) => request.url().startsWith('https://elsewhere.invalid/') && Boolean(request.serviceWorker()));
  await page.evaluate(() => { new Image().src = 'https://elsewhere.invalid/picture.png'; });
  // Had it gone out, the name would not have been found.
  expect((await refused).failure()?.errorText).toBe('net::ERR_FAILED');
});
