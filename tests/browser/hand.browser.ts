// A drawing in a text, changed by hand: moved, written in, taken away, and still
// the same code underneath.

import type { Locator } from '@playwright/test';

import { expect, test, textOf, type Page } from './page.ts';

const DRAWING = `<svg viewBox="0 0 400 200" width="100%" font-size="16">
  <g><rect x="20" y="20" width="120" height="60" rx="8" fill="#dbe6ff"/><text x="80" y="55" text-anchor="middle">Draft</text></g>
  <g><rect x="240" y="110" width="120" height="60" rx="8" fill="#ffe0e0"/><text x="300" y="145" text-anchor="middle">Ship</text></g>
</svg>`;

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Change on screen' });
const saveOf = (page: Page) => dialogOf(page).getByRole('button', { name: 'Save', exact: true });

/** Where something in the frame is on the screen. The frame is shown to scale, which Playwright leaves out of what it says of the things inside. */
async function onScreen(page: Page, inside: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const frame = page.locator('.dialog-hand iframe');
  const [around, wide] = [(await frame.boundingBox())!, await frame.evaluate((element: HTMLIFrameElement) => element.offsetWidth)];
  const box = await inside.evaluate((element) => { const { x, y, width, height } = element.getBoundingClientRect(); return { x, y, width, height }; });
  const scale = around.width / wide;
  return { x: around.x + box.x * scale, y: around.y + box.y * scale, width: box.width * scale, height: box.height * scale };
}
/** The middle of these words, there. */
async function middle(page: Page, words: string): Promise<[number, number]> {
  const box = await onScreen(page, page.frameLocator('.dialog-hand iframe').getByText(words, { exact: true }));
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function open(page: Page): Promise<void> {
  const card = textOf(page).locator('.ed-widget').last();
  // Until all of the page is there, it can move away from under the pointer.
  await expect(async () => {
    await card.hover();
    // What is said to an agent is under "Edit" on a widget that is no board.
    await expect(card.getByRole('button', { name: 'Edit', exact: true })).toBeVisible({ timeout: 2000 });
    await card.getByRole('button', { name: 'Change on screen' }).click({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(saveOf(page)).toBeEnabled();
}

test('a drawing is moved and written in by hand, and stays so', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(DRAWING);
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const card = textOf(page).locator('.ed-widget').last().locator('iframe');
  await expect(card).toBeVisible();
  const first = (await card.getAttribute('src'))!;

  await open(page);
  // Nothing is explained where nothing is wrong, and all of the drawing is in sight.
  await expect(dialogOf(page).getByRole('status')).toHaveCount(0);
  const drawing = (await page.locator('.dialog-hand iframe').boundingBox())!;
  expect(drawing.x).toBeGreaterThanOrEqual(0);
  expect(drawing.y + drawing.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const there = page.frameLocator('.dialog-hand iframe');
  const [x, y] = await middle(page, 'Draft');
  const [sx, sy] = await middle(page, 'Ship');
  // The box goes with its words.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 8 });
  await page.mouse.up();
  const [mx, my] = await middle(page, 'Draft');
  expect(Math.abs(mx - x - 60)).toBeLessThan(8);
  expect(Math.abs(my - y - 40)).toBeLessThan(8);
  const rect = await onScreen(page, there.locator('rect').first());
  expect(Math.abs(rect.x + rect.width / 2 - mx)).toBeLessThan(6);

  // Its colour goes on the box, which had one of its own.
  await dialogOf(page).getByRole('button', { name: 'Fill colour' }).click();
  await page.getByRole('dialog', { name: 'Fill colour' }).getByRole('button', { name: '#fcebeb' }).click();
  await expect(there.locator('rect').first()).toHaveCSS('fill', 'rgb(252, 235, 235)');

  // An arrow is put in, taken back and put in again.
  const arrow = there.locator('[data-inkstone-add] path');
  await dialogOf(page).getByRole('button', { name: 'Add arrow' }).click();
  await expect(arrow).toHaveCount(1);
  await dialogOf(page).getByRole('button', { name: 'Undo' }).click();
  await expect(arrow).toHaveCount(0);
  await dialogOf(page).getByRole('button', { name: 'Redo' }).click();
  await expect(arrow).toHaveCount(1);

  // The wheel moves the drawing about, and with Control it comes nearer.
  const at = async () => (await page.locator('.dialog-hand iframe').boundingBox())!;
  const before = await at();
  await page.mouse.move(200, 700);
  await page.mouse.wheel(0, 40);
  await expect.poll(async () => (await at()).y).toBeLessThan(before.y - 20);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -40);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await at()).width).toBeGreaterThan(before.width * 1.1);
  await dialogOf(page).getByRole('button', { name: 'Fit the window' }).click();
  await expect.poll(async () => Math.round((await at()).width)).toBe(Math.round(before.width));

  await page.mouse.dblclick(sx, sy);
  await there.locator('input').fill('Publish');
  await page.keyboard.press('Enter');
  await expect(there.getByText('Publish')).toBeVisible();
  await saveOf(page).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect(card).not.toHaveAttribute('src', first);
  const inText = () => textOf(page).locator('.ed-widget').last().frameLocator('iframe');
  await expect(inText().getByText('Publish')).toBeVisible();

  // Kept, and there again after the page is left.
  await page.reload();
  await expect(inText().getByText('Publish')).toBeVisible();

  // Opened again it is as it was left, and one change back is one step.
  await open(page);
  await expect(there.getByText('Publish')).toBeVisible();
  const [dx, dy] = await middle(page, 'Draft');
  await page.mouse.click(dx, dy);
  await page.keyboard.press('Delete');
  await expect(there.getByText('Draft')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(there.getByText('Draft')).toBeVisible();
  // Leaving with something not saved is asked about.
  await page.mouse.click(dx, dy);
  await page.keyboard.press('Delete');
  await dialogOf(page).getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect(inText().getByText('Draft')).toBeVisible();

  // With every change taken back it is the widget that was written, under its first address.
  await open(page);
  await dialogOf(page).getByRole('button', { name: 'Remove all changes' }).click();
  await saveOf(page).click();
  await expect(card).toHaveAttribute('src', first);
});

const SQUARE = '<svg viewBox="0 0 400 200" width="100%"><g><rect x="20" y="20" width="120" height="60" fill="#dbe6ff"/><text x="80" y="55" text-anchor="middle">Draft</text></g></svg>';

/** A post with nothing but a line in it. */
async function bare(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).click();
  await page.keyboard.type('One');
  await expect(page).toHaveURL(/\/p\//u);
}
/** A widget made by the server, as a block for the text of any page that has it open. */
async function widgetOf(page: Page, code: string, title: string): Promise<{ type: 'widget'; attrs: { src: string; title: string } }> {
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code, title } });
  const { src } = await made.json() as { src: string };
  return { type: 'widget', attrs: { src, title } };
}
/** Puts them at the end of the text, as somebody would who writes in it. */
const put = (page: Page, blocks: unknown[]) => textOf(page).evaluate((element, blocks) => {
  const { editor } = element as HTMLElement & { editor: { state: { doc: { content: { size: number } } }; commands: { insertContentAt: (at: number, what: unknown) => void } } };
  editor.commands.insertContentAt(editor.state.doc.content.size, blocks);
}, blocks);
const sources = (page: Page) => textOf(page).locator('.ed-widget iframe').evaluateAll((frames) => frames.map((frame) => frame.getAttribute('src')!.split('#')[0]!));
/** Takes all widgets out, and puts these where the text ends, one step after the other. */
const swap = (page: Page, blocks: unknown[]) => textOf(page).evaluate((element, blocks) => {
  const { editor } = element as HTMLElement & { editor: { state: { doc: { content: { size: number }; descendants: (of: (node: { type: { name: string }; nodeSize: number }, pos: number) => void) => void } }; commands: { deleteRange: (range: { from: number; to: number }) => void; insertContentAt: (at: number, what: unknown) => void } } };
  const found: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'widget') found.push({ from: pos, to: pos + node.nodeSize }); });
  for (const range of found.reverse()) editor.commands.deleteRange(range);
  if (blocks.length) editor.commands.insertContentAt(editor.state.doc.content.size, blocks);
}, blocks);
async function writeAt(page: Page, words: string, to: string): Promise<void> {
  const [x, y] = await middle(page, words);
  await page.mouse.dblclick(x, y);
  await page.frameLocator('.dialog-hand iframe').locator('input').fill(to);
  await page.keyboard.press('Enter');
}

