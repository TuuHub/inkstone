// Whatever is no component: drawn by hand, looked after in figures and colours,
// taken from SVG piece by piece, and held together in groups.

import type { WebSocketRoute } from '@playwright/test';

import { add, agentOf, begin, close, dialogOf, drag, lines, open, thing, things, writing } from './drawing.ts';
import { expect, test, type Page } from './page.ts';

const paths = (page: Page) => dialogOf(page).locator('.ink-path');
const boxOf = async (page: Page, at: number) => (await things(page).nth(at).locator('.ink-body').boundingBox())!;
const paste = (page: Page, words: string) => dialogOf(page).locator('.hand').evaluate((hand, said) => {
  const data = new DataTransfer();
  data.setData('text/plain', said);
  hand.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, words);

/** A new board, once it has come. */
const ready = async (page: Page) => { await begin(page); await expect(dialogOf(page).locator('.hand-stage .x6-graph')).toHaveCount(1); };

test('boxes, ovals, lines, words and lines of the hand are drawn where the pointer goes, one tool after another', async ({ inside: page }) => {
  await ready(page);
  await page.keyboard.press('r');
  await drag(page, [300, 120], [500, 260]);
  const box = await boxOf(page, 0);
  expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([300, 120, 200, 140]);
  // A colour is chosen in between: the keys are the canvas's again after it.
  await dialogOf(page).getByRole('button', { name: 'Fill', exact: true }).click();
  await page.getByRole('textbox', { name: 'Hex' }).fill('#FDBA74');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(things(page).first().locator('.ink-box')).toHaveCSS('background-color', 'rgb(253, 186, 116)');
  await page.keyboard.press('o');
  await drag(page, [600, 120], [700, 220]);
  await expect(things(page).locator('.ink-oval')).toHaveCount(1);
  await page.keyboard.press('p');
  await page.mouse.move(320, 400);
  await page.mouse.down();
  for (let at = 0; at < 30; at += 1) await page.mouse.move(320 + at * 10, 420 + Math.sin(at / 4) * 60);
  await page.mouse.up();
  await expect(paths(page)).toHaveCount(1);
  // The pencil stays in hand.
  await drag(page, [320, 560], [420, 600]);
  await expect(paths(page)).toHaveCount(2);
  await page.keyboard.press('l');
  await drag(page, [520, 180], [580, 180]);
  await expect(dialogOf(page).locator('.x6-edge')).toHaveCount(1);
  await page.keyboard.press('t');
  await page.mouse.click(800, 300);
  await expect(writing(page)).toBeFocused();
  await page.keyboard.type('Anything');
  await page.keyboard.press('Escape');
  await expect(things(page).filter({ hasText: 'Anything' })).toHaveCount(1);
  // And it is still so for whoever opens it next.
  await close(page);
  const card = page.locator('.ed-widget').last();
  await expect(card.frameLocator('iframe:not([data-next])').locator('.ink-path')).toHaveCount(2);
});

const SVG = `<svg viewBox="0 0 400 300"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>
<rect width="400" height="300" fill="url(#g)"/><g id="house"><rect x="100" y="120" width="120" height="80" fill="#8a5a44"/><polygon points="90,120 160,60 230,120" fill="#5a2e2e"/></g><text x="20" y="40" font-size="24" fill="#fff">Home</text></svg>`;

test('what is small is drawn as small as it is', async ({ inside: page }) => {
  await ready(page);
  await paste(page, '<svg viewBox="0 0 400 300"><rect width="400" height="300" fill="#eee"/><circle cx="50" cy="50" r="3" fill="#111"/><rect x="90" y="50" width="5" height="9" stroke="#f00"/></svg>');
  await expect(things(page)).toHaveCount(3);
  const drawn = await things(page).evaluateAll((all) => all.slice(1).map((one) => { const { width, height } = one.querySelector('.ink-shape')!.getBoundingClientRect(); return [Math.round(width), Math.round(height)]; }));
  expect(drawn).toEqual([[6, 6], [6, 10]]);
});

test('SVG that is pasted comes apart, and what was one group moves as one until it is opened', async ({ inside: page }) => {
  await ready(page);
  await paste(page, SVG);
  await expect(things(page)).toHaveCount(4);
  await page.keyboard.press('Escape');
  const [wall, roof] = [await boxOf(page, 1), await boxOf(page, 2)];
  const middle = [wall.x + wall.width / 2, wall.y + wall.height / 2] as [number, number];
  await drag(page, middle, [middle[0] + 60, middle[1] + 30]);
  const shifted = async (at: number, was: { x: number; y: number }) => { const now = await boxOf(page, at); return [now.x - was.x, now.y - was.y].map(Math.round); };
  await expect.poll(async () => [await shifted(1, wall), await shifted(2, roof)]).toEqual([[60, 30], [60, 30]]);
  // Pressed twice, its things are taken hold of one by one.
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(middle[0] + 60, middle[1] + 30);
  await page.waitForTimeout(400);
  await drag(page, [middle[0] + 60, middle[1] + 30], [middle[0] + 60, middle[1] + 70]);
  await expect.poll(async () => [await shifted(1, wall), await shifted(2, roof)]).toEqual([[60, 70], [60, 30]]);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => shifted(1, wall)).toEqual([60, 30]);
});

