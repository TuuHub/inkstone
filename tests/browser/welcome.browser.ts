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
  const press = async (button: Locator) => {
    await expect(button).toBeVisible(FRONT);
    // What stands over it may still grow.
    let was = '';
    await expect.poll(async () => { const now = JSON.stringify(await button.boundingBox()); const rests = now === was; was = now; return rests; }, { ...FRONT, intervals: [120] }).toBe(true);
    await button.click({ force: true });
  };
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

test.describe('with a finger', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can be told to push as a finger does');
  test.use({ viewport: { width: 440, height: 836 }, hasTouch: true, isMobile: true, contextOptions: { reducedMotion: 'no-preference' } });

  /** What moves comes once the stone is seen. */
  const moves = (page: Page) => expect(page.locator('.by-hand path').first()).toBeAttached(FRONT);
  /** To one of the places, by the keys: before the first is the headline. */
  const goTo = async (page: Page, at: number) => {
    await moves(page);
    await page.keyboard.press('Home');
    for (let step = 0; step < at; step++) await page.keyboard.press('PageDown');
  };
  /** So many pixels in so many thousandths of a second, and gone. */
  const pushes = async (page: Page) => {
    const finger = await page.context().newCDPSession(page);
    return async (far: number, took = 60) => {
      const [from, steps] = [far > 0 ? 760 : 160, 6];
      let time = Date.now() / 1000;
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: from }], timestamp: time });
      for (let step = 1; step <= steps; step++) { time += took / steps / 1000; await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: from - far * step / steps }], timestamp: time }); }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: time + 0.005 });
    };
  };

  test('one push on the first page leads to the next thing that is shown, however hard it was', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    const push = await pushes(page);
    const fact = (of: string) => stage.locator(`[data-act="${of}"] [data-now] b`);
    await moves(page);
    await push(140, 90);
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    await goTo(page, 3);
    await expect(fact('write')).toHaveText(['完整版本历史'], FRONT);
    await push(620, 60);
    await expect(stage).toHaveAttribute('data-step', 'library', FRONT);
    // What is told by itself is not told again: the next push leads to what comes after it.
    await expect(fact('library')).toHaveText(['全文搜索'], FRONT);
    await push(300);
    await expect(stage).toHaveAttribute('data-step', 'friends', FRONT);
    await goTo(page, 16);
    await expect(stage).toHaveAttribute('data-step', 'site', FRONT);
    for (const [far, took, step] of [[620, 60, 'yours'], [-620, 60, 'site'], [150, 60, 'yours'], [300, 200, 'last'], [-300, 60, 'yours'], [60, 400, 'yours']] as const) {
      await push(far, took);
      await expect(stage).toHaveAttribute('data-step', step, FRONT);
      await page.waitForTimeout(700);
      await expect(stage).toHaveAttribute('data-step', step);
    }
  });

  for (const lifted of ['before', 'after']) test(`whoever pushes the first page before all of it is there is led on once it is, and lifts the finger ${lifted}`, async ({ page }) => {
    let [there, held] = [() => {}, 0];
    const waits = new Promise<void>((resolve) => { there = resolve; });
    await page.route(/\.avif(?:\?|$)/u, async (route) => { held += 1; await waits; await route.continue(); });
    await page.goto('/zh', { waitUntil: 'commit' });
    // From then on it is heard. Until the first frame has come, Chromium counts a touch that a test sends at the scale of the empty page before: 700 is heard as 314, and the push up as one down. Nobody pushes what they do not see yet.
    await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('contenteditable', /./u, FRONT);
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length, undefined, FRONT);
    expect(held, 'the picture of the stone is held back').toBeGreaterThan(0);
    const finger = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    await touch('touchStart', 700);
    for (const y of [600, 500]) await touch('touchMove', y);
    if (lifted === 'before') await touch('touchEnd');
    there();
    await moves(page);
    if (lifted === 'after') await touch('touchEnd');
    await expect(page.locator('.stage')).toHaveAttribute('data-step', 'write', FRONT);
  });

  test('what goes on by itself on the first page never leaves it empty, and scrolls nothing', async ({ page }) => {
    await page.goto('/zh');
    await goTo(page, 4);
    const fact = page.locator('[data-act="library"] [data-now] b');
    await expect(fact).toHaveText(['无限层级'], FRONT);
    for (const what of ['.desk', '[data-act="library"] h2']) await expect(page.locator(what)).toHaveCSS('opacity', '1', FRONT);
    // Safari shows a white page for a moment when it is scrolled by itself, and scrolls back.
    const seen = page.evaluate(() => new Promise<{ least: number; scrolled: number }>((resolve) => {
      let [least, scrolled] = [1, 0];
      const began = performance.now();
      const look = () => {
        const there = (what: string) => Math.max(0, ...[...document.querySelectorAll(what)].map((element) => Number(getComputedStyle(element).opacity)));
        least = Math.min(least, there('[data-act="library"] .line'), there('[data-act="library"] li[data-now]'), there('[data-act="library"]'), there('.desk'));
        scrolled = Math.max(scrolled, scrollY);
        if (performance.now() - began > 6000) resolve({ least, scrolled }); else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }));
    await expect(fact).toHaveText(['全文搜索'], FRONT);
    const { least, scrolled } = await seen;
    expect(least).toBeGreaterThan(0.4);
    expect(scrolled).toBe(0);
    await expect(fact).toHaveText(['全文搜索']);
  });

  test('nothing on the first page goes on by itself under a finger, and a push at that moment is not counted twice', async ({ page }) => {
    await page.goto('/zh');
    const push = await pushes(page);
    await goTo(page, 4);
    const fact = page.locator('[data-act="library"] [data-now] b');
    await expect(fact).toHaveText(['无限层级'], FRONT);
    const finger = await page.context().newCDPSession(page);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 500 }] });
    // By itself it would be gone after 2.3 seconds.
    await page.waitForTimeout(4000);
    await expect(fact).toHaveText(['无限层级']);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(500);
    await expect(fact).toHaveText(['无限层级']);
    // Catch the start of the turn. Both facts are still there when a push would already lead to the third.
    await page.waitForFunction(() => document.querySelector('[data-act="library"] [data-fact="1"][data-now]'), undefined, FRONT);
    await expect(fact).toHaveCount(2, FRONT);
    await push(300);
    await page.waitForTimeout(900);
    await expect(fact).toHaveText(['双向链接']);
    await expect(fact).toHaveText(['全文搜索'], FRONT);
  });

  test('what is shown on the first page goes along with a finger, turns under it, and turns back with it', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    await goTo(page, 3);
    await expect(stage.locator('[data-act="write"] [data-now] b')).toHaveText(['完整版本历史'], FRONT);
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    const finger = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    /** How far from its place, and how much of it is there. */
    const lies = (what: string) => stage.locator(what).first().evaluate((element) => { const { transform, opacity } = getComputedStyle(element); return [Math.round(new DOMMatrix(transform).f * 10) / 10 + 0, Number(opacity)] as const; });
    const rests = (of: string) => expect.poll(async () => [...await lies(`[data-act="${of}"] .line`), ...await lies('.desk')], FRONT).toEqual([0, 1, 0, 1]);
    await rests('write');
    let at = 700;
    await touch('touchStart', at);
    const drag = async (y: number) => { while (at !== y) { at += Math.sign(y - at) * Math.min(20, Math.abs(y - at)); await touch('touchMove', at); } };
    await drag(620);
    // The claim goes up as far as the finger has gone, the window hangs from it, and what comes next is there already.
    await expect(async () => {
      const [[claim, there], [next], [desk]] = [await lies('[data-act="write"] .line'), await lies('[data-act="library"] .line'), await lies('.desk')];
      expect(claim).toBeLessThan(-8);
      expect(there).toBeLessThan(1);
      expect(next - claim).toBeGreaterThan(40);
      expect(desk).toBeLessThan(-8);
    }).toPass(FRONT);
    await expect(stage).toHaveAttribute('data-step', 'write');
    // Not only once it is let go.
    await drag(520);
    await expect(stage).toHaveAttribute('data-step', 'library', FRONT);
    await expect(stage.locator('[data-act="library"] [data-now] b')).toHaveText(['无限层级']);
    await drag(640);
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    // What stood over the text the last time is gone at once.
    await touch('touchEnd');
    await rests('write');
    await page.keyboard.press('PageUp');
    await expect(stage.locator('[data-act="write"] [data-now] b')).toHaveText(['实时同步'], FRONT);
    await expect(stage.locator('[data-panel="write"]')).toBeHidden({ timeout: 1000 });
  });

  test('on a phone the first page goes on behind the bars of the browser, in the colour that it has there', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    const looks = () => page.evaluate(() => {
      const colour = (of: Element) => getComputedStyle(of).backgroundColor;
      return {
        below: ['.whole', '.water', '.paper', '.pool', '.hill', '.desk'].map((what) => document.querySelector(what)!.getBoundingClientRect().bottom - innerHeight),
        // Safari takes one colour of whatever stays in its place, and lays that behind its bars.
        stays: [...document.querySelectorAll('body, body *')].filter((element) => element.checkVisibility() && ['fixed', 'sticky'].includes(getComputedStyle(element).position)).map(({ className }) => String(className)),
        stage: document.querySelector('.stage')!.getBoundingClientRect().top,
        other: document.querySelector('.far-screen')!.getBoundingClientRect().bottom - innerHeight,
        page: colour(document.documentElement), body: colour(document.body), ground: colour(document.querySelector('.whole')!), paper: colour(document.querySelector('.paper')!),
        said: [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(({ content }) => content),
      };
    });
    const reaches = async (at: number, step: string, on: 'ground' | 'paper') => {
      await goTo(page, at);
      await expect(stage).toHaveAttribute('data-step', step, FRONT);
      await expect(async () => {
        const now = await looks();
        for (const below of now.below) expect(below).toBeGreaterThanOrEqual(100);
        expect(now.stays).toEqual([]);
        expect(now.stage).toBe(0);
        expect(now.body).toBe('rgba(0, 0, 0, 0)');
        expect(now.page).toBe(now[on]);
        expect(now.said).toEqual([now[on], now[on]]);
        // The other device stands above them.
        if (step === 'write') expect(now.other).toBeLessThan(0);
      }).toPass(FRONT);
    };
    await reaches(0, 'hello', 'ground');
    await reaches(1, 'write', 'paper');
    await reaches(16, 'site', 'paper');
    await reaches(18, 'last', 'ground');
  });

  test('the app on the first page has the round buttons that it has on a phone, and the other device is full', async ({ page }) => {
    await page.goto('/zh');
    await goTo(page, 3);
    await expect(page.locator('[data-far-mend] + [data-far] > :first-child, [data-far] > :first-child').last()).not.toBeEmpty(FRONT);
    for (const button of await page.locator('.desk :is(.desk-does, .publish, .choice button, .lend-ask button)').all()) {
      const [round, high] = await button.evaluate((element) => [parseFloat(getComputedStyle(element).borderTopLeftRadius), (element as HTMLElement).offsetHeight] as const);
      expect(round, await button.textContent() ?? '').toBeGreaterThanOrEqual(high / 2 - 0.1);
    }
    // As long as an iPhone is, and written on from top to bottom.
    const [ratio, full] = await page.locator('.glass').evaluate((glass) => {
      const [screen, last] = [glass.getBoundingClientRect(), glass.querySelector('p:last-child')!.getBoundingClientRect()];
      return [(glass.parentElement as HTMLElement).offsetHeight / (glass.parentElement as HTMLElement).offsetWidth, (last.bottom - screen.top) / screen.height];
    });
    expect(ratio).toBeCloseTo(2.09, 1);
    expect(full).toBeGreaterThan(0.8);
    expect(full).toBeLessThan(0.98);
  });
});
