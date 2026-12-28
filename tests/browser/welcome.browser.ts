// The first page, before somebody is in.

import type { Locator, Page } from '@playwright/test';

import { expect, FRONT, test, textOf } from './page.ts';

test('somebody comes in from the first page and goes on with its text', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Where writing\s+begins/u);
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy/en');
  // The sign of Inkstone is a ring, with nothing behind it.
  await expect(page.locator('.brand svg')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Try it' }).first().click();
  await expect(textOf(page)).toContainText('in the woods, a mile from any neighbor', FRONT);
  await expect(page).toHaveURL(/\/p\/demo-lake$/u);
});

test('what somebody writes over the headline is the post they go on with', async ({ page }) => {
  await page.goto('/en');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveAttribute('contenteditable', /./u);
  // Whoever just begins to type means the headline, and Enter leads to the line under it.
  await page.keyboard.press('S');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Soup for a rainy day');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('First, chop the leeks.');
  await page.locator('.hello').getByRole('button', { name: 'Keep writing' }).click();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveText('Soup for a rainy day', FRONT);
  await expect(textOf(page)).toContainText('First, chop the leeks.');
});

test('the bar of the first page has two things in it, and each of its links is there once', async ({ page }) => {
  await page.goto('/zh');
  const bar = page.locator('.top nav');
  await expect(bar.locator(':scope > :is(a, button)')).toHaveText(['文档', '中文']);
  await expect(bar.getByRole('link', { name: '日本語' })).toBeHidden();
  await bar.getByRole('button', { name: '语言' }).click();
  await expect(bar.getByRole('link', { name: '中文' })).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await expect(bar.getByRole('link', { name: '日本語' })).toBeHidden();
  await expect(page.locator('.foot nav a')).toHaveText(['隐私政策']);
  await bar.getByRole('button', { name: '语言' }).click();
  await bar.getByRole('link', { name: '日本語' }).click();
  await expect(page).toHaveURL(/\/ja$/u);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
});

test('scrolling on at the end of the first page leads in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en');
  await page.evaluate(() => scrollTo(0, 6.35 * innerHeight));
  await expect(page.locator('.stage')).toHaveAttribute('data-step', 'last', FRONT);
  // Nobody is taken in for having come this far.
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/en$/u);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(textOf(page)).toContainText('in the woods, a mile from any neighbor', FRONT);
});

test('the first page can be read without a script, and is as wide as a phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'zh-CN', viewport: { width: 360, height: 640 }, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  for (const name of ['自成知识库', '与好友共创', '与 AI 共创', '随手发布', '归你所有']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByText('湖中焉得更有此人').first()).toBeVisible();
  await expect(page.getByText('无需注册，打开即可协作')).toBeVisible();
  await expect(page.getByRole('link', { name: /开放源代码/u })).toHaveAttribute('href', /github\.com/u);
  await context.close();
});