test('a widget taken out while it is open is put back, and another put there meanwhile is left as it is', async ({ inside: page }) => {
  await bare(page);
  await put(page, [await widgetOf(page, SQUARE, 'Mine')]);
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(textOf(other).locator('.ed-widget')).toHaveCount(1);
  await page.bringToFront();

  await open(page);
  await writeAt(page, 'Draft', 'Final');
  await swap(other, []);
  await expect(textOf(page).locator('.ed-widget')).toHaveCount(0);
  await saveOf(page).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect(textOf(page).locator('.ed-widget')).toHaveCount(1);

  const theirs = await widgetOf(page, SQUARE.replace('Draft', 'Theirs'), 'Theirs');
  await open(page);
  await writeAt(page, 'Final', 'Published');
  await swap(other, [theirs]);
  await expect.poll(() => sources(page)).toEqual([`/widget/${theirs.attrs.src.split('/').at(-1)}`]);
  await saveOf(page).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect.poll(async () => (await sources(page)).length).toBe(2);
  expect(await sources(page)).toContain(`/widget/${theirs.attrs.src.split('/').at(-1)}`);
});

test('nothing is done to a widget while it is being saved', async ({ inside: page }) => {
  await bare(page);
  await put(page, [await widgetOf(page, SQUARE, 'Mine')]);
  await open(page);
  await writeAt(page, 'Draft', 'Final');
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route('**/api/widgets', async (route) => { await held; await route.continue(); });
  const [x, y] = await middle(page, 'Final');
  await saveOf(page).click();
  await expect(saveOf(page)).toBeDisabled();
  await page.mouse.dblclick(x, y);
  // Long enough for the frame to have heard of it.
  await page.waitForTimeout(300);
  await expect(page.frameLocator('.dialog-hand iframe').locator('input')).toHaveCount(0);
  release();
  await expect(dialogOf(page)).toBeHidden();

  // Also where the keys were in the frame when it began: what they do there would be shown and not kept.
  await open(page);
  await writeAt(page, 'Final', 'Last');
  let go = () => {};
  const again = new Promise<void>((done) => { go = done; });
  await page.unroute('**/api/widgets');
  await page.route('**/api/widgets', async (route) => { await again; await route.continue(); });
  const [at, down] = await middle(page, 'Last');
  await page.mouse.click(at, down);
  await page.keyboard.press('ControlOrMeta+s');
  await expect(saveOf(page)).toBeDisabled();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  await expect(page.frameLocator('.dialog-hand iframe').getByText('Last')).toBeVisible();
  go();
  await expect(dialogOf(page)).toBeHidden();
});

