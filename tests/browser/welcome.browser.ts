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

  test('one push on the first page leads to the next thing that is shown, however hard it was', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    const finger = await page.context().newCDPSession(page);
    /** So many pixels in so many thousandths of a second, and gone. */
    const push = async (far: number, took = 60) => {
      const [from, steps] = [far > 0 ? 760 : 160, 6];
      let time = Date.now() / 1000;
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: from }], timestamp: time });
      for (let step = 1; step <= steps; step++) { time += took / steps / 1000; await finger.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: from - far * step / steps }], timestamp: time }); }
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: time + 0.005 });
    };
    const place = () => page.evaluate(() => scrollY / innerHeight);
    /** At places from which nothing goes on by itself. */
    const restsAt = async (at: number, step: string) => {
      await expect(stage).toHaveAttribute('data-step', step, FRONT);
      await expect.poll(async () => Math.abs(await place() - at) < 0.01, FRONT).toBe(true);
    };
    // While it still glides it would glide on from wherever it is put.
    const goTo = async (at: number) => {
      let was = -1;
      await expect.poll(async () => { const now = await place(); const rests = now === was && Math.abs(now - Math.round(now)) < 0.01; was = now; return rests; }, { ...FRONT, intervals: [150] }).toBe(true);
      await page.evaluate((screens) => scrollTo(0, screens * innerHeight), at);
    };
    await expect(page.locator('.stop')).toHaveCount(20);
    await push(140, 90);
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    await goTo(3);
    await restsAt(3, 'write');
    await push(620, 60);
    await expect(stage).toHaveAttribute('data-step', 'library', FRONT);
    // What is told by itself is not told again: the next push leads to what comes after it.
    await expect(stage.locator('[data-act="library"] [data-now] b')).toHaveText('全文搜索', FRONT);
    await restsAt(6, 'library');
    await push(300);
    await expect(stage).toHaveAttribute('data-step', 'friends', FRONT);
    await goTo(16);
    await restsAt(16, 'site');
    for (const [far, took, at, step] of [[620, 60, 17, 'yours'], [-620, 60, 16, 'site'], [150, 60, 17, 'yours'], [300, 200, 18, 'last'], [-300, 60, 17, 'yours'], [60, 400, 17, 'yours']] as const) {
      await push(far, took);
      await page.waitForTimeout(400);
      await restsAt(at, step);
    }
  });

  test('what is shown on the first page goes along with a finger, turns under it, and turns back with it', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    await expect(page.locator('.stop')).toHaveCount(20);
    await page.evaluate(() => scrollTo(0, 3 * innerHeight));
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    await expect(stage.locator('[data-act="write"] [data-now] b')).toHaveText('完整版本历史', FRONT);
    const finger = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    let at = 700;
    await touch('touchStart', at);
    const goTo = async (y: number) => { while (at !== y) { at += Math.sign(y - at) * Math.min(20, Math.abs(y - at)); await touch('touchMove', at); } };
    /** How far from its place, and how much of it is there. */
    const held = (what: string) => stage.locator(what).evaluate((element) => { const { transform, opacity } = getComputedStyle(element); return [new DOMMatrix(transform).f, Number(opacity)] as const; });
    await goTo(600);
    await expect(async () => {
      const [words, there] = await held('[data-act="write"]');
      expect(words).toBeLessThan(-8);
      expect(there).toBeLessThan(0.8);
      expect((await held('.desk'))[0]).toBeLessThan(-8);
    }).toPass(FRONT);
    await expect(stage).toHaveAttribute('data-step', 'write');
    // Not only once it is let go.
    await goTo(520);
    await expect(stage).toHaveAttribute('data-step', 'library', FRONT);
    await expect(stage.locator('[data-act="library"] [data-now] b')).toHaveText('无限层级');
    expect((await held('[data-act="library"]'))[0]).toBeGreaterThan(30);
    await expect.poll(async () => Math.abs((await held('.desk'))[0]), FRONT).toBeLessThan(0.1);
    await goTo(600);
    await expect(stage).toHaveAttribute('data-step', 'write', FRONT);
    await goTo(700);
    await touch('touchEnd');
    await expect.poll(async () => [...await held('[data-act="write"]'), (await held('.desk'))[0]], FRONT).toEqual([0, 1, 0]);
  });

  test('on a phone the first page goes on behind the bars of the browser, in the colour that it has there', async ({ page }) => {
    await page.goto('/zh');
    const stage = page.locator('.stage');
    await expect(page.locator('.stop')).toHaveCount(20);
    const looks = () => page.evaluate(() => {
      const at = (what: string) => { const { top, bottom } = document.querySelector(what)!.getBoundingClientRect(); return { above: -top, below: bottom - innerHeight }; };
      const colour = (of: Element) => getComputedStyle(of).backgroundColor;
      return { all: ['.whole', '.water', '.paper', '.pool', '.hill'].map(at), stage: at('.stage'), desk: at('.desk').below, page: colour(document.documentElement), ground: colour(document.querySelector('.whole')!), paper: colour(document.querySelector('.paper')!), said: [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(({ content }) => content) };
    });
    // Safari puts one colour behind its bars for whatever stays in its place and is hardly larger than the window, so it has to be larger by a good part.
    const reaches = async (screens: number, step: string, on: 'ground' | 'paper') => {
      await page.evaluate((far) => scrollTo(0, far * innerHeight), screens);
      await expect(stage).toHaveAttribute('data-step', step, FRONT);
      await expect(async () => {
        const now = await looks();
        for (const { above, below } of now.all) { expect(above).toBeGreaterThanOrEqual(62); expect(below).toBeGreaterThanOrEqual(100); expect((836 + above + below) / 836).toBeGreaterThan(1.1); }
        expect([now.stage.above, now.stage.below].map(Math.abs)).toEqual([0, 0]);
        if (step === 'write') expect(now.desk).toBeGreaterThanOrEqual(100);
        expect(now.page).toBe(now[on]);
        expect(now.said).toEqual([now[on], now[on]]);
      }).toPass(FRONT);
    };
    await reaches(0, 'hello', 'ground');
    await reaches(1, 'write', 'paper');
    await reaches(16, 'site', 'paper');
    await reaches(18, 'last', 'ground');
  });

  test('the app on the first page has the round buttons that it has on a phone, and the other device is full', async ({ page }) => {
    await page.goto('/zh');
    await expect(page.locator('.stop')).toHaveCount(20);
    await page.evaluate(() => scrollTo(0, 3 * innerHeight));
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
