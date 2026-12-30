// The canvas in a person's hand: what is dragged, pressed and pasted does what a
// person would take it to do.

import { add, begin, boxOf, cardOf, close, dialogOf, drag, lines, middle, open, pasteWords, press, thing, things, writing } from './drawing.ts';
import { expect, test, type Page } from './page.ts';

const shelf = (page: Page) => page.getByRole('dialog', { name: 'Add' });
const bar = (page: Page) => dialogOf(page).getByRole('toolbar', { name: 'Board' });
/** A thing with these words, put down and left. */
async function card(page: Page, words: string, name = 'Card', group?: string): Promise<void> {
  await add(page, name, group);
  await writing(page).fill(words);
  await page.keyboard.press('Escape');
  await expect(thing(page, words)).toHaveCount(1);
}
/** Where nothing is, on the ground. */
const nowhere = (page: Page) => page.mouse.click(1100, 640);
const hold = async (page: Page, words: string) => { await nowhere(page); await page.mouse.click(...await middle(page, words)); };
const boxes = (page: Page) => things(page).locator('.ink-body').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON() as DOMRect));
const apart = (all: DOMRect[]) => all.every((one, i) => all.every((two, j) => i === j || one.right <= two.left || two.right <= one.left || one.bottom <= two.top || two.bottom <= one.top));
/** The dots a thing is sized by stand at its corners. */
const sizedAt = async (page: Page) => (await dialogOf(page).locator('.x6-widget-transform').boundingBox())!;

test('new things find room, are dragged in from the shelf, and keep the handles and the bar by them', async ({ inside: page }) => {
  await begin(page);
  for (const words of ['One', 'Two', 'Three', 'Four', 'Five']) await card(page, words);
  expect(apart(await boxes(page))).toBe(true);

  // Dragged from the shelf, it is put down where it is let go, and written in.
  await press(page, 'Add');
  await shelf(page).getByRole('button', { name: 'Content', exact: true }).click();
  const from = (await shelf(page).getByRole('button', { name: 'Sticky note', exact: true }).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(700, 500, { steps: 6 });
  await expect(shelf(page)).toHaveCount(0);
  await page.mouse.move(1000, 560, { steps: 4 });
  await page.mouse.up();
  await expect(writing(page)).toBeFocused();
  await writing(page).fill('Here');
  await page.keyboard.press('Escape');
  const [x, y] = await middle(page, 'Here');
  expect(Math.abs(x - 1000)).toBeLessThan(12);
  expect(Math.abs(y - 560)).toBeLessThan(12);

  // The handles go with a copy, which is what is held then.
  await hold(page, 'One');
  await press(page, 'Duplicate');
  await expect(thing(page, 'One')).toHaveCount(2);
  const copy = (await thing(page, 'One').last().locator('.ink-body').boundingBox())!;
  await expect.poll(async () => Math.round((await sizedAt(page)).x + (await sizedAt(page)).width / 2 - copy.x - copy.width / 2)).toBe(0);

  // The bar is over or under what is held, and goes with it as it is sized.
  const clear = async () => {
    const [at, held] = [(await bar(page).boundingBox())!, (await thing(page, 'Here').locator('.ink-body').boundingBox())!];
    return at.y + at.height <= held.y || at.y >= held.y + held.height;
  };
  await hold(page, 'Here');
  expect(await clear()).toBe(true);
  const corner = (await dialogOf(page).locator('.x6-widget-transform [data-position="bottom-right"]').boundingBox())!;
  await drag(page, [corner.x + corner.width / 2, corner.y + corner.height / 2], [corner.x + 40, corner.y + 90]);
  expect(await clear()).toBe(true);
});

test('several are chosen with Shift, lined up and spaced, and arrows nudge them in one step', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'One');
  await card(page, 'Two');
  await card(page, 'Three');
  const [x, y] = await middle(page, 'One');
  await nowhere(page);
  await drag(page, [x, y], [260, 200]);
  await nowhere(page);
  await drag(page, await middle(page, 'Two'), [520, 340]);
  await nowhere(page);
  await drag(page, await middle(page, 'Three'), [640, 580]);

  await hold(page, 'One');
  await page.keyboard.down('Shift');
  await page.mouse.click(...await middle(page, 'Two'));
  await page.mouse.click(...await middle(page, 'Three'));
  await page.keyboard.up('Shift');
  await expect(dialogOf(page).locator('.x6-widget-selection-box')).toHaveCount(3);
  // More than one is sized by no handles.
  await expect(dialogOf(page).locator('.x6-widget-transform')).toHaveCount(0);

  await press(page, 'Align');
  await page.getByRole('menuitem', { name: 'Align left' }).click();
  await expect.poll(async () => new Set((await boxes(page)).map((box) => Math.round(box.x))).size).toBe(1);
  await press(page, 'Align');
  await page.getByRole('menuitem', { name: 'Space down' }).click();
  await expect.poll(async () => {
    const all = (await boxes(page)).toSorted((a, b) => a.y - b.y);
    return Math.abs((all[1]!.y - all[0]!.bottom) - (all[2]!.y - all[1]!.bottom)) <= 1;
  }).toBe(true);

  // One press after another is one step to take back.
  const before = await boxes(page);
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => Math.round((await boxes(page))[0]!.x - before[0]!.x)).toBe(60);
  await press(page, 'Undo');
  await expect.poll(async () => Math.round((await boxes(page))[0]!.x - before[0]!.x)).toBe(0);
});

