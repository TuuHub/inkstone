// A board as a reader is shown it: all of it, in the colours it was given, and
// no hindrance to the finger that goes down the page.

import type { FrameLocator } from '@playwright/test';

import { copied, expect, letCopy, LINUX, onlyWith, test, textOf, type Page } from './page.ts';

const BOARD = {
  board: 1,
  items: [
    { id: 'a', kind: 'button', x: 0, y: 0, text: 'Write' },
    { id: 'b', kind: 'button', x: 400, y: 0, text: 'Send' },
    // It goes over the top of both, and what it says is higher still.
    { id: 'l', kind: 'line', from: 'a', to: 'b', fromSide: 'top', toSide: 'top', text: 'and round' },
    { id: 't', kind: 'tag', x: 0, y: 80, text: 'Plain' },
    { id: 'u', kind: 'tag', x: 120, y: 80, text: 'Toned', tone: 'blue' },
    { id: 'w', kind: 'text', x: 240, y: 80, text: 'Words' },
  ],
};

test('a reader is shown all of a board, in its colours, and can scroll past it', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify(BOARD));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const shown = textOf(page).locator('.ed-widget').last().frameLocator('iframe');
  await expect(shown.getByText('and round')).toBeVisible();

  // It is made smaller on a narrower page and is less high there, and its frame is as high as it is.
  const frame = textOf(page).locator('.ed-widget').last().locator('iframe');
  const address = (await frame.getAttribute('src'))!.split('#')[0]!;
  await expect.poll(async () => ((await (await page.request.get(`${address}?room`)).json()) as { sizes: number[] | null }).sizes?.length ?? 0).toBeGreaterThan(0);
  const { sizes } = await (await page.request.get(`${address}?room`)).json() as { sizes: number[] };
  expect(sizes[0]).toBeLessThan(sizes.at(-1)!);
  await expect.poll(async () => (await frame.boundingBox())!.height - await shown.locator(':root').evaluate((root) => root.scrollHeight)).toBeGreaterThanOrEqual(-1);

  // The line and its words are in the page, not above its edge.
  await expect.poll(() => shown.locator('.x6-edge').evaluate((edge) => {
    const box = edge.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);

  const fill = (words: string) => shown.getByText(words, { exact: true }).evaluate((part) => getComputedStyle(part.closest('.ink-part')!.firstElementChild!).backgroundColor);
  expect(await fill('Toned')).not.toBe(await fill('Plain'));
  const ink = (words: string) => shown.getByText(words, { exact: true }).evaluate((part) => [getComputedStyle(part).color, getComputedStyle(part.closest('.ink-part')!).color]);
  const [text, around] = await ink('Words');
  expect(text).toBe(around);

  expect(await shown.locator('.x6-graph').evaluate((graph) => getComputedStyle(graph).touchAction)).toBe('auto');
});

test('words have the colour they were given, and a button that is only drawn does not light up under the mouse', async ({ inside: page }) => {
  const color = '#123456';
  const items = [
    { id: 'callout', kind: 'callout', x: 0, y: 0, w: 280, text: 'Careful', color }, { id: 'kanban', kind: 'kanban', x: 320, y: 0, text: 'To do\nCall them', color },
    { id: 'quote', kind: 'quote', x: 0, y: 320, w: 280, text: 'It rains\n— Somebody', color }, { id: 'stat', kind: 'stat', x: 320, y: 320, w: 200, text: '328\nthis month', color },
    { id: 'button', kind: 'button', x: 0, y: 480, text: 'Send' },
  ];
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify({ board: 1, items }), title: 'Coloured' } });
  expect(made.status(), await made.text()).toBe(201);
  await page.goto(((await made.json()) as { src: string }).src.replace('/media/', '/widget/'));
  for (const words of ['Careful', 'Call them', 'It rains', '328']) await expect(page.getByText(words, { exact: true })).toHaveCSS('color', 'rgb(18, 52, 86)');
  const button = page.locator('.ink-part > .button');
  const ground = () => button.evaluate((one) => getComputedStyle(one).backgroundColor);
  const was = await ground();
  await button.hover();
  expect(await ground()).toBe(was);
});

const LONG = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:20px"><p>Above</p>SHOWN<div style="height:2000px">Below</div><script src="/widgets.js"></script>`;