test('what is one group is sized and turned as one, and is one step to take back', async ({ inside: page }) => {
  await ready(page);
  await paste(page, SVG.replace('<rect width="400" height="300" fill="url(#g)"/>', ''));
  await expect(things(page)).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+a');
  const hold = dialogOf(page).getByRole('group', { name: 'Selection' });
  const [frame, wall, word] = [(await hold.boundingBox())!, await boxOf(page, 0), await boxOf(page, 2)];
  // What is around each lies on what is around all, and not beside it.
  const each = await dialogOf(page).locator('.x6-widget-selection-box').evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ left, top, right, bottom }) => [left, top, right, bottom]));
  const most = [Math.min(...each.map(([left]) => left!)), Math.min(...each.map(([, top]) => top!)), Math.max(...each.map(([, , right]) => right!)), Math.max(...each.map(([, , , bottom]) => bottom!))];
  expect(most.map((value, at) => Math.abs(value - [frame.x - 1, frame.y - 1, frame.x + frame.width + 1, frame.y + frame.height + 1][at]!) < 0.6)).toEqual([true, true, true, true]);
  await drag(page, [frame.x + frame.width, frame.y + frame.height], [frame.x + frame.width * 1.5, frame.y + frame.height * 1.5]);
  const now = async (at: number) => { const { x, y, width, height } = await boxOf(page, at); return [x, y, width, height].map(Math.round); };
  // Each as much larger, and as much further from the corner that stays.
  const by = (box: { x: number; y: number; width: number; height: number }) => [frame.x + (box.x - frame.x) * 1.5, frame.y + (box.y - frame.y) * 1.5, box.width * 1.5, box.height * 1.5];
  await expect.poll(async () => (await now(0)).every((value, at) => Math.abs(value - by(wall)[at]!) <= 1)).toBe(true);
  await expect.poll(async () => (await now(2)).every((value, at) => Math.abs(value - by(word)[at]!) <= 1)).toBe(true);
  await expect(things(page).nth(2).locator('.ink-text')).toHaveCSS('font-size', '36px');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => now(0)).toEqual([wall.x, wall.y, wall.width, wall.height].map(Math.round));
  // By figures as well.
  await page.keyboard.press('ControlOrMeta+a');
  await dialogOf(page).getByRole('group', { name: 'Look' }).getByRole('spinbutton', { name: 'W', exact: true }).fill(String(frame.width / 2));
  await page.keyboard.press('Enter');
  await expect.poll(async () => Math.round((await boxOf(page, 0)).width)).toBe(Math.round(wall.width / 2));
  // What is no number is none, and Escape leaves what was there. An arrow goes a step.
  const wide = dialogOf(page).getByRole('group', { name: 'Look' }).getByRole('spinbutton', { name: 'W', exact: true });
  const was = await wide.inputValue();
  for (const [typed, key] of [['wide', 'Enter'], ['', 'Enter'], ['999', 'Escape']] as const) { await wide.fill(typed); await page.keyboard.press(key); await expect(wide).not.toBeFocused(); await expect(wide).toHaveValue(was); }
  // Written as people write it, and gone on from by an arrow as well.
  const down = dialogOf(page).getByRole('group', { name: 'Look' }).getByRole('spinbutton', { name: 'Y', exact: true });
  const stood = await down.inputValue();
  for (const [typed, key, is] of [['1,200', 'Enter', '1200'], ['−５', 'Enter', '-5'], ['−5', 'ArrowUp', '-4'], [stood, 'Enter', stood]] as const) { await down.fill(typed); await down.press(key); await expect(down).toHaveValue(is); }
  await wide.focus();
  await page.keyboard.press('ArrowUp');
  // What lies in it stands on whole points, so all of it is as good as one wider.
  await expect.poll(async () => Math.abs(Number(await wide.inputValue()) - Number(was) - 1)).toBeLessThanOrEqual(0.5);
});