for (const [where, size] of [['a desk', { width: 1280, height: 720 }], ['a phone', { width: 393, height: 760 }]] as const) test(`the first page tells its story as far as somebody has scrolled, and nothing on it jumps, on ${where}`, async ({ page }) => {
  await page.setViewportSize(size);
  await page.addInitScript(() => {
    const all = window as unknown as { moved: number };
    all.moved = 0;
    new PerformanceObserver((list) => { for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) all.moved += entry.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/zh');
  const stage = page.locator('.stage');
  const to = (screens: number) => page.evaluate((far) => scrollTo(0, far * innerHeight), screens);
  for (const [screens, step] of [[0, 'hello'], [0.4, 'dive'], [1, 'write'], [1.8, 'library'], [2.7, 'friends'], [3.5, 'agents'], [4.4, 'publish'], [5.1, 'site'], [5.8, 'yours'], [6.4, 'last']] as const) { await to(screens); await expect(stage).toHaveAttribute('data-step', step, FRONT); }
  // Whoever scrolls past what an agent suggests has not said yes to it.
  await expect(stage).toHaveAttribute('data-left', '');
  await expect(stage.locator('.mends')).not.toHaveAttribute('data-taken', '');
  expect(await page.evaluate(() => (window as unknown as { moved: number }).moved)).toBeLessThan(0.02);
});

/** The first page while it plays, and what can be done on it. */
async function plays(page: Page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en');
  const stage = page.locator('.stage');
  // Tried again and again, a click scrolls the page to have the button elsewhere, and here that is another scene.
  const press = async (button: Locator) => { await expect(button).toBeVisible(FRONT); await button.click({ force: true }); };
  return {
    stage, press,
    to: (screens: number) => page.evaluate((far) => scrollTo(0, far * innerHeight), screens),
    hand: (who: string) => stage.locator(`[data-hand="${who}"]`),
    written: (who: string) => stage.locator(`.types[data-who="${who}"] [data-there]`),
    button: (name: string) => stage.getByRole('button', { name, exact: true }),
  };
}

test('each claim of the first page has three facts, and a press on one shows it again', async ({ page }) => {
  const { stage, press, to } = await plays(page);
  await to(2.7);
  const facts = stage.locator('[data-act="friends"] .facts li');
  await expect(facts).toHaveCount(3);
  await expect(facts.nth(2)).toHaveAttribute('data-now', '', FRONT);
  await press(facts.nth(0).getByRole('button'));
  await expect(facts.nth(0)).toHaveAttribute('data-now', '');
  await expect(stage.locator('[data-panel="friends"]')).toHaveAttribute('data-open', '', FRONT);
  // And it goes on from there by itself.
  await expect(facts.nth(1)).toHaveAttribute('data-now', '', FRONT);
  await to(3.5);
  await expect(stage).toHaveAttribute('data-step', 'agents', FRONT);
  // The sign of an agent lies in the middle of its round.
  for (const who of ['claude', 'chatgpt']) {
    const middles = () => stage.locator(`[data-face="${who}"] .logo`).evaluate((round) => [round, round.firstElementChild!].map((each) => { const { x, y, width, height } = each.getBoundingClientRect(); return [Math.round(x + width / 2), Math.round(y + height / 2)]; }));
    await expect(async () => { const [round, sign] = await middles(); expect(sign).toEqual(round); }).toPass(FRONT);
  }
});

test('under the headline the end of the line changes, and stays as it is for whoever writes there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en');
  const now = page.locator('.turns [data-now]');
  await expect(now).toHaveText('of your own.');
  await expect(now).toHaveText('for what you know.', FRONT);
  await expect(now).toHaveText('for collaboration.', FRONT);
  // What stands there is what they go on with, and nothing of what stood there before.
  const about = page.locator('[data-writes="about"]');
  await about.click();
  await expect(about).toHaveText(/^A writing workspace (?:of your own|for what you know|for collaboration|with AI|for publishing)\.$/u);
  const stands = await about.innerText();
  await page.keyboard.press('End');
  await page.keyboard.type(' And tea.');
  await expect(about).toHaveText(`${stands} And tea.`);
  await page.waitForTimeout(3500);
  await expect(about).toHaveText(`${stands} And tea.`);
});

test('the library of the first page has pages inside pages, a link that both ends know of, and a search', async ({ page }) => {
  const { stage, press, to } = await plays(page);
  await to(1.8);
  const [found, inside] = [stage.locator('.find p:not([hidden]) b'), stage.locator('.side').getByText('Boards', { exact: true })];
  await expect(inside).toBeVisible(FRONT);
  await expect(stage.locator('.peek')).toContainText('Walden Pond');
  await expect(stage.locator('.desk')).toHaveAttribute('data-known', '', FRONT);
  // It looks for something by itself, and then for whatever somebody else wants to know.
  await expect(found).toHaveText(['Walden', 'The pond in winter', 'The bean-field'], FRONT);
  const field = stage.getByRole('textbox', { name: 'Search' });
  await field.fill('shanty');
  await expect(found).toHaveText(['Boards']);
  await field.fill('Wi-Fi');
  await expect(found).toHaveCount(0);
  await expect(stage.locator('.find').getByText('No results')).toBeVisible();
  await field.press('Escape');
  await expect(field).toBeHidden();
  await press(stage.locator('.side summary').filter({ hasText: 'The house' }));
  await expect(inside).toBeHidden();
  await press(stage.locator('.side').getByRole('button', { name: 'Search' }));
  await expect(field).toBeFocused();
});

test('without a net the text on the first page goes on being written, and the other device has it once there is one again', async ({ page }) => {
  const { stage, press, to, written, button } = await plays(page);
  const kept = stage.locator('.types[data-who="you"] [data-kept]').last();
  const far = stage.locator('.far-screen [data-far] > :first-child').last();
  const last = 'Washing and mending were done out of the house,';
  await to(1);
  // At first the net goes away by itself. Whoever presses the sign has it back, or takes it away for longer.
  await expect(stage).toHaveAttribute('data-net', 'off', FRONT);
  await press(button('Offline mode'));
  // It could have come back in the very moment of the press. From now on it stays as they say, and is so at once.
  const net = async () => await stage.getAttribute('data-net');
  const said = await net();
  await button('Offline mode').click({ force: true });
  expect(await net()).not.toBe(said);
  if (await net() === 'on') await button('Offline mode').click({ force: true });
  expect(await net()).toBe('off');
  await expect(kept).toHaveText(last, FRONT);
  await expect(far).toBeEmpty();
  await press(button('Offline mode'));
  await expect(stage).toHaveAttribute('data-net', 'on');
  await expect(far).toHaveText(last, FRONT);
  await expect(written('you').last()).toHaveText(last);
  await expect(kept).toBeEmpty();
});

test('on the first page friends come to write as far as they are let, and so does whoever is asked by name', async ({ page }) => {
  const { stage, press, to, hand, written, button } = await plays(page);
  await to(2.7);
  for (const who of ['mate', 'guest']) await expect(hand(who)).toHaveAttribute('data-seen', '', FRONT);
  await expect(written('mate')).toHaveText('by me. You’re welcome.', FRONT);
  // Who may only read has written nothing, and the other has all the same.
  await press(button('Share'));
  const lent = (who: string) => stage.locator(`[data-lent="${who}"]`);
  const lets = async (who: string, what: string) => { await press(lent(who).locator('button')); await press(stage.locator('.menu').getByRole('button', { name: what, exact: true })); };
  await lets('mate', 'Read');
  await expect(written('mate')).toBeEmpty(FRONT);
  await expect(written('guest')).toHaveText('on my land.', FRONT);
  await lets('mate', 'Edit');
  await expect(written('mate')).toHaveText('by me. You’re welcome.', FRONT);
  await stage.getByRole('textbox', { name: 'Name or email' }).fill('Melville');
  await page.keyboard.press('Enter');
  await expect(lent('friend-0')).toContainText('Melville');
  await expect(hand('friend-0')).toHaveAttribute('data-seen', '', FRONT);
});

test('what a friend says beside their pointer can be read whole, on a phone too', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 760 });
  const { to, hand } = await plays(page);
  await to(2.7);
  const said = hand('mate').locator('[data-on] i');
  await expect(async () => {
    const [shown, needs, ends] = await said.evaluate((line) => [line.clientWidth, line.scrollWidth, line.closest('.tag')!.getBoundingClientRect().right], undefined, { timeout: 500 });
    expect(needs).toBeGreaterThan(100);
    expect(shown).toBe(needs);
    expect(ends).toBeLessThanOrEqual(393);
  }).toPass(FRONT);
});