/** A page that is not the app, with the board in it as a published post has it. */
async function published(inside: Page, page: Page, board: object = BOARD): Promise<void> {
  const made = await inside.request.post('/api/widgets', { headers: { origin: new URL(inside.url()).origin }, data: { code: JSON.stringify(board), title: 'Plan' } });
  expect(made.status(), await made.text()).toBe(201);
  const src = ((await made.json()) as { src: string }).src.replace('/media/', '/widget/');
  await page.route('/elsewhere', (route) => route.fulfill({ contentType: 'text/html', body: LONG.replace('SHOWN', `<iframe data-widget src="${src}" title="Plan" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" style="display:block;width:100%;height:200px;border:0"></iframe>`) }));
  await page.goto('/elsewhere');
}
const wideOf = async (frame: FrameLocator) => (await frame.locator('.x6-node').first().boundingBox())!.width;

test('a board whose letters are slow to come still opens over the window', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  // The page around says what it can do as soon as the frame is there, which is long before these have come.
  await context.route('**/assets/*.woff2', async (route) => { await new Promise((done) => setTimeout(done, 2000)); await route.continue(); });
  const page = await context.newPage();
  await published(inside, page, { board: 1, items: [{ id: 'a', kind: 'button', x: 0, y: 0, text: '雨' }] });
  await page.frameLocator('iframe[data-widget]').getByText('雨').click();
  await expect(page.frameLocator('dialog iframe').getByText('雨')).toBeVisible();
  await context.close();
});

test('a reader brings a board nearer and opens it over the window, and the wheel alone goes on down the page', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 500, height: 600 } });
  const page = await context.newPage();
  await published(inside, page);
  const shown = page.frameLocator('iframe[data-widget]');
  await expect(shown.getByText('and round')).toBeVisible();
  const small = await wideOf(shown);
  const over = async () => { const box = (await page.locator('iframe[data-widget]').boundingBox())!; await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); };

  // Nearer with Control, and not the page.
  await over();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(() => wideOf(shown)).toBeGreaterThan(small * 1.3);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // Dragged, it goes with the mouse, and nothing is opened by it.
  const before = (await shown.locator('.x6-node').first().boundingBox())!.x;
  await page.mouse.down();
  await page.mouse.move((await page.viewportSize())!.width / 2 + 60, 80, { steps: 5 });
  await page.mouse.up();
  expect((await shown.locator('.x6-node').first().boundingBox())!.x).not.toBe(before);
  await expect(page.locator('dialog')).toHaveCount(0);
  await shown.getByRole('button', { name: 'Fit the window' }).click();
  await expect.poll(() => wideOf(shown)).toBeCloseTo(small, 0);
  await over();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo(0, 0));

  // A press on it opens it, larger than in the text.
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect(shown.getByText('and round')).toBeVisible();
  const inText = await wideOf(shown);
  await page.setViewportSize({ width: 500, height: 600 });
  await shown.getByText('Plain').click();
  const large = page.frameLocator('dialog iframe');
  await expect(large.getByText('and round')).toBeVisible();
  await large.getByRole('button', { name: 'Larger' }).click();
  await large.getByRole('button', { name: 'Larger' }).click();
  await expect.poll(() => wideOf(large)).toBeGreaterThan(inText);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await large.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);

  // The button does the same, and Escape puts it away.
  await over();
  await shown.getByRole('button', { name: 'Open large' }).click();
  await expect(large.getByText('and round')).toBeVisible();
  await large.getByText('Plain').click();
  // The frame is gone before the key is up again, so that only its going down can be told.
  await page.keyboard.down('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await context.close();
});

