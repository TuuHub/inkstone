import { expect, test, textOf } from './page.ts';

test('a widget in somebody\'s page goes dark with it, however the page does that', async ({ inside, browser, baseURL }) => {
  const src = (await textOf(inside).locator('iframe').first().getAttribute('src'))!;
  // Without the app's service worker, which would answer for every page here.
  const context = await browser.newContext({ baseURL, colorScheme: 'light', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.route('/elsewhere', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><body style="background: white"><iframe data-widget src="${src}" sandbox="allow-scripts"></iframe><script src="/widgets.js"></script>` }));
  await page.goto('/elsewhere');
  const widget = page.frameLocator('iframe').locator('html');
  await expect(widget).toHaveAttribute('data-theme', 'light');
  await page.evaluate(() => { document.body.style.background = 'black'; });
  await expect(widget).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => { document.body.style.background = ''; document.documentElement.setAttribute('style', 'background: white'); });
  await expect(widget).toHaveAttribute('data-theme', 'light');
  await context.close();
});