test('what was typed and has nothing left to be written in is not lost by saving', async ({ inside: page }) => {
  await bare(page);
  await put(page, [await widgetOf(page, SQUARE, 'Mine')]);
  await open(page);
  const [x, y] = await middle(page, 'Draft');
  await page.mouse.dblclick(x, y);
  const there = page.frameLocator('.dialog-hand iframe');
  await there.getByText('Draft').evaluate((element) => { element.remove(); });
  await there.locator('input').fill('Final');
  await saveOf(page).click();
  await expect(dialogOf(page).getByRole('status')).toHaveText('1 changes no longer have anything to apply to');
  await expect(saveOf(page)).toBeEnabled();
  await expect(there.locator('input')).toHaveValue('Final');
  // Given up, it is in the way of nothing.
  await there.locator('input').press('Escape');
  await expect(dialogOf(page).getByRole('status')).toHaveCount(0);
  await saveOf(page).click();
  await expect(dialogOf(page)).toBeHidden();
});

test('a widget that could not be opened closes no other that was opened since', async ({ inside: page }) => {
  await bare(page);
  const [first, second] = [await widgetOf(page, SQUARE, 'First'), await widgetOf(page, SQUARE.replace('Draft', 'Second'), 'Second')];
  await put(page, [first, second]);
  let fail = () => {};
  const held = new Promise<void>((done) => { fail = done; });
  await page.route(`**/api/widgets/${first.attrs.src.split('/').at(-1)}`, async (route) => { await held; await route.abort(); });
  const press = async (at: number) => {
    const card = textOf(page).locator('.ed-widget').nth(at);
    await card.hover();
    await card.getByRole('button', { name: 'Change on screen' }).click();
  };
  await press(0);
  await press(1);
  await expect(saveOf(page)).toBeEnabled();
  const over = page.waitForEvent('requestfailed');
  fail();
  await over;
  await page.waitForTimeout(300);
  await expect(dialogOf(page)).toBeVisible();
});