test('what the agents found on the first page is up to whoever reads it, and goes out as they left it', async ({ page }) => {
  const { stage, press, to, hand, button } = await plays(page);
  await to(3.5);
  // They wait for a yes, and who it is about comes to hear it.
  await press(button('Accept'));
  await expect(stage.locator('.mends')).toHaveAttribute('data-taken', '', FRONT);
  await expect(hand('mate')).toHaveAttribute('data-seen', '', FRONT);
  await to(4.4);
  await press(stage.locator('[data-panel="publish"]').getByRole('button', { name: 'Publish' }));
  await expect(stage).toHaveAttribute('data-step', 'site', FRONT);
  await expect(stage.locator('.post').getByText('near Mom', { exact: true })).toBeVisible();
  await press(button('Photos'));
  await expect(stage).toHaveAttribute('data-look', 'photos');
});

test('a line that somebody puts under the text of the first page goes out with it, and is there when they are in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en');
  const stage = page.locator('.stage');
  const to = (screens: number) => page.evaluate((far) => scrollTo(0, far * innerHeight), screens);
  await to(2.7);
  const line = stage.getByRole('textbox', { name: 'Add a line of your own' });
  await expect(line).toBeVisible(FRONT);
  await line.click({ force: true });
  await page.keyboard.type('Room for one more?');
  await page.keyboard.press('Enter');
  await to(5.1);
  await expect(stage).toHaveAttribute('data-step', 'site', FRONT);
  await expect(stage.locator('.post')).toContainText('Room for one more?');
  await to(5.8);
  await expect(stage).toHaveAttribute('data-step', 'yours', FRONT);
  await page.locator('.top').getByRole('button').first().click({ force: true });
  await expect(textOf(page)).toContainText('Room for one more?', FRONT);
  await expect(page).toHaveURL(/\/p\/demo-lake$/u);
});

test('the headline has one caret, before and after somebody puts it there', async ({ page }) => {
  await page.goto('/en');
  const title = page.getByRole('heading', { level: 1 });
  const printed = await title.evaluate((element) => { const { width, height } = getComputedStyle(element.querySelector('.line:last-child')!, '::after'); return [width, height].map(parseFloat); });
  await title.click();
  await page.keyboard.press('End');
  const drawn = page.locator('.own-caret[data-on]');
  await expect(drawn).toBeAttached();
  const size = await drawn.evaluate((element) => { const { width, height } = getComputedStyle(element); return [width, height].map(parseFloat); });
  for (const at of [0, 1]) expect(Math.abs(size[at]! - printed[at]!)).toBeLessThan(0.6);
});