test('a line is pulled to empty ground and a thing is there; lines and shapes are changed; the middle button only moves', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'Start', 'Rectangle', 'Shapes');
  await hold(page, 'Start');
  await drag(page, await middle(page, 'Start'), [300, 300]);
  await nowhere(page);
  await thing(page, 'Start').hover();
  const port = (await thing(page, 'Start').locator('[port="right"]').boundingBox())!;
  await drag(page, [port.x + port.width / 2, port.y + port.height / 2], [700, 305]);
  await expect(things(page)).toHaveCount(2);
  await expect(lines(page)).toHaveCount(1);
  await expect(writing(page)).toBeFocused();
  await writing(page).fill('Next');
  await page.keyboard.press('Escape');
  // In line with where it came from.
  expect(Math.round((await middle(page, 'Next'))[1])).toBe(Math.round((await middle(page, 'Start'))[1]));

  // A line that is held is taken by dots at its ends, which point nowhere.
  const [from, to] = [await boxOf(page, 'Start'), await boxOf(page, 'Next')];
  const on: [number, number] = [(from.x + from.width + to.x) / 2, from.y + from.height / 2];
  await nowhere(page);
  await page.mouse.click(...on);
  const ends = dialogOf(page).locator('[class*="arrowhead"]');
  await expect(ends).toHaveCount(2);
  await expect(ends.first()).toHaveAttribute('d', /^M -5 0 a/);
  // It is made dashed, and without its arrow.
  const stroke = lines(page).locator('.ink-line');
  await press(page, 'Dashed line');
  await expect(stroke).toHaveAttribute('stroke-dasharray', '6 5');
  await press(page, 'Arrow');
  await expect(stroke).not.toHaveAttribute('marker-end', /url/);
  await press(page, 'Dashed line');
  await expect(stroke).not.toHaveAttribute('stroke-dasharray', /./);

  // A shape is made into another, with its words and its line.
  await hold(page, 'Next');
  await press(page, 'Shape');
  await page.getByRole('dialog', { name: 'Shape' }).getByRole('button', { name: 'Diamond', exact: true }).click();
  await expect(thing(page, 'Next').locator('.ink-diamond')).toHaveCount(1);
  await expect(lines(page)).toHaveCount(1);

  // What was drawn out with the line is taken back in one step, after its words.
  for (let i = 0; i < 12 && await things(page).count() > 1; i += 1) await press(page, 'Undo');
  await expect(things(page)).toHaveCount(1);
  await expect(lines(page)).toHaveCount(0);

  // The middle button moves the board, and pastes and chooses nothing.
  await hold(page, 'Start');
  await page.keyboard.press('ControlOrMeta+c');
  await nowhere(page);
  const [bx] = await middle(page, 'Start');
  await page.mouse.move(900, 500);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(960, 500, { steps: 5 });
  await pasteWords(page, 'Stray');
  await page.mouse.up({ button: 'middle' });
  await pasteWords(page, 'Stray');
  await expect.poll(async () => Math.round((await middle(page, 'Start'))[0] - bx)).toBe(60);
  await expect(things(page)).toHaveCount(1);
  await expect(dialogOf(page).locator('.x6-widget-selection-box')).toHaveCount(0);
});