test('on a phone a finger on a board goes down the page, two bring it nearer, and a tap opens it', async ({ inside, browser, baseURL, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be given fingers');
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await published(inside, page);
  const shown = page.frameLocator('iframe[data-widget]');
  await expect(shown.getByText('and round')).toBeVisible();
  const small = await wideOf(shown);
  const box = (await page.locator('iframe[data-widget]').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const hand = await context.newCDPSession(page);
  const fingers = async (...steps: [number, number][][]) => {
    for (const [index, touchPoints] of steps.entries()) await hand.send('Input.dispatchTouchEvent', { type: index ? 'touchMove' : 'touchStart', touchPoints: touchPoints.map(([x, y], id) => ({ x, y, id })) });
    await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  await fingers(...[0, 1, 2, 3, 4, 5].map((step): [number, number][] => [[x - 30 - step * 15, y], [x + 30 + step * 15, y]]));
  await expect.poll(() => wideOf(shown)).toBeGreaterThan(small * 1.5);
  expect(await page.evaluate(() => [scrollY, visualViewport!.scale])).toEqual([0, 1]);
  // Brought near, it holds the finger that goes down the page no more than before.
  await fingers(...[0, 1, 2, 3, 4, 5, 6].map((step): [number, number][] => [[x, y - step * 20]]));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await expect(page.locator('dialog')).toHaveCount(0);
  // Until the page has come to rest, a finger on it only stops it.
  await page.waitForTimeout(1000);
  await page.evaluate(() => scrollTo(0, 0));
  const whole = shown.getByRole('button', { name: 'Fit the window' });
  await expect(async () => {
    if (await whole.isVisible()) await whole.tap();
    expect(await wideOf(shown)).toBeCloseTo(small, 0);
  }).toPass();
  await shown.getByText('Plain').tap();
  await expect(page.frameLocator('dialog iframe').getByText('and round')).toBeVisible();
  await context.close();
});

// The buttons that bring it nearer float over the foot of the window.
test('a board that has the window to itself lies clear of the buttons on it', async ({ inside: page }) => {
  // As wide for its height as the window, so that all of it reaches into the corners.
  const corners = { board: 1, items: [{ id: 'a', kind: 'box', x: 0, y: 0, text: 'First' }, { id: 'z', kind: 'box', x: 608, y: 528, text: 'Last' }] };
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify(corners), title: 'Corners' } });
  expect(made.status(), await made.text()).toBe(201);
  const src = ((await made.json()) as { src: string }).src.replace('/media/', '/widget/');
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(`${src}#large`);
  await expect(page.locator('.x6-node')).toHaveCount(2);
  const buttons = page.locator('.ink-zoom');
  await expect(buttons).toBeVisible();
  const last = page.locator('.x6-node[data-cell-id="z"]');
  await expect.poll(async () => {
    const [thing, over] = [(await last.boundingBox())!, (await buttons.boundingBox())!];
    return thing.y + thing.height <= over.y || thing.x + thing.width <= over.x;
  }).toBe(true);
});

test('a board is measured with the letters it is written in, also the heavier ones of titles and names', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await onlyWith(context);
  // The files for headings and names come later than the one for plain words.
  await context.route(/\/assets\/font-fitted-(?!380)\d+-.*\.woff2$/u, async (route) => { await new Promise((done) => setTimeout(done, 2000)); await route.continue(); });
  const page = await context.newPage();
  await published(inside, page, { board: 1, items: [{ id: 'a', kind: 'heading', x: 0, y: 0, w: 240, text: '四个页面' }, { id: 'b', kind: 'person', x: 0, y: 100, w: 196, text: '王芳' }] });
  const frame = page.frameLocator('iframe[data-widget]');
  await expect(frame.locator('.x6-node')).toHaveCount(2);
  // By themselves: asked for a weight that is not there, the browser says yes to another.
  expect(await frame.locator(':root').evaluate(() => [...document.fonts].filter(({ family, status }) => family.includes('Chinese Fitted') && status === 'loaded').map(({ weight }) => weight))).toEqual(expect.arrayContaining(['500 599', '600 1000']));
  await context.close();
});

const inText = async (page: Page, code: string) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(code);
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
};

test('a board written over with what is none is a widget like any other', async ({ inside: page }) => {
  await inText(page, JSON.stringify(BOARD));
  const widget = textOf(page).locator('.ed-widget').last();
  await expect(widget.frameLocator('iframe').getByText('and round')).toBeVisible();
  await widget.locator('.ed-media').click({ position: { x: 4, y: 4 } });
  await widget.getByRole('button', { name: 'Code' }).click();
  await page.getByRole('textbox', { name: 'Code or description' }).fill('<p>Plain words now</p>');
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(widget.frameLocator('iframe:not([data-next])').getByText('Plain words now')).toBeVisible();
  // It can be used where it is selected, and changed by hand.
  await widget.locator('.ed-media').click({ position: { x: 4, y: 4 } });
  await expect(widget.getByRole('button', { name: 'Change on screen' })).toBeVisible();
  await expect(widget).not.toHaveAttribute('data-still', '');
});