test('the points of an outline are moved, put in, made round and taken out', async ({ inside: page }) => {
  await ready(page);
  await paste(page, '<svg viewBox="0 0 300 200" width="300"><path d="M0 0L300 0L300 200L0 200Z" fill="#8ac"/></svg>');
  await expect(paths(page)).toHaveCount(1);
  const box = await boxOf(page, 0);
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(box.x + 150, box.y + 100);
  const points = dialogOf(page).getByRole('group', { name: 'Points' });
  await expect(points.locator('rect')).toHaveCount(4);
  await drag(page, [box.x + 300, box.y + 200], [box.x + 360, box.y + 240]);
  await expect.poll(async () => { const { width, height } = await boxOf(page, 0); return [width, height].map(Math.round); }).toEqual([360, 240]);
  // The other button of the mouse puts no point in.
  await page.mouse.click(box.x + 150, box.y, { button: 'right' });
  await expect(points.locator('rect')).toHaveCount(4);
  // On the line between two there is a point more, which goes where it is pulled.
  await drag(page, [box.x + 150, box.y], [box.x + 150, box.y - 60]);
  await expect(points.locator('rect')).toHaveCount(5);
  await expect.poll(async () => Math.round((await boxOf(page, 0)).y)).toBe(Math.round(box.y - 60));
  await page.mouse.dblclick(box.x + 150, box.y - 60);
  await expect(points.locator('circle')).toHaveCount(2);
  await expect(paths(page).locator('path')).toHaveAttribute('d', /C/u);
  await page.keyboard.press('Delete');
  await expect(points.locator('rect')).toHaveCount(4);
  await expect(paths(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(points).toHaveCount(0);
  await expect(paths(page)).toHaveCount(1);
});

const look = (page: Page, name: string) => dialogOf(page).getByRole('group', { name: 'Look' }).getByRole('spinbutton', { name, exact: true });
const refusal = (page: Page) => page.getByRole('status').getByText('Limit reached').first();

test('what would be more than a board holds is not put on it, and code that cannot go there stays in its dialog', async ({ inside: page }) => {
  await ready(page);
  const code = page.getByRole('dialog', { name: 'Code' });
  const html = async () => {
    await add(page, 'HTML');
    await code.getByRole('textbox', { name: 'Code' }).fill('<p>One</p>');
    await code.getByRole('button', { name: 'Insert', exact: true }).click();
  };
  await html();
  await expect(things(page)).toHaveCount(1);
  await page.mouse.click(40, 700);
  // Five doublings, and then one at a time.
  for (let many = 1; many < 32; many *= 2) {
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+d');
    await expect(things(page)).toHaveCount(many * 2);
  }
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+d');
  await expect(refusal(page)).toBeVisible();
  await expect(things(page)).toHaveCount(32);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Escape');
  await dialogOf(page).getByRole('button', { name: 'Fit the window' }).click();
  await things(page).last().click({ force: true });
  for (let more = 33; more <= 50; more += 1) await page.keyboard.press('ControlOrMeta+d');
  await expect(things(page)).toHaveCount(50);
  await page.keyboard.press('ControlOrMeta+d');
  await html();
  await expect(code.getByRole('textbox', { name: 'Code' })).toHaveValue('<p>One</p>');
  await expect(code.getByText('Limit reached').first()).toBeVisible();
  await code.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(things(page)).toHaveCount(50);
});

test('sizing several as one takes none of them further out than a board takes', async ({ inside: page }) => {
  await ready(page);
  for (const [at, top] of [[1, 0], [2, 1100]] as const) {
    await page.keyboard.press('r');
    await drag(page, [300 + at * 150, 200], [400 + at * 150, 300]);
    await look(page, 'X').fill('0');
    await look(page, 'Y').fill(String(top));
    await look(page, 'Y').press('Enter');
    await page.mouse.click(40, 700);
  }
  await page.keyboard.press('ControlOrMeta+a');
  await expect(look(page, 'H')).toHaveValue('1200');
  await look(page, 'W').fill('10000');
  await look(page, 'W').press('Enter');
  await expect(refusal(page)).toBeVisible();
  await expect(things(page)).toHaveCount(2);
  await expect(look(page, 'H')).toHaveValue('1200');
  await look(page, 'W').fill('200');
  await look(page, 'W').press('Enter');
  await expect(look(page, 'H')).toHaveValue('2400');
});

test('Tab puts in no more than the field takes, and a line is written on after a box was ticked', async ({ inside: page }) => {
  await ready(page);
  await add(page, 'Code');
  await writing(page).fill('x'.repeat(9999));
  await writing(page).evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(0, 0));
  await page.keyboard.press('Tab');
  await expect(writing(page)).toHaveValue('x'.repeat(9999));
  await writing(page).fill('');
  await page.keyboard.press('Escape');
  await add(page, 'List');
  await writing(page).fill('[ ] milk');
  await page.keyboard.press('Escape');
  await page.mouse.click(40, 700);
  await page.keyboard.press('l');
  await drag(page, [200, 650], [600, 650]);
  await page.mouse.click(40, 700);
  const tick = (await thing(page, 'milk').locator('.check').boundingBox())!;
  await page.mouse.click(tick.x + tick.width / 2, tick.y + tick.height / 2);
  await expect(thing(page, 'milk').locator('li')).toHaveAttribute('data-done', '');
  await page.mouse.click(40, 700);
  await page.mouse.dblclick(400, 650);
  await expect(lines(page)).toHaveCount(1);
  await expect(writing(page)).toBeFocused();
});

test('a press on the shelf that is taken away drags nothing', async ({ inside: page }) => {
  await ready(page);
  await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click();
  const shelf = page.getByRole('dialog', { name: 'Add' });
  await shelf.getByRole('button', { name: 'Content', exact: true }).click();
  await shelf.getByRole('button', { name: 'Card', exact: true }).evaluate((button) => {
    const say = (name: string, x: number, on: EventTarget) => on.dispatchEvent(new PointerEvent(name, { bubbles: true, pointerId: 7, pointerType: 'pen', button: 0, clientX: x, clientY: 100 }));
    say('pointerdown', 100, button);
    // A mouse beside the pen drags nothing of what the pen pressed.
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 100 }));
    say('pointercancel', 100, window);
    say('pointermove', 300, window);
  });
  await expect(shelf).toBeVisible();
});