test('cards and rows are dragged to their places, a box is ticked, and tables are pasted as tables', async ({ inside: page }) => {
  await begin(page);
  const lineOf = (words: string) => thing(page, words).locator('li, .row');
  const centre = async (words: string, row: string): Promise<[number, number]> => {
    const box = (await lineOf(words).filter({ hasText: row }).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2];
  };

  await add(page, 'Column', 'Flows');
  await writing(page).fill('Todo\nDraft\nReview\nShip');
  await page.keyboard.press('Escape');
  await add(page, 'Column', 'Flows');
  await writing(page).fill('Done\nPlan');
  await page.keyboard.press('Escape');

  // Within its column, and into the other.
  await nowhere(page);
  const at = await boxOf(page, 'Todo');
  const [px, py] = await centre('Todo', 'Draft');
  await drag(page, await centre('Todo', 'Ship'), [px, py - 8]);
  await expect(lineOf('Todo')).toHaveText(['Ship', 'Draft', 'Review']);
  const [qx, qy] = await centre('Done', 'Plan');
  await drag(page, await centre('Todo', 'Review'), [qx, qy + 10]);
  await expect(lineOf('Todo')).toHaveText(['Ship', 'Draft']);
  await expect(lineOf('Done')).toHaveText(['Plan', 'Review']);
  // The column itself stayed where it was.
  expect((await boxOf(page, 'Todo')).x).toBe(at.x);
  await press(page, 'Undo');
  await expect(lineOf('Todo')).toHaveText(['Ship', 'Draft', 'Review']);
  await expect(lineOf('Done')).toHaveText(['Plan']);
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').locator('.ink-kanban li')).toHaveText(['Ship', 'Draft', 'Review', 'Plan']);

  await add(page, 'List');
  await writing(page).fill('[ ] milk\n[x] eggs');
  await page.keyboard.press('Escape');
  await nowhere(page);
  const list = thing(page, 'milk').locator('li');
  const tick = async (at: number) => {
    const box = (await list.nth(at).locator('.check').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await tick(0);
  await expect(list.first()).toHaveAttribute('data-done', '');
  await tick(1);
  await expect(list.nth(1)).not.toHaveAttribute('data-done', '');
  await expect(writing(page)).toHaveCount(0);
  await drag(page, await centre('milk', 'eggs'), await centre('milk', 'milk').then(([x, y]) => [x, y - 8]));
  await expect(list).toHaveText(['eggs', 'milk']);

  await nowhere(page);
  await page.mouse.move(1050, 620);
  await pasteWords(page, 'Name\tCount\nApples\t3\nPears\t5\n');
  const pasted = thing(page, 'Apples').locator('td, th');
  await expect(pasted).toHaveText(['Name', 'Count', 'Apples', '3', 'Pears', '5']);
  // Where the pointer is.
  const [mx, my] = await middle(page, 'Apples');
  expect(Math.abs(mx - 1050)).toBeLessThan(12);
  expect(Math.abs(my - 620)).toBeLessThan(12);
  await page.mouse.move(150, 620);
  await pasteWords(page, '| Town | Sky |\n| --- | :-: |\n| Oslo | grey |');
  await expect(thing(page, 'Oslo').locator('td, th')).toHaveText(['Town', 'Sky', 'Oslo', 'grey']);
});

test('a chart becomes another over its bar, and a list gets boxes to tick and loses them', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Chart', 'Charts');
  await writing(page).fill('bars: Trips\nMon: 3\nTue: 5');
  await page.keyboard.press('Escape');
  await expect(thing(page, 'Trips').locator('.ink-plot-bars')).toBeVisible();
  await bar(page).getByRole('button', { name: 'Chart', exact: true }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Bar chart', exact: true })).toBeChecked();
  await page.getByRole('menuitemradio', { name: 'Pie chart' }).click();
  await expect(thing(page, 'Trips').locator('.ink-plot-pie .ink-legend')).toHaveText('Mon3Tue5');

  await nowhere(page);
  await add(page, 'List');
  await writing(page).fill('Shop\nmilk\neggs');
  await page.keyboard.press('Escape');
  const boxes = thing(page, 'milk').locator('.check');
  await expect(boxes).toHaveCount(0);
  const toggle = bar(page).getByRole('button', { name: 'Checkboxes' });
  await toggle.click();
  await expect(boxes).toHaveCount(2);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(boxes).toHaveCount(0);
  await expect(thing(page, 'milk').locator('li')).toHaveText(['milk', 'eggs']);
});

test('nothing that is pressed for is lost while the board is still to come', async ({ inside: page }) => {
  // What finds the ways of lines comes late, and the board waits for it.
  await page.context().route((url) => url.pathname.endsWith('.wasm'), async (route) => { await new Promise((done) => { setTimeout(done, 1500); }); await route.continue(); });
  await begin(page);
  await expect(dialogOf(page).getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await card(page, 'One');
});

test('a file that cannot be used says so', async ({ inside: page }) => {
  await begin(page);
  const stage = dialogOf(page).locator('.hand-stage');
  for (const [name, type] of [['notes.pdf', 'application/pdf'], ['broken.png', 'image/png']] as const) {
    const data = await page.evaluateHandle(([file, mime]) => {
      const held = new DataTransfer();
      held.items.add(new File(['not what it says'], file!, { type: mime! }));
      return held;
    }, [name, type]);
    const box = (await stage.boundingBox())!;
    const at = { clientX: box.x + 300, clientY: box.y + 200 };
    await stage.dispatchEvent('dragover', { dataTransfer: data, ...at });
    await stage.dispatchEvent('drop', { dataTransfer: data, ...at });
    await expect(dialogOf(page).locator('.said').filter({ hasText: name })).toBeVisible();
    await expect(things(page)).toHaveCount(0);
  }
});

test('what an agent changes while the board is open is marked, and kept or taken back over the canvas', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'Draft');
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText('Draft')).toBeVisible();
  const id = (await thing(page, 'Draft').getAttribute('data-cell-id'))!;

  await page.evaluate(async (items) => {
    const ask = async (url: string, data: object, headers: Record<string, string> = {}) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(data) })).json();
    const { key } = await ask('/api/agents', { name: 'Robot', may: 'write', spaces: null });
    const call = async (name: string, input: object) => {
      const done = await ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }, { Authorization: `Bearer ${key}` });
      if (done.error || done.result.isError) throw new Error(JSON.stringify(done));
      return done.result.content[0].text as string;
    };
    // It writes over no words that it has not read.
    const { markdown } = JSON.parse(await call('read', { post: 'demo-start' })) as { markdown: string };
    await call('read', { post: 'demo-start', widget: [...markdown.matchAll(/:::widget \{[^\n]*?src="([^"]+)"/gu)].at(-1)![1] });
    await call('edit_board', { post: 'demo-start', board: { items }, why: 'asked' });
  }, [{ id, text: 'Changed' }, { id: 'by-robot', kind: 'card', x: 0, y: 200, text: 'New' }]);

  await expect(thing(page, 'Changed')).toHaveCount(1);
  const mark = dialogOf(page).locator('.ink-changed');
  await expect(mark.locator('.ink-seen-box')).toHaveCount(2);
  await expect(mark.locator('.ink-seen-name')).toHaveText('Robot');
  // The mark goes by itself.
  await expect(mark).toHaveCount(0, { timeout: 10_000 });

  const decide = dialogOf(page).getByRole('region', { name: 'Agent changes' });
  await expect(decide).toContainText('Robot changed');
  // Over the canvas, above the bar at its foot.
  const [asked, zoom] = [(await decide.boundingBox())!, (await dialogOf(page).locator('.hand-zoom').boundingBox())!];
  expect(asked.y + asked.height).toBeLessThanOrEqual(zoom.y);
  expect(asked.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  await decide.getByRole('button', { name: 'Revert', exact: true }).click();
  await expect(thing(page, 'Draft')).toHaveCount(1);
  await expect(thing(page, 'New')).toHaveCount(0);
  await expect(decide).toHaveCount(0);
  await expect(mark).toHaveCount(0);
  await close(page);
  // The text has the picture of what was reverted to, which is lower: the card shrinks when it is drawn, and is pointed at after that.
  const shown = cardOf(page).frameLocator('iframe:not([data-next])');
  await expect(shown.getByText('New')).toHaveCount(0);
  await expect(shown.getByText('Draft')).toBeVisible();
  await expect(cardOf(page).locator('iframe')).toHaveCount(1);
  await open(page);
  await expect(thing(page, 'Draft')).toHaveCount(1);
});