test('a board that said what it is before anybody listened is known for one all the same', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify(BOARD));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const card = textOf(page).locator('.ed-widget').last();
  await expect(card.frameLocator('iframe').getByText('and round')).toBeVisible();
  // As where the page is busy while a frame that was kept is read.
  await page.addInitScript(() => { addEventListener('message', (event) => { if ((event.data as { is?: string } | null)?.is === 'here') event.stopImmediatePropagation(); }); });
  await page.reload();
  await card.hover();
  await expect(card.getByRole('button', { name: 'Describe the change' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Change on screen' })).toHaveCount(0);
});

test('a board is put over the window by a press on it, and not by one somewhere else', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  await published(inside, page);
  const frame = page.frameLocator('iframe[data-widget]');
  await expect(frame.locator('.x6-node').first()).toBeVisible();
  // As what runs in it may say whenever it likes.
  const ask = () => frame.locator(':root').evaluate(() => parent.postMessage({ type: 'inkstone-widget', is: 'large' }, '*'));
  await page.getByText('Above').click();
  await ask();
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
  await expect(page.locator('dialog')).toHaveCount(0);
  await frame.getByRole('button', { name: 'Open large' }).click();
  await ask();
  await ask();
  await expect(page.locator('dialog')).toHaveCount(1);
  await context.close();
});

test('a board says it is drawn once it is, and not when its page has only loaded', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  // What finds the ways of the lines comes after the page has loaded, and late here.
  await context.addInitScript(() => {
    const late = <Of extends unknown[], Made>(real: (...of: Of) => Promise<Made>) => async (...of: Of) => { await new Promise((done) => setTimeout(done, 3000)); return real(...of); };
    WebAssembly.instantiate = late(WebAssembly.instantiate.bind(WebAssembly)) as typeof WebAssembly.instantiate;
    WebAssembly.instantiateStreaming = late(WebAssembly.instantiateStreaming.bind(WebAssembly));
  });
  await context.addInitScript(() => { addEventListener('message', ({ data }) => { if (data?.is === 'drawn') document.documentElement.dataset.drawn = String(Date.now()); }); });
  const page = await context.newPage();
  await published(inside, page);
  await expect(page.locator('html')).toHaveAttribute('data-drawn', /\d/u);
  expect(await page.frameLocator('iframe[data-widget]').locator('.x6-node').count()).toBeGreaterThan(0);
  await context.close();
});

test('a link of what runs on a board opens, as one of a widget in a text does', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  await context.route('https://example.test/**', (route) => route.fulfill({ contentType: 'text/html', body: 'Out' }));
  const page = await context.newPage();
  await published(inside, page, { board: 1, items: [{ id: 'h', kind: 'html', x: 0, y: 0, w: 300, h: 120, code: '<div><a href="https://example.test/out">Go out</a></div>' }] });
  const opened = context.waitForEvent('page');
  await page.frameLocator('iframe[data-widget]').frameLocator('iframe').getByText('Go out').click();
  expect((await opened).url()).toBe('https://example.test/out');
  await context.close();
});

test('on a computer without Chinese letters, a board held against one that alone had Chinese asks for ours, and is drawn though they never come', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', userAgent: LINUX });
  await onlyWith(context);
  const page = await context.newPage();
  const sheets: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/faces/face-han.css')) sheets.push(request.url()); });
  const card = (text: string) => ({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }] });
  await published(inside, page, card('Rain'));
  const frame = page.frameLocator('iframe[data-widget]');
  await expect(frame.locator('.x6-node')).toHaveCount(1);
  const hold = (code: object | null) => page.locator('iframe[data-widget]').evaluate((own: HTMLIFrameElement, held) => { own.contentWindow!.postMessage({ type: 'inkstone-widget', held }, '*'); }, code && JSON.stringify(code));
  await hold(card('Sun'));
  await expect(frame.locator('.ink-words-was del')).toHaveText('Sun');
  expect(sheets).toEqual([]);
  await hold(card('雨'));
  await expect(frame.locator('.ink-words-was del')).toHaveText('雨');
  expect(sheets).toHaveLength(1);
  await expect.poll(() => frame.locator(':root').evaluate(() => [...document.fonts].some(({ family, status }) => family.includes('Chinese Fitted') && status === 'loaded'))).toBe(true);
  // Taken back while the letters of the next are waited for, it stays taken back.
  await context.route('**/faces/face-han.css', () => {});
  await page.reload();
  await expect(frame.locator('.x6-node')).toHaveCount(1);
  await hold(card('雪'));
  await hold(null);
  await page.evaluate(() => new Promise((done) => setTimeout(done, 5000)));
  await expect(frame.locator('.ink-words-was')).toHaveCount(0);
  await hold(card('雪'));
  await expect(frame.locator('.ink-words-was del')).toHaveText('雪', { timeout: 8000 });
  await context.close();
});