test('the bar over what is held stands over its middle', async ({ inside: page }) => {
  await bare(page);
  await put(page, [await widgetOf(page, SQUARE, 'Mine')]);
  await open(page);
  const [x, y] = await middle(page, 'Draft');
  await page.mouse.click(x, y);
  const bar = dialogOf(page).locator('.hand-pick');
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - x)).toBeLessThan(6);
});

// --- What runs in the frame, in a page of its own ------------------------------------------

interface Said { is: string; stuck?: boolean; lost?: number; changes?: { list: { op: string; value?: string; to?: string }[] } }
/** On what takes hold of things, which lies over all of it. */
async function press(page: Page, words: string, twice = false): Promise<void> {
  const box = (await page.getByText(words).boundingBox())!;
  await page.mouse[twice ? 'dblclick' : 'click'](box.x + box.width / 2, box.y + box.height / 2);
}
/** A page with this in it, and with what takes hold of things. It speaks to itself, as to the page around a frame. */
async function held(page: Page, body: string): Promise<() => Promise<Said[]>> {
  await page.setContent(`<!doctype html><body>${body}</body>`);
  await page.evaluate(() => {
    const heard: unknown[] = [];
    Object.assign(window, { heard });
    addEventListener('message', ({ data }: MessageEvent<{ is?: string }>) => { if (data.is) heard.push(data); });
  });
  await page.addScriptTag({ path: 'dist/parts/hand.js' });
  const heard = () => page.evaluate(() => (window as unknown as { heard: Said[] }).heard);
  await expect.poll(async () => (await heard()).some(({ is }) => is === 'ready')).toBe(true);
  return heard;
}
const ask = (page: Page, what: Record<string, unknown>) => page.evaluate((what) => new Promise<void>((done) => { postMessage({ type: 'inkstone-hand', ...what }, '*'); setTimeout(done, 50); }), what);
/** How all stands, as it was last said. */
const stateOf = async (heard: () => Promise<Said[]>) => (await heard()).filter(({ is }) => is === 'state').at(-1)!;
const listOf = async (heard: () => Promise<Said[]>) => (await stateOf(heard)).changes!.list;

test('words that are all there is can be written in, and the key for saving takes them along', async ({ page }) => {
  const heard = await held(page, '<p>Hello</p>');
  await press(page, 'Hello', true);
  await page.locator('input').fill('Good day');
  await page.keyboard.press('ControlOrMeta+s');
  await expect.poll(async () => (await heard()).at(-1)?.is).toBe('save');
  expect((await listOf(heard)).map(({ to }) => to)).toEqual(['Good day']);
});