test.describe('by touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a finger on the ground moves the board, two come nearer and farther, and nothing on it is taken along', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told where fingers are.');
    await begin(page);
    await card(page, 'One');
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const swipe = async (from: [number, number][], to: [number, number][]) => {
      await touch('touchStart', from.slice(0, 1));
      if (from.length > 1) await touch('touchStart', from);
      for (let i = 1; i <= 5; i += 1) await touch('touchMove', from.map(([x, y], n) => [x + ((to[n]![0] - x) * i) / 5, y + ((to[n]![1] - y) * i) / 5]));
      await touch('touchEnd', []);
    };
    const stands = () => things(page).evaluateAll((all) => all.map((one) => one.getAttribute('transform')));

    await page.touchscreen.tap(200, 700);
    const [before, was] = [await boxOf(page, 'One'), await stands()];
    await swipe([[200, 700]], [[240, 640]]);
    const moved = await boxOf(page, 'One');
    expect([moved.x - before.x, moved.y - before.y].map(Math.round)).toEqual([40, -60]);
    expect(await stands()).toEqual(was);

    await swipe([[150, 650], [250, 650]], [[100, 650], [300, 650]]);
    expect((await boxOf(page, 'One')).width / moved.width).toBeCloseTo(2, 1);
    expect(await stands()).toEqual(was);

    // The first finger on a thing, and a second beside it: the thing stays.
    const [x, y] = await middle(page, 'One');
    await touch('touchStart', [[x, y]]);
    await touch('touchMove', [[x - 30, y + 20]]);
    await touch('touchStart', [[x - 30, y + 20], [x - 160, y + 20]]);
    for (let i = 1; i <= 4; i += 1) await touch('touchMove', [[x - 30 - i * 8, y + 20], [x - 160 + i * 8, y + 20]]);
    await touch('touchEnd', []);
    await expect.poll(stands).toEqual(was);
  });

  test('with a tool in hand one finger draws and the board stays, and a second ends the drawing and pinches', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told where fingers are.');
    await begin(page);
    await card(page, 'One');
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const draw = async (from: [number, number], to: [number, number]) => {
      await touch('touchStart', [from]);
      for (let i = 1; i <= 5; i += 1) await touch('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 5, from[1] + ((to[1] - from[1]) * i) / 5]]);
      await touch('touchEnd', []);
    };
    const drawn = async (kind: string) => (await dialogOf(page).locator(`.x6-node .ink-${kind}`).boundingBox())!;
    await page.touchscreen.tap(200, 700);
    const [card1, stands] = [await boxOf(page, 'One'), await things(page).first().getAttribute('transform')];
    const unmoved = async () => {
      expect(await boxOf(page, 'One')).toEqual(card1);
      expect(await things(page).first().getAttribute('transform')).toBe(stands);
    };

    await page.keyboard.press('r');
    await draw([150, 560], [300, 680]);
    await expect(things(page)).toHaveCount(2);
    const box = await drawn('box');
    expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([150, 560, 150, 120]);
    await unmoved();

    // The pencil stays in hand. A finger that begins on a thing draws over it, and takes it nowhere.
    await page.keyboard.press('p');
    const [x, y] = await middle(page, 'One');
    await draw([x, y], [x + 80, y + 60]);
    await expect(things(page)).toHaveCount(3);
    const path = await drawn('path');
    expect([path.x, path.y, path.width, path.height].map(Math.round)).toEqual([x, y, 80, 60].map(Math.round));
    await unmoved();

    for (const tool of ['r', 'p']) {
      await page.keyboard.press(tool);
      const was = (await boxOf(page, 'One')).width;
      await touch('touchStart', [[150, 720]]);
      await touch('touchMove', [[170, 740]]);
      await touch('touchStart', [[170, 740], [270, 740]]);
      for (let i = 1; i <= 4; i += 1) await touch('touchMove', [[170 - i * 12, 740], [270 + i * 12, 740]]);
      await touch('touchEnd', []);
      await expect.poll(async () => (await boxOf(page, 'One')).width / was).toBeGreaterThan(1.5);
      await expect(things(page)).toHaveCount(3);
      await expect(dialogOf(page).locator('.ink-trace')).toHaveCount(0);
      await expect(things(page).first()).toHaveAttribute('transform', stands!);
      // Back again, for the next.
      await touch('touchStart', [[50, 740]]);
      await touch('touchStart', [[50, 740], [370, 740]]);
      for (let i = 1; i <= 4; i += 1) await touch('touchMove', [[50 + i * 20, 740], [370 - i * 20, 740]]);
      await touch('touchEnd', []);
    }
  });

  test('a box is ticked and a card dragged by finger', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told where fingers are.');
    await begin(page);
    await add(page, 'List');
    await writing(page).fill('[ ] milk\n[ ] eggs');
    await page.keyboard.press('Escape');
    await page.touchscreen.tap(200, 700);
    const list = thing(page, 'milk').locator('li');
    const at = async (row: number, of = '.check'): Promise<[number, number]> => {
      const box = (await list.nth(row).locator(of).boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    await page.touchscreen.tap(...await at(0));
    await expect(list.first()).toHaveAttribute('data-done', '');
    await page.touchscreen.tap(200, 700);
    // Once: the press is not heard a second time when the next one is.
    await expect(list.first()).toHaveAttribute('data-done', '');
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: [number, number][]) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
    const stands = await things(page).first().getAttribute('transform');
    const [[x, y], [tx, ty]] = [await at(1, '.item > div'), await at(0, '.item > div')];
    await touch('touchStart', [[x, y]]);
    for (let i = 1; i <= 5; i += 1) await touch('touchMove', [[x + ((tx - x) * i) / 5, y + ((ty - 8 - y) * i) / 5]]);
    await touch('touchEnd', []);
    await expect(list).toHaveText(['eggs', 'milk']);
    expect(await things(page).first().getAttribute('transform')).toBe(stands);
    await expect(dialogOf(page).locator('.ink-taken')).toHaveCount(0);
  });

  test('the bar of what is held keeps off the bar at the side', async ({ inside: page }) => {
    await begin(page);
    await card(page, 'One');
    await page.touchscreen.tap(200, 700);
    await page.touchscreen.tap(...await middle(page, 'One'));
    const [held, side] = [(await bar(page).boundingBox())!, (await dialogOf(page).locator('.hand-add').boundingBox())!];
    expect(held.x).toBeGreaterThanOrEqual(side.x + side.width);
    expect(held.x + held.width).toBeLessThanOrEqual(390);
  });

  test('the shelf of components keeps each to its own place', async ({ inside: page }) => {
    await begin(page);
    for (const group of ['Shapes', 'Content', 'Charts', 'Interface', 'Flows']) {
      await press(page, 'Add');
      await shelf(page).getByRole('button', { name: group, exact: true }).click();
      // The names of the groups are all to be read.
      expect(await shelf(page).locator('.segments button').evaluateAll((all) => all.filter((one) => [one, ...one.children].some((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflowX !== 'visible')).map((one) => one.textContent))).toEqual([]);
      const spilt = await shelf(page).locator('.ink-shelf-one').evaluateAll((all) => all.flatMap((one) => {
        const box = one.getBoundingClientRect();
        const drawn = one.firstElementChild!.getBoundingClientRect();
        const out = drawn.left < box.left - 1 || drawn.right > box.right + 1 || drawn.top < box.top - 1 || drawn.bottom > box.bottom + 1;
        // What can be seen of it, and not what a finger may hit, which is larger.
        const cut = [...one.querySelectorAll('.ink-part')].some((part) => [...part.querySelectorAll('*')].some((inner) => inner.getBoundingClientRect().bottom > part.getBoundingClientRect().bottom + 1.5));
        return out || cut ? [one.querySelector('button')!.getAttribute('aria-label')] : [];
      }));
      expect(spilt).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(shelf(page)).toHaveCount(0);
    }
  });
});