/** The widget that was put into the text last, and what the server knows of its height at each width. */
const sizesOfLast = async (page: Page): Promise<number[] | null> => {
  const address = (await textOf(page).locator('.ed-widget').last().locator('iframe').first().getAttribute('src'))!.split('#')[0]!;
  return ((await (await page.request.get(`${address}?room`)).json()) as { sizes: number[] | null }).sizes;
};

test.describe(() => {
  test.use({ userAgent: LINUX });

  test('on a computer without Chinese letters, a board is drawn though they do not come, drawn again when they do, and no height is kept that was taken without them', async ({ inside: page, context }) => {
    await onlyWith(context);
    const held: (() => void)[] = [];
    await context.route('**/faces/face-han.css', async (route) => { await new Promise<void>((done) => { held.push(done); }); await route.continue(); });
    const others = await textOf(page).locator('.ed-widget').count();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await inText(page, JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: '雨雨雨' }] }));
    const widget = textOf(page).locator('.ed-widget').last();
    const frame = widget.frameLocator('iframe').first();
    // It stands in the text once its height is known, or was waited for in vain. How long its letters are waited for counts from there.
    await expect(textOf(page).locator('.ed-widget')).toHaveCount(others + 1);
    await expect(widget.locator('iframe')).toHaveCount(1);
    await expect(frame.locator('.x6-node')).toHaveCount(1, { timeout: 8000 });
    const node = await frame.locator('.x6-node').elementHandle();
    // Longer than the page waits for one it measures.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 9000)));
    expect(await sizesOfLast(page)).toBeNull();
    for (const release of held) release();
    await expect.poll(() => node!.evaluate((first) => first.isConnected)).toBe(false);
    await expect(frame.locator('.x6-node')).toHaveCount(1);
  });
});

test('a board is measured once it is drawn, also where what finds the ways of its lines is slow to start', async ({ inside: page, context }) => {
  // Only in the frame that measures.
  await context.addInitScript(() => {
    if (!location.hash.includes('measure')) return;
    for (const name of ['instantiate', 'instantiateStreaming'] as const) {
      const make = (WebAssembly[name] as (...given: unknown[]) => Promise<unknown>).bind(WebAssembly);
      Object.assign(WebAssembly, { [name]: async (...given: unknown[]) => { await new Promise((done) => setTimeout(done, 2000)); return make(...given); } });
    }
  });
  await page.reload();
  await inText(page, JSON.stringify({ ...BOARD, items: [...BOARD.items, { id: 'slow', kind: 'card', x: 0, y: 200, text: 'Slow' }] }));
  await expect.poll(() => sizesOfLast(page), { timeout: 15_000 }).not.toBeNull();
  const sizes = (await sizesOfLast(page))!;
  expect(sizes.length).toBeGreaterThan(0);
  expect(Math.min(...sizes)).toBeGreaterThan(48);
});

const hold = (page: Page, code: object) => page.locator('iframe[data-widget]').evaluate((own: HTMLIFrameElement, held) => { own.contentWindow!.postMessage({ type: 'inkstone-widget', held }, '*'); }, JSON.stringify(code));