test('a second finger on another handle neither moves nor ends the drag of the first', async ({ inside: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told where fingers are.');
  await ready(page);
  for (const at of [0, 1]) {
    await page.keyboard.press('r');
    await drag(page, [300 + at * 200, 200], [400 + at * 200, 300]);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('ControlOrMeta+a');
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [id: number, x: number, y: number][]) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
  const wide = () => look(page, 'W').inputValue().then(Number);
  await expect.poll(wide).toBe(300);
  await touch('touchStart', [[0, 600, 300]]);
  await touch('touchMove', [[0, 650, 300]]);
  await expect.poll(wide).toBeCloseTo(350, 0);
  await touch('touchStart', [[0, 650, 300], [1, 300, 200]]);
  await touch('touchMove', [[0, 650, 300], [1, 200, 150]]);
  // The second is lifted, which a move without it says, and the first goes on.
  await touch('touchMove', [[0, 700, 300]]);
  await touch('touchEnd', []);
  await expect.poll(wide).toBeCloseTo(400, 0);
});

test('nothing is nudged further out than a board takes', async ({ inside: page }) => {
  await ready(page);
  await page.keyboard.press('r');
  await drag(page, [300, 200], [400, 300]);
  await look(page, 'X').fill('100000');
  await look(page, 'X').press('Enter');
  await dialogOf(page).locator('.hand-stage').focus();
  await page.keyboard.press('ArrowRight');
  await expect(refusal(page)).toBeVisible();
  await expect(look(page, 'X')).toHaveValue('100000');
  await page.keyboard.press('ArrowLeft');
  await expect(look(page, 'X')).toHaveValue('99999');
  await expect(things(page)).toHaveCount(1);
});

test('a frame still to be drawn is dropped with what was held', async ({ inside: page }) => {
  await ready(page);
  for (const at of [0, 1]) {
    await page.keyboard.press('r');
    await drag(page, [300 + at * 200, 200], [400 + at * 200, 300]);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('ControlOrMeta+a');
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(620, 320);
  // Moved, and closed before the next picture of the page. What goes wrong then fails the test (page.ts).
  await dialogOf(page).evaluate((dialog) => {
    dialog.querySelector('.ink-hold > i[data-at="1 1"]')!.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 700, clientY: 400 }));
    dialog.querySelector<HTMLElement>('.hand-close button')!.click();
  });
  await expect(dialogOf(page)).toHaveCount(0);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.mouse.up();
});