test('the bar of what is held is out of the way while it is dragged, and the dots of the ground are as faint as its lines', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  await page.keyboard.press('Escape');
  const node = things(page).first();
  await node.click();
  const bar = dialogOf(page).locator('.hand-pick');
  await expect(bar).toBeVisible();
  const box = (await node.locator('.ink-body').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 80, { steps: 5 });
  await expect(bar).toBeHidden();
  await page.mouse.up();
  await expect(bar).toBeVisible();
  // A name that stands for a colour is not known in a picture: it would come out black.
  const [dots, line] = await dialogOf(page).locator('.ink-canvas').evaluate((stage) => {
    const probe = Object.assign(document.createElement('i'), { style: 'color: var(--line-2)' });
    stage.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(stage).backgroundImage, colour];
  });
  expect(dots).toContain(line!);
});

test('the bar of what is held is not under the panel beside it', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'One', 'Rectangle', 'Shapes');
  await hold(page, 'One');
  await drag(page, await middle(page, 'One'), [960, 200]);
  const at = async (one: string) => (await dialogOf(page).locator(one).boundingBox())!;
  await expect.poll(async () => { const [held, panel] = [await at('.hand-pick'), await at('.ink-inspect')]; return held.x + held.width <= panel.x; }).toBe(true);
  // Beside the thing still, and not somewhere else.
  const [held, box] = [await at('.hand-pick'), await boxOf(page, 'One')];
  expect(held.x).toBeLessThan(box.x + box.width);
  expect(held.x + held.width).toBeGreaterThan(box.x);
});