test('Chinese that stands only in a part of one\'s own is asked letters for', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', userAgent: LINUX });
  await onlyWith(context);
  const page = await context.newPage();
  const sheets: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/faces/face-han.css') && request.frame().parentFrame()) sheets.push(request.url()); });
  await published(inside, page, { board: 1, parts: { rain: { html: '<b>雨</b>' } }, items: [{ id: 'a', kind: 'rain', x: 0, y: 0 }] });
  const frame = page.frameLocator('iframe[data-widget]');
  await expect(frame.locator('.x6-node')).toHaveCount(1);
  expect(sheets).toHaveLength(1);
  await context.close();
});

test('what went from a board is shown as it was: by its part as that was then, and one that runs by its name', async ({ inside, browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  const stays = { id: 'b', kind: 'tag-it', x: 0, y: 100, text: 'Stays' };
  await published(inside, page, { board: 1, parts: { 'tag-it': { html: '<b>Now {title}</b>' } }, items: [stays] });
  const frame = page.frameLocator('iframe[data-widget]');
  await expect(frame.locator('.x6-node')).toHaveCount(1);
  await hold(page, { board: 1, parts: { 'tag-it': { html: '<b>Then {title}</b>' } }, items: [{ ...stays, id: 'a', y: 0, text: 'Went' }, stays, { id: 'h', kind: 'html', x: 0, y: 200, text: 'Clock', code: '<p>tick</p>' }] });
  await expect(frame.getByText('Then Went')).toBeVisible();
  await expect(frame.getByText('Now Stays')).toBeVisible();
  await expect(frame.locator('.ink-html')).toHaveText('Clock');
  await context.close();
});

test('a board asks for the Chinese letters of the site only where the computer has none', async ({ inside, browser, baseURL }) => {
  for (const [font, sheets] of [['PingFang SC', 0], ['', 1]] as const) {
    const context = await browser.newContext({ baseURL, serviceWorkers: 'block', userAgent: LINUX });
    await onlyWith(context, font);
    const page = await context.newPage();
    const asked: string[] = [];
    // The page around it asks too: only what the frame wants is counted.
    page.on('request', (request) => { if (request.url().endsWith('/faces/face-han.css') && request.frame().parentFrame()) asked.push(request.url()); });
    await published(inside, page, { board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: '雨' }] });
    await expect(page.frameLocator('iframe[data-widget]').locator('.x6-node')).toHaveCount(1);
    expect([font, asked.length]).toEqual([font, sheets]);
    await context.close();
  }
});

test('what is brought near on a board over the window is gone about with the arrows too', async ({ inside: page }) => {
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify(BOARD), title: 'Plan' } });
  await page.goto(`${((await made.json()) as { src: string }).src.replace('/media/', '/widget/')}#large`);
  const first = page.locator('.x6-node').first();
  for (let times = 0; times < 6; times += 1) await page.getByRole('button', { name: 'Larger' }).click();
  const at = async () => { const { x, y } = (await first.boundingBox())!; return [Math.round(x), Math.round(y)]; };
  const [x] = await at();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await at())[0]).toBeLessThan(x!);
  const [right] = await at();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await at())[0]).toBeGreaterThan(right!);
});

test('a shape that is drawn by its outline is painted with a gradient as a box is', async ({ inside: page }) => {
  const fill = 'linear-gradient(90deg, rgb(255, 0, 0), rgb(0, 0, 255))';
  const items = ['diamond', 'cylinder', 'document', 'actor'].map((kind, at) => ({ id: kind, kind, x: at * 220, y: 0, text: kind, fill }));
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify({ board: 1, items }), title: 'Plan' } });
  await page.goto(((await made.json()) as { src: string }).src.replace('/media/', '/widget/'));
  await expect(page.locator('.x6-node')).toHaveCount(4);
  for (const { kind } of items) {
    const paint = await page.locator(`.ink-shape.ink-${kind}`).evaluate((shape) => [getComputedStyle(shape.querySelector(':scope>i')!).backgroundImage, getComputedStyle(shape.querySelector(':scope>i')!).display, getComputedStyle(shape.querySelector('svg')!).fill]);
    expect([kind, ...paint]).toEqual([kind, fill, 'block', 'none']);
  }
});