test('what was taken back while a handle was held stays so when that is let go', async ({ inside: page }) => {
  await ready(page);
  for (const at of [0, 1]) {
    await page.keyboard.press('r');
    await drag(page, [300 + at * 200, 200], [400 + at * 200, 300]);
    await page.keyboard.press('Escape');
  }
  await page.keyboard.press('ControlOrMeta+a');
  const wide = async () => (await boxOf(page, 0)).width;
  await page.mouse.move(600, 300);
  await page.mouse.down();
  await page.mouse.move(800, 400, { steps: 3 });
  await expect.poll(wide).toBeGreaterThan(120);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(wide).toBeCloseTo(100, 0);
  await page.mouse.up();
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await wide()).toBeCloseTo(100, 0);
});

test('a board is moved by the pointer that took hold of it, and pastes again after that was taken away', async ({ inside: page }) => {
  await ready(page);
  await page.keyboard.press('r');
  await drag(page, [300, 200], [400, 300]);
  const from = (await boxOf(page, 0)).x;
  await dialogOf(page).locator('.hand-stage').evaluate((stage) => {
    // Made up here, a pointer is none that can be held.
    stage.setPointerCapture = () => {};
    const say = (name: string, pointerId: number, more: PointerEventInit = {}) => stage.dispatchEvent(new PointerEvent(name, { bubbles: true, cancelable: true, pointerId, button: 1, clientX: 600, clientY: 500, ...more }));
    say('pointerdown', 7);
    say('pointermove', 8, { movementX: 90 });
    say('pointerup', 8, { button: 0 });
    say('pointermove', 7, { movementX: 50 });
    say('pointercancel', 7, { button: -1 });
    say('pointermove', 7, { movementX: 70 });
  });
  await expect.poll(async () => Math.round((await boxOf(page, 0)).x - from)).toBe(50);
  // So long as the button counts as pressed, nothing is pasted, nor just after.
  await page.waitForTimeout(600);
  await paste(page, '<svg viewBox="0 0 10 10"><rect width="4" height="4" fill="#111"/></svg>');
  await expect(things(page)).toHaveCount(2);
});

/** Lets the page be told that its text is taken away. Call it before the page is loaded; what it gives does it, for good. */
async function takeAway(page: Page): Promise<() => Promise<void>> {
  let line: WebSocketRoute | null = null;
  await page.routeWebSocket(/./u, (here) => { line = here; here.connectToServer(); });
  return async () => {
    // The disk does not answer for it from here on: the board stays away.
    await page.evaluate(() => {
      const { get } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.get = function (key) { return this.name === 'bodies' ? {} as IDBRequest : get.call(this, key); };
    });
    line!.send(JSON.stringify({ type: 'barred', body: 'demo-start' }));
    await expect(dialogOf(page).locator('.hand-stage .x6-graph')).toHaveCount(0);
  };
}