test('a colour given after something else was done is a step of its own', async ({ page }) => {
  const heard = await held(page, '<div style="padding:40px"><p>Hello</p></div>');
  await press(page, 'Hello');
  await ask(page, { do: 'color', what: 'ink', value: '#ff0000' });
  const box = (await page.getByText('Hello').boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y + 60, { steps: 4 });
  await page.mouse.up();
  await ask(page, { do: 'color', what: 'ink', value: '#0000ff' });
  await ask(page, { do: 'undo' });
  expect((await listOf(heard)).map(({ op, value }) => value ?? op).toSorted()).toEqual(['#ff0000', 'box']);
});

test('what would be left out on the way to the page around is not taken up', async ({ page }) => {
  // Too much to know it again by.
  const heard = await held(page, `<div style="padding:40px"><p class="${'x'.repeat(4001)}">Hello</p><p>There</p></div>`);
  await press(page, 'Hello');
  await ask(page, { do: 'color', what: 'ink', value: '#ff0000' });
  expect(await listOf(heard)).toEqual([]);
  await expect(page.getByText('Hello')).toHaveCSS('color', 'rgb(0, 0, 0)');
  await press(page, 'There', true);
  await expect(page.locator('input')).toHaveAttribute('maxlength', '4000');
});

test('a change is laid over what a script draws soon after it was looked for, and never again', async ({ page }) => {
  await page.setContent('<!doctype html><body></body>');
  await page.evaluate(() => { Object.assign(window, { __changes: { width: 640, list: [{ op: 'delete', at: { tag: 'p', id: 'late', cls: '', geo: '', text: 'Gone', data: '', path: 'p:0' } }] } }); });
  await page.addScriptTag({ path: 'dist/parts/lay.js' });
  // Within the time in which it is not looked for again, and the last that is drawn.
  await page.evaluate(() => new Promise<void>((done) => { setTimeout(() => { document.body.innerHTML = '<p id="late">Gone</p>'; done(); }, 50); }));
  await expect(page.locator('#late')).toBeHidden();
});

test('a box of HTML is as large as it was dragged, however often the pointer said so', async ({ page }) => {
  await held(page, '<div style="padding:40px"><div id="box" style="width:100px;height:60px;background:#fcc">Hello</div></div>');
  await press(page, 'Hello');
  const handle = (await page.locator('[data-edge="se"]').boundingBox())!;
  const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 57, y + 33, { steps: 6 });
  await page.mouse.up();
  const box = (await page.locator('#box').boundingBox())!;
  expect(Math.abs(box.width - 157)).toBeLessThan(2);
  expect(Math.abs(box.height - 93)).toBeLessThan(2);
});

/** A page with this in it and these changes laid over it. */
async function laidOver(page: Page, body: string, list: unknown[]): Promise<void> {
  await page.setContent(`<!doctype html><body>${body}</body>`);
  await page.evaluate((list) => { Object.assign(window, { __changes: { width: 640, list } }); }, list);
  await page.addScriptTag({ path: 'dist/parts/lay.js' });
}
const signed = (text: string, id?: string) => ({ tag: 'p', ...(id ? { id } : {}), cls: '', geo: '', text, data: '', path: 'p:0' });

test('a thing with a name of its own is known by it, whatever it says by now', async ({ page }) => {
  await laidOver(page, '<p id="stable">New label</p>', [{ op: 'color', at: signed('Old label', 'stable'), prop: 'color', value: '#ff0000' }]);
  await expect(page.locator('#stable')).toHaveCSS('color', 'rgb(255, 0, 0)');
});

test('what a script wrote under a change is there when the change is taken off', async ({ page }) => {
  const at = signed('0', 'count');
  await laidOver(page, '<p id="count" style="color: black">0</p>', [{ op: 'text', at, index: 0, from: '0', to: 'Edited' }, { op: 'color', at, prop: 'color', value: '#ff0000' }]);
  const count = page.locator('#count');
  await expect(count).toHaveText('Edited');
  await count.evaluate((element) => { (element.firstChild as Text).data = '1'; element.style.color = 'blue'; });
  // The change still lies over it.
  await expect(count).toHaveText('Edited');
  await expect(count).toHaveCSS('color', 'rgb(255, 0, 0)');
  await page.evaluate(() => (window as unknown as { __laid: { set(list: unknown[]): void } }).__laid.set([]));
  await expect(count).toHaveText('1');
  await expect(count).toHaveCSS('color', 'rgb(0, 0, 255)');
});