test('what a board that is being replaced says is wrong is not said of the one that comes', async ({ inside: page }) => {
  const card = (text: string) => JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }] });
  await inText(page, card('Before'));
  const widget = textOf(page).locator('.ed-widget').last();
  await expect(widget.frameLocator('iframe').getByText('Before')).toBeVisible();
  // What comes is slow, so that both are there a while.
  let come = () => {};
  const waits = new Promise<void>((done) => { come = done; });
  const old = (await widget.locator('iframe').getAttribute('src'))!.split('#')[0]!;
  await page.route((url) => url.pathname.startsWith('/widget/') && !url.pathname.endsWith('.js') && !old.endsWith(url.pathname) && !url.search, async (route) => { await waits; await route.continue(); });
  await widget.locator('.ed-media').click({ position: { x: 4, y: 4 } });
  await widget.getByRole('button', { name: 'Code' }).click();
  await page.getByRole('textbox', { name: 'Code or description' }).fill(card('After'));
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(widget.locator('iframe[data-next]')).toHaveCount(1);
  await widget.locator('iframe:not([data-next])').contentFrame().locator(':root').evaluate(() => { parent.postMessage({ type: 'inkstone-widget', is: 'error', message: 'Old trouble' }, '*'); });
  await expect(widget.getByText('Old trouble')).toBeVisible();
  come();
  await expect(widget.locator('iframe')).toHaveCount(1);
  await expect(widget.frameLocator('iframe').getByText('After')).toBeVisible();
  await expect(widget.getByText('Old trouble')).toHaveCount(0);
  // Back to what it was, it is a frame that has said nothing yet.
  await textOf(page).getByRole('paragraph').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(widget.locator(`iframe[src^="${old}"]:not([data-next])`)).toHaveCount(1);
  await expect(widget.locator('iframe')).toHaveCount(1);
  await expect(widget.frameLocator('iframe').getByText('Before')).toBeVisible();
  await expect(widget.getByText('Old trouble')).toHaveCount(0);
});

test('of two boards that say one id the second is named to whoever is asked as the server names it', async ({ inside: page }) => {
  await letCopy(page);
  const card = (text: string) => JSON.stringify({ board: 1, id: 'plan', items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }] });
  const widgets = textOf(page).locator('.ed-widget');
  const there = await widgets.count();
  await inText(page, card('First'));
  await expect(widgets.nth(there).frameLocator('iframe').getByText('First')).toBeVisible();
  await inText(page, card('Second'));
  const second = widgets.nth(there + 1);
  await expect(second.frameLocator('iframe').getByText('Second')).toBeVisible();
  const src = (await second.locator('iframe').getAttribute('src'))!;
  const file = /\/widget\/([a-f0-9]+)\./u.exec(src)![1]!;
  await second.locator('.ed-media').click({ position: { x: 4, y: 4 } });
  await second.getByRole('button', { name: 'Describe the change' }).click();
  await page.getByRole('textbox', { name: 'Code or description' }).fill('Make it red');
  await page.getByRole('button', { name: 'Copy for an agent' }).click();
  await expect.poll(() => copied(page)).toContain(`about the board \`${file}\``);
});

test('where another board of the text cannot be read, whoever is asked is told of no name rather than of a wrong one', async ({ inside: page }) => {
  await letCopy(page);
  const card = (text: string) => JSON.stringify({ board: 1, id: 'twice', items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }] });
  const widgets = textOf(page).locator('.ed-widget');
  const there = await widgets.count();
  await inText(page, card('First'));
  await expect(widgets.nth(there).frameLocator('iframe').getByText('First')).toBeVisible();
  await inText(page, card('Second'));
  const second = widgets.nth(there + 1);
  await expect(second.frameLocator('iframe').getByText('Second')).toBeVisible();
  const first = /\/widget\/([a-f0-9]+\.\w+)/u.exec((await widgets.nth(there).locator('iframe').getAttribute('src'))!)![1]!;
  await page.route(`**/api/widgets/${first}`, (route) => route.fulfill({ status: 500, body: '' }));
  await second.locator('.ed-media').click({ position: { x: 4, y: 4 } });
  await second.getByRole('button', { name: 'Describe the change' }).click();
  await page.getByRole('textbox', { name: 'Code or description' }).fill('Make it red');
  await page.getByRole('button', { name: 'Copy for an agent' }).click();
  await expect.poll(() => copied(page)).toContain('Make it red');
  expect(await copied(page)).not.toContain('`twice`');
});