test('the first letters are not lost where they come before the next picture', async ({ inside: page }) => {
  await ready(page);
  // R would take up another tool, if the canvas heard it.
  await page.keyboard.press('t');
  await page.evaluate(() => {
    const [draw, held] = [window.requestAnimationFrame.bind(window), [] as FrameRequestCallback[]];
    window.requestAnimationFrame = (run) => held.push(run);
    Object.assign(window, { goOn: () => { window.requestAnimationFrame = draw; held.forEach((run) => draw(run)); } });
  });
  await page.mouse.click(300, 200);
  await page.keyboard.type('Rain');
  await page.evaluate(() => new Promise<void>((done) => { (window as unknown as { goOn: () => void }).goOn(); requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
  // Nor is what stands there by now chosen, to be written over.
  await page.keyboard.type('y');
  await expect(writing(page)).toHaveValue('Rainy');
});

test('words that are written while the board is away stay in their field, and are not closed over unasked', async ({ inside: page }) => {
  const away = await takeAway(page);
  await page.reload();
  await ready(page);
  await page.keyboard.press('t');
  await page.mouse.click(300, 200);
  await page.keyboard.type('Mine');
  await page.keyboard.press('Escape');
  await page.mouse.click(40, 700);
  await page.mouse.dblclick(300, 200);
  await writing(page).fill('Mine, and more');
  await away();
  await dialogOf(page).locator('.hand-close button').click();
  await expect(page.getByText('Leave without saving?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).last().click();
  await expect(writing(page)).toHaveValue('Mine, and more');
});

test('words that nothing has put down yet are not closed over unasked where the device goes back', async ({ inside: page }) => {
  const away = await takeAway(page);
  await page.reload();
  await ready(page);
  await page.keyboard.press('t');
  await page.mouse.click(300, 200);
  await page.keyboard.type('Mine');
  await away();
  await expect(writing(page)).toBeFocused();
  // As the back gesture of a phone asks a dialog to close: the field is not left before it.
  await dialogOf(page).evaluate((dialog) => dialog.dispatchEvent(new Event('cancel', { cancelable: true })));
  await expect(page.getByText('Leave without saving?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).last().click();
  await expect(writing(page)).toHaveValue('Mine');
});

test('code that is put in or changed while the board is away stays in its dialog', async ({ inside: page }) => {
  const away = await takeAway(page);
  await page.reload();
  await ready(page);
  const code = page.getByRole('dialog', { name: 'Code' });
  await add(page, 'HTML');
  await code.getByRole('textbox', { name: 'Code' }).fill('<p>One</p>');
  await code.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(things(page)).toHaveCount(1);
  await page.mouse.click(40, 700);
  await things(page).first().click({ force: true });
  await dialogOf(page).getByRole('button', { name: 'Code', exact: true }).click();
  await code.getByRole('textbox', { name: 'Code' }).fill('<p>Two</p>');
  await away();
  await code.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(code.getByText('Failed, try again')).toBeVisible();
  await expect(code.getByRole('textbox', { name: 'Code' })).toHaveValue('<p>Two</p>');
});

test('words that find no room to be put back stay in their field', async ({ inside: page }) => {
  test.slow();
  // An agent draws as many as a board holds, and takes the words away for one more while they are written on.
  const agent = await agentOf(page);
  const dots = Array.from({ length: 1999 }, (_, at) => ({ id: `d${at}`, kind: 'box', x: (at % 50) * 8, y: 200 + Math.floor(at / 50) * 8, w: 4, h: 4 }));
  const { markdown } = await agent('attach', { code: JSON.stringify({ board: 1, items: [{ id: 'mine', kind: 'text', x: 0, y: 0, w: 200, h: 40, text: 'Mine' }, ...dots] }), title: 'Plan' });
  const { id: post } = await agent('write', { title: 'Full', markdown: `Before.\n\n${String(markdown)}` });
  await page.goto(`/p/${String(post)}`);
  await open(page);
  await expect(things(page)).toHaveCount(2000, { timeout: 60_000 });
  await thing(page, 'Mine').dblclick({ force: true });
  await expect(writing(page)).toBeFocused();
  await writing(page).fill('Mine, and more');

  expect(await agent('write', { post, why: 'Room', board: { items: [{ id: 'mine', gone: true }, { id: 'more', kind: 'box', x: 600, y: 0, w: 4, h: 4 }] } })).toMatchObject({ changed: true });
  await expect(thing(page, 'Mine')).toHaveCount(0, { timeout: 60_000 });

  await dialogOf(page).locator('.hand-stage').focus();
  await expect(refusal(page)).toBeVisible();
  await expect(writing(page)).toHaveValue('Mine, and more');
  await writing(page).focus();
  await page.keyboard.press('Escape');
  await expect(writing(page)).toHaveCount(0);
});