test('what a widget wrote is there again when what was laid over it is taken off, also where both are the same or two lay there', async ({ page }) => {
  await laidOver(page, '<p id="n">0</p>', []);
  const at = { tag: 'p', id: 'n', cls: '', geo: '', text: '0', data: '', path: 'p:0' };
  const lays = (list: unknown[]) => page.evaluate((list) => (window as unknown as { __laid: { set(list: unknown[]): void } }).__laid.set(list), list);
  const writes = (data: string) => page.evaluate(async (data) => { (document.querySelector('#n')!.firstChild as Text).data = data; await new Promise((done) => setTimeout(done)); }, data);
  const one = { op: 'text', at, index: 0, from: '0', to: '1' };
  await lays([one]);
  await writes('1');
  await lays([]);
  await expect(page.locator('#n')).toHaveText('1');
  await lays([one, { ...one, at: { ...at, text: '1' }, from: '1', to: '9' }]);
  await writes('2');
  await lays([]);
  await expect(page.locator('#n')).toHaveText('2');
});

test('what is typed goes into no other words than those that were opened', async ({ page }) => {
  await held(page, '<p>first<b> units </b>second</p>');
  await press(page, 'first', true);
  await page.locator('p').evaluate((element) => { element.firstChild!.remove(); });
  await page.locator('input').fill('Mine');
  await page.keyboard.press('Enter');
  await expect(page.locator('input')).toHaveValue('Mine');
  await expect(page.locator('p')).toHaveText('units second');
});

test('words too long to be kept are not opened to be written in', async ({ page }) => {
  await held(page, `<p style="overflow:hidden;height:20px">Long ${'x'.repeat(4000)}</p><p>Short</p>`);
  await press(page, 'Long', true);
  await expect(page.locator('input')).toHaveCount(0);
  await press(page, 'Short', true);
  await expect(page.locator('input')).toHaveValue('Short');
});

test('words that are opened and left as they were stay as they are, and lines that are seen stay lines', async ({ page }) => {
  const heard = await held(page, '<div style="padding:40px"><p>Hello\n  there</p><pre style="margin-top:80px">One\nTwo</pre></div>');
  await press(page, 'Hello there', true);
  await expect(page.locator('input')).toHaveValue('Hello there');
  await page.locator('input').blur();
  await press(page, 'One', true);
  await expect(page.locator('textarea')).toHaveValue('One\nTwo');
  await page.locator('textarea').blur();
  expect((await listOf(heard).catch(() => []))).toEqual([]);
  expect(await page.locator('p, pre').evaluateAll((all) => all.map((one) => one.textContent))).toEqual(['Hello\n  there', 'One\nTwo']);
  await press(page, 'One', true);
  await page.locator('textarea').fill('One\nThree');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await listOf(heard)).map(({ to }) => to)).toEqual(['One\nThree']);
});

test('what is written in words that the widget changes meanwhile is there, and stays when something else is taken back', async ({ page }) => {
  await held(page, '<div style="padding:40px"><p>0</p></div>');
  const words = page.locator('p');
  await press(page, '0', true);
  await page.locator('input').fill('Edited');
  await page.keyboard.press('Enter');
  await words.evaluate((element) => { (element.firstChild as Text).data = '1'; });
  await expect(words).toHaveText('Edited');
  await ask(page, { do: 'add', kind: 'box', text: 'New' });
  await ask(page, { do: 'undo' });
  await expect(words).toHaveText('Edited');
  await press(page, 'Edited', true);
  await page.locator('input').fill('0');
  await page.keyboard.press('Enter');
  await expect(words).toHaveText('0');
});

test('a line that lies flat, and one that stands upright, is as long as it was dragged', async ({ page }) => {
  await held(page, '<svg width="400" height="300" style="display:block"><line id="flat" x1="40" y1="60" x2="140" y2="60" stroke="black" stroke-width="6"/><line id="upright" x1="40" y1="140" x2="40" y2="240" stroke="black" stroke-width="6"/></svg>');
  for (const [name, edge, side, dx, dy] of [['flat', 'e', 'width', 50, 0], ['upright', 's', 'height', 0, 50]] as const) {
    const long = () => page.locator(`#${name}`).evaluate((line, side) => line.getBoundingClientRect()[side], side);
    const [before, box] = [await long(), (await page.locator(`#${name}`).evaluate((line) => { const { x, y, width, height } = line.getBoundingClientRect(); return { x, y, width, height }; }))];
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const handle = (await page.locator(`[data-edge="${edge}"]`).boundingBox())!;
    const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
    expect(Math.abs((await long()) - before - 50)).toBeLessThan(3);
  }
});

test('what the widget moved and sized itself is moved and sized on from there', async ({ page }) => {
  const at = { tag: 'p', id: 'mid', cls: '', geo: '', text: 'Middle', data: '', path: 'p:0' };
  const body = '<p id="mid" style="position:absolute;left:200px;top:100px;width:80px;height:40px;margin:0;translate:-50% -50%;scale:2">Middle</p>';
  const box = () => page.locator('#mid').evaluate((element) => { const { x, y, width, height } = element.getBoundingClientRect(); return [x, y, width, height].map(Math.round); });
  await laidOver(page, body, []);
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  const [x, y, width, height] = await box() as [number, number, number, number];
  await page.evaluate(([at, w]) => { const laid = (window as unknown as { __laid: { width: number; hold(): void; set(list: unknown[]): void } }).__laid; laid.hold(); laid.width = w as number; laid.set([{ op: 'box', at, dx: 30, dy: 10, sx: 1.5, sy: 1 }]); }, [at, 640] as const);
  // Larger about its middle, which went thirty to the right and ten down.
  expect(await box()).toEqual([x + 30 - width / 4, y + 10, width * 1.5, height]);
  await page.evaluate(() => (window as unknown as { __laid: { set(list: unknown[]): void } }).__laid.set([]));
  expect(await box()).toEqual([x, y, width, height]);
});

test('what is typed goes into the words that the widget put there meanwhile, and stays where there are none', async ({ page }) => {
  const heard = await held(page, '<div style="padding:40px"><p>1\u00a0000  USD</p></div>');
  const words = page.locator('p');
  await press(page, 'USD', true);
  // A blank that keeps words together is one of the letters.
  await expect(page.locator('input')).toHaveValue('1\u00a0000 USD');
  await words.evaluate((element) => { element.textContent = '2\u00a0000 USD'; });
  await page.locator('input').fill('1\u00a0000 EUR');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await listOf(heard)).map(({ to }) => to)).toEqual(['1\u00a0000 EUR']);
  // Also into words that had been changed before.
  await press(page, 'EUR', true);
  await words.evaluate((element) => { element.textContent = '3'; });
  await page.locator('input').fill('4');
  await page.keyboard.press('Enter');
  await expect(words).toHaveText('4');
  await expect.poll(() => stateOf(heard)).toMatchObject({ lost: 0, stuck: false, changes: { list: [{ to: '4' }] } });
  await press(page, '4', true);
  await words.evaluate((element) => { element.remove(); });
  await page.locator('input').fill('Not lost');
  await page.keyboard.press('Enter');
  await expect(page.locator('input')).toHaveValue('Not lost');
  await expect.poll(async () => (await stateOf(heard)).stuck).toBe(true);
  // Nor does it go when all is saved: the page around is told of it first.
  await page.keyboard.press('Control+s');
  await expect(page.locator('input')).toHaveValue('Not lost');
  await expect.poll(async () => (await heard()).at(-1)!.is).toBe('save');
  expect((await stateOf(heard)).stuck).toBe(true);
  await page.locator('input').focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('input')).toHaveCount(0);
});
