// A board in a text: begun empty, drawn on by hand, and kept as the list of
// what is on it. Several can draw on it at once.

import type { Browser } from '@playwright/test';

import { add, begin, cardOf, close, dialogOf, drag, lines, middle, open, pasteWords, press, thing, things, writing } from './drawing.ts';
import { copied, expect, letCopy, onlyWith, test, textOf, type Page } from './page.ts';

test('a board is drawn by hand: things, words, a line between them, and it stays', async ({ inside: page }) => {
  await begin(page);

  // A card is put down and written in at once.
  // Escape puts the components away, and not the board.
  await press(page, 'Add');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Add' })).toHaveCount(0);
  await expect(dialogOf(page)).toBeVisible();

  await add(page, 'Card');
  await expect(writing(page)).toBeFocused();
  // Words are written over the thing they are written in.
  const [over, under] = [(await writing(page).boundingBox())!, (await thing(page, 'Card').locator('.ink-body').boundingBox())!];
  expect([over.x - under.x, over.y - under.y].map(Math.round)).toEqual([0, 0]);
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await expect(thing(page, 'Draft')).toHaveCount(1);

  // Another one, moved aside.
  await add(page, 'Button');
  await writing(page).fill('Ship it');
  await page.keyboard.press('Escape');
  const [x, y] = await middle(page, 'Ship it');
  await drag(page, [x, y], [x + 320, y + 140]);
  const [mx, my] = await middle(page, 'Ship it');
  expect(Math.abs(mx - x - 320)).toBeLessThan(12);
  expect(Math.abs(my - y - 140)).toBeLessThan(12);

  // A line is pulled out of the side of one and dropped on the other.
  await page.mouse.click(40, 700);
  await thing(page, 'Draft').hover();
  const port = (await thing(page, 'Draft').locator('[port="right"]').boundingBox())!;
  await drag(page, [port.x + port.width / 2, port.y + port.height / 2], await middle(page, 'Ship it'));
  await expect(lines(page)).toHaveCount(1);

  // While one is held, a line still comes out of its side: it is sized by its corners.
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Ship it'));
  const wide = (await thing(page, 'Ship it').locator('.ink-body').boundingBox())!.width;
  const side = (await thing(page, 'Ship it').locator('[port="bottom"]').boundingBox())!;
  await drag(page, [side.x + side.width / 2, side.y + side.height / 2], [side.x - 200, side.y + 90]);
  await expect(lines(page)).toHaveCount(2);
  expect((await thing(page, 'Ship it').locator('.ink-body').boundingBox())!.width).toBe(wide);
  await press(page, 'Undo');
  await expect(lines(page)).toHaveCount(1);

  // Coloured, taken away, brought back.
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Draft'));
  await press(page, 'Blue');
  await expect(thing(page, 'Draft').locator('.ink-part')).toHaveClass(/tone-blue/);
  await page.keyboard.press('Delete');
  await expect(thing(page, 'Draft')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(0);
  await press(page, 'Undo');
  await expect(thing(page, 'Draft')).toHaveCount(1);
  await expect(lines(page)).toHaveCount(1);

  // A copy is one of its own, and stands beside what it is a copy of.
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Ship it'));
  await press(page, 'Duplicate');
  await expect(thing(page, 'Ship it')).toHaveCount(2);
  await page.keyboard.press('Delete');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(thing(page, 'Ship it')).toHaveCount(2);

  // Nothing is saved by hand: what readers get is taken as it goes.
  const card = cardOf(page);
  const shown = card.frameLocator('iframe:not([data-next])');
  await expect(shown.getByText('Ship it')).toHaveCount(2);
  await expect(shown.getByText('Draft')).toHaveCount(1);
  await close(page);

  // Opened again it is as it was left.
  await open(page);
  await expect(thing(page, 'Ship it')).toHaveCount(2);
  await expect(lines(page)).toHaveCount(1);

  // Words are changed where they stand, and closing at once loses nothing.
  await thing(page, 'Draft').dblclick();
  await writing(page).fill('Write');
  await page.keyboard.press('Escape');
  await close(page);
  await expect(shown.getByText('Write')).toBeVisible();
});

/** Somebody else, asked into the text, in a browser of their own. `wrong`: what broke there. */
async function another(page: Page, browser: Browser, baseURL: string) {
  const { origin } = new URL(baseURL);
  const made = await page.request.post('/api/places/demo-start/people', { headers: { origin }, data: { who: 'Lin', may: 'write' } });
  expect(made.status(), await made.text()).toBe(201);
  const context = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1280, height: 800 } });
  // The same copy of the demo, and their own way into it.
  await context.addCookies((await page.context().cookies()).filter(({ name }) => name === 'inkstone-demo'));
  const { link } = await made.json() as { link: string };
  const entered = await context.request.post('/api/login/link', { headers: { origin }, data: { code: link.split('#')[1] } });
  expect(entered.status(), await entered.text()).toBe(200);
  // Not through the door, as above: who they are, and a way to come back.
  for (const [of, data] of [['account', { name: 'Lin', email: '' }], ['account/password', { password: crypto.randomUUID() }]] as const) {
    const done = await context.request.post(`/api/${of}`, { headers: { origin }, data });
    expect(done.status(), await done.text()).toBe(200);
  }
  const lin = await context.newPage();
  const wrong: string[] = [];
  lin.on('pageerror', ({ message }) => wrong.push(message));
  await lin.goto('/p/demo-start');
  await expect(textOf(lin)).toContainText('Inkstone is where you write');
  return { lin, context, wrong };
}

test('two draw on one board at once: both changes stand, each takes back their own, and each sees the other', async ({ inside: page, browser, baseURL }) => {
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText('Draft')).toBeVisible();

  // Somebody else is asked in, and opens the same board.
  const { lin, context, wrong } = await another(page, browser, baseURL!);
  await open(lin);
  await expect(thing(lin, 'Draft')).toHaveCount(1);

  // Both put things down and move them at the same time.
  await Promise.all([
    (async () => {
      await add(page, 'Button');
      await writing(page).fill('Ship it');
      await page.keyboard.press('Escape');
    })(),
    (async () => {
      await add(lin, 'Tag');
      await writing(lin).fill('Later');
      await lin.keyboard.press('Escape');
    })(),
  ]);
  for (const who of [page, lin]) for (const words of ['Draft', 'Ship it', 'Later']) await expect(thing(who, words)).toHaveCount(1);

  // What one holds, and where their pointer is, the other sees, with their name.
  await lin.mouse.click(40, 700);
  await lin.mouse.click(...await middle(lin, 'Later'));
  const seen = dialogOf(page).locator('.ink-seen');
  await expect(seen.locator('.ink-seen-box')).toHaveText('Lin');
  await expect(seen.locator('.ink-seen-pointer')).toHaveText('Lin');
  await expect(dialogOf(lin).locator('.ink-seen')).toContainText('Ada');

  // Moved by one, it goes there for the other, who keeps what they hold.
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Ship it'));
  await lin.mouse.click(40, 700);
  const [before] = await middle(page, 'Draft');
  // By its left end, which what was put down later does not cover.
  const card = (await thing(lin, 'Draft').locator('.ink-body').boundingBox())!;
  await drag(lin, [card.x + 16, card.y + 16], [card.x - 284, card.y + 176]);
  await expect.poll(async () => Math.round((await middle(page, 'Draft'))[0] - before)).toBeLessThan(-280);
  await expect(dialogOf(page).getByRole('button', { name: 'Duplicate' })).toBeVisible();

  // Words that are being written stay while the other draws.
  await thing(page, 'Ship it').dblclick();
  await writing(page).fill('Ship it now');
  await add(lin, 'Card');
  await writing(lin).fill('Review');
  await lin.keyboard.press('Escape');
  await expect(thing(page, 'Review')).toHaveCount(1);
  await expect(writing(page)).toHaveValue('Ship it now');
  await page.keyboard.press('Escape');
  await expect(thing(lin, 'Ship it now')).toHaveCount(1);

  // Each takes back what they did, and nothing of the other.
  await press(page, 'Undo');
  await expect(thing(lin, 'Ship it now')).toHaveCount(0);
  await expect(thing(lin, 'Review')).toHaveCount(1);
  await press(lin, 'Undo');
  await expect(thing(page, 'Review')).toHaveCount(0);
  await expect(thing(page, 'Ship it')).toHaveCount(1);

  // Gone, they are not seen.
  await close(lin);
  await expect(seen).toHaveCount(0);

  // What is written into its place in the text, as an agent or a restore would, comes onto the open board.
  await expect(cardOf(lin).frameLocator('iframe:not([data-next])').getByText('Ship it', { exact: true })).toBeVisible();
  await cardOf(lin).hover();
  await cardOf(lin).getByRole('button', { name: 'Code', exact: true }).click();
  const code = lin.getByRole('textbox', { name: 'Code or description' });
  const board = JSON.parse(await code.inputValue()) as { items: object[] };
  await code.fill(JSON.stringify({ ...board, items: [...board.items, { id: 'outside', kind: 'tag', x: 0, y: 0, text: 'From outside' }] }));
  await lin.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(thing(page, 'From outside')).toHaveCount(1);
  await expect(thing(page, 'Draft')).toHaveCount(1);
  // Still gone: nothing is said of a canvas that is closed.
  await expect(seen).toHaveCount(0);

  // And what both did is what readers get.
  await close(page);
  for (const words of ['Draft', 'Ship it', 'Later', 'From outside']) await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText(words, { exact: true })).toBeVisible();
  expect(wrong).toEqual([]);
  await context.close();
});

test('two boards of one text that say they are one, and are not, stay two', async ({ inside: page, browser, baseURL }) => {
  const cards = textOf(page).locator('.ed-widget');
  const before = await cards.count();
  for (const words of ['One', 'Two']) {
    await textOf(page).getByRole('paragraph').last().click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/widget');
    await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
    await page.keyboard.press('Enter');
    await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify({ board: 1, id: 'same', items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: words }] }));
    await page.getByRole('button', { name: 'Insert', exact: true }).click();
    await expect(cards.last().frameLocator('iframe:not([data-next])').getByText(words)).toBeVisible();
  }
  const change = async (who: Page, card: number) => {
    const one = textOf(who).locator('.ed-widget').nth(before + card);
    await one.hover();
    await one.getByRole('button', { name: 'Edit', exact: true }).click();
  };
  await change(page, 1);
  await expect(thing(page, 'Two')).toHaveCount(1);

  // Somebody else draws on the first meanwhile: none of it comes to the second.
  const { lin, context, wrong } = await another(page, browser, baseURL!);
  await change(lin, 0);
  await expect(thing(lin, 'One')).toHaveCount(1);
  await add(lin, 'Tag');
  await writing(lin).fill('More');
  await lin.keyboard.press('Escape');
  await expect(textOf(lin).locator('.ed-widget').nth(before).frameLocator('iframe:not([data-next])').getByText('More')).toBeAttached();
  await expect(cards.nth(before).frameLocator('iframe:not([data-next])').getByText('More')).toBeAttached();
  await expect(thing(page, 'Two')).toHaveCount(1);
  for (const words of ['One', 'More']) await expect(thing(page, words)).toHaveCount(0);
  await expect(cards.nth(before + 1).frameLocator('iframe:not([data-next])').getByText('Two')).toBeAttached();
  expect(wrong).toEqual([]);
  await context.close();
});

test('a board brings components of its own, and nothing in them runs', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  const html = '<div class="tile"><h3>{title}</h3><p>{body}</p><img src="data:," onerror="window.top.ran = 1"><script>window.ran = 1</scr' + 'ipt></div>';
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify({ board: 1, parts: { price: { html } }, items: [{ id: 'a', kind: 'price', x: 0, y: 0, text: 'Yearly\n<b>30</b>' }] }));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const card = textOf(page).locator('.ed-widget').last();
  await expect(card.frameLocator('iframe:not([data-next])').getByText('<b>30</b>')).toBeVisible();

  await card.hover();
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(thing(page, 'Yearly')).toHaveCount(1);
  await add(page, 'price');
  await writing(page).fill('Monthly');
  await page.keyboard.press('Escape');
  await expect(thing(page, 'Monthly').locator('.tile h3')).toHaveText('Monthly');
  expect(await page.evaluate(() => (window as { ran?: number }).ran)).toBeUndefined();
  await expect(dialogOf(page).locator('script, [onerror]')).toHaveCount(0);
});

test('what a hand does by the way breaks nothing', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  // More words than a thing holds would take the thing away with them.
  await writing(page).fill('Draft '.repeat(2000));
  // The Enter that ends the writing of Chinese or Japanese is, in Safari, no longer said to compose.
  await writing(page).evaluate((field) => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true })));
  await expect(writing(page)).toBeVisible();
  expect((await writing(page).inputValue()).length).toBe(10_000);
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await expect(thing(page, 'Draft')).toHaveCount(1);

  // A press on the point of a box, without leaving it, is no line.
  await page.mouse.click(40, 700);
  await thing(page, 'Draft').hover();
  const point = (await thing(page, 'Draft').locator('[port="right"]').boundingBox())!;
  await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
  await expect(lines(page)).toHaveCount(0);

  // Escape in what is opened from the board puts that away, and not the board.
  await add(page, 'HTML');
  const code = page.getByRole('dialog', { name: 'Code' });
  await code.getByRole('textbox', { name: 'Code' }).fill('<p>Kept</p>');
  await page.keyboard.press('Escape');
  await expect(code).toHaveCount(0);
  await expect(dialogOf(page)).toBeVisible();

  // A line alone is not copied with what it joins.
  await add(page, 'Button');
  await writing(page).fill('Ship it');
  await page.keyboard.press('Escape');
  const [x, y] = await middle(page, 'Ship it');
  await drag(page, [x, y], [x + 320, y + 160]);
  await thing(page, 'Draft').hover();
  const from = (await thing(page, 'Draft').locator('[port="right"]').boundingBox())!;
  const to = (await thing(page, 'Ship it').locator('.ink-body').boundingBox())!;
  await drag(page, [from.x + from.width / 2, from.y + from.height / 2], [to.x + to.width / 2, to.y + to.height / 2]);
  await expect(lines(page)).toHaveCount(1);
  await page.mouse.click(40, 700);
  // Half way along it, wherever its corners take it.
  await page.mouse.click(...await lines(page).locator('path.ink-line').evaluate((path: SVGPathElement): [number, number] => {
    const at = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!);
    return [at.x, at.y];
  }));
  await expect(dialogOf(page).getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
  await expect(dialogOf(page).getByRole('button', { name: 'Duplicate', exact: true })).toHaveCount(0);
  // The clipboard is the browser's: what an earlier test left on it would be pasted as a thing.
  await letCopy(page);
  await page.evaluate(() => navigator.clipboard.writeText('').catch(() => undefined));
  await page.keyboard.press('ControlOrMeta+d');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(things(page)).toHaveCount(2);
  await expect(lines(page)).toHaveCount(1);
});

test('what runs in an html thing goes on while it is moved', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'HTML');
  const code = page.getByRole('dialog', { name: 'Code' });
  await code.getByRole('textbox', { name: 'Code' }).fill('<p>Running</p>');
  await code.getByRole('button', { name: 'Insert', exact: true }).click();
  const frame = dialogOf(page).locator('.ink-html iframe');
  await expect(dialogOf(page).frameLocator('.ink-html iframe').getByText('Running')).toBeVisible();
  await frame.evaluate((element) => { element.dataset.same = 'yes'; });
  await page.mouse.click(40, 700);
  const box = (await things(page).boundingBox())!;
  // All of them: inside the thing, its frame takes the pointer.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await things(page).boundingBox())!.x).toBeGreaterThan(box.x + 10);
  // Past the picture that is taken of it, after which the board is read again. The frame that is looked into may give way to the next one just then.
  await expect(() => expect(cardOf(page).frameLocator('iframe:not([data-next])').frameLocator('iframe:not([data-next])').getByText('Running')).toBeVisible({ timeout: 2000 })).toPass({ timeout: 15_000 });
  await page.waitForTimeout(4000);
  await expect(frame).toHaveAttribute('data-same', 'yes');
});

test('a board that was left before its picture was taken gets it when opened again', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('First');
  await page.keyboard.press('Escape');
  const shown = cardOf(page).frameLocator('iframe:not([data-next])');
  await expect(shown.getByText('First')).toBeVisible();

  // Drawn, and gone at once: the picture is owed for two seconds yet.
  await add(page, 'Card');
  await writing(page).fill('Second');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(cardOf(page)).toBeVisible();
  await expect(shown.getByText('First')).toBeVisible();
  await expect(shown.getByText('Second')).toHaveCount(0);

  await open(page);
  await expect(thing(page, 'Second')).toHaveCount(1);
  await expect(shown.getByText('Second')).toBeVisible();
});

const lineOf = (page: Page, words: string) => thing(page, words).locator('.tile li');
/** What is said lies over the board, where it can be seen. */
const said = (page: Page, words: string) => dialogOf(page).getByRole('status').getByText(words);

test('what two write on one thing at once all stays, and each takes back only their own words', async ({ inside: page, browser, baseURL }) => {
  await begin(page);
  await add(page, 'List');
  await writing(page).fill('Todo\nCover');
  await page.keyboard.press('Escape');
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText('Cover')).toBeVisible();
  const { lin, context, wrong } = await another(page, browser, baseURL!);
  await open(lin);

  // Opened again, writing goes on at the end, and Enter is a new line of it.
  await thing(page, 'Cover').dblclick();
  await expect(writing(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mine');
  await expect(writing(page)).toHaveValue('Todo\nCover\nMine');
  await thing(lin, 'Cover').dblclick();
  await expect(writing(lin)).toBeFocused();
  await lin.keyboard.press('Enter');
  await lin.keyboard.type('Theirs');
  await lin.keyboard.press('Escape');
  await expect(lineOf(page, 'Theirs')).toHaveCount(2);
  await page.keyboard.press('Escape');
  for (const who of [page, lin]) await expect(lineOf(who, 'Todo')).toHaveText(['Cover', 'Mine', 'Theirs']);
  await press(page, 'Undo');
  for (const who of [page, lin]) await expect(lineOf(who, 'Todo')).toHaveText(['Cover', 'Theirs']);
  await press(page, 'Redo');
  for (const who of [page, lin]) await expect(lineOf(who, 'Todo')).toHaveText(['Cover', 'Mine', 'Theirs']);

  // Both rewrite one line: both versions stand, and whoever was last is told.
  await thing(page, 'Cover').dblclick();
  await writing(page).fill('Todo\nArt\nMine\nTheirs');
  await thing(lin, 'Cover').dblclick();
  await writing(lin).fill('Todo\nPhoto\nMine\nTheirs');
  await lin.keyboard.press('Escape');
  await expect(lineOf(page, 'Photo')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(said(page, 'Others changed it meanwhile, so both are kept')).toBeVisible();
  for (const who of [page, lin]) await expect(lineOf(who, 'Todo')).toHaveText(['Art', 'Photo', 'Mine', 'Theirs']);

  // Taken away by one while the other writes on it: the words are not gone.
  await thing(page, 'Todo').dblclick();
  await expect(writing(page)).toBeFocused();
  await page.keyboard.type(' still');
  await lin.mouse.click(40, 700);
  const box = (await thing(lin, 'Todo').locator('.ink-body').boundingBox())!;
  await lin.mouse.click(box.x + 8, box.y + 8);
  await lin.keyboard.press('Delete');
  await expect(thing(page, 'Todo')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(said(page, 'It was removed meanwhile, so yours was put back')).toBeVisible();
  for (const who of [page, lin]) await expect(lineOf(who, 'Todo').last()).toHaveText('Theirs still');

  expect(wrong).toEqual([]);
  await context.close();
});

test('words are written in the letters and the place they will stand in, also from far off and by touch', async ({ inside: page, browserName }) => {
  await begin(page);
  await add(page, 'Sticky note');
  await writing(page).fill('One\nTwo');
  await page.keyboard.press('Escape');
  const words = thing(page, 'Two').locator('.ink-note p');
  const drawn = await words.evaluate((element) => { const { fontFamily, textAlign, color } = getComputedStyle(element); return { fontFamily, textAlign, color }; });
  const middleOf = async (of: ReturnType<typeof writing>) => { const box = (await of.boundingBox())!; return box.y + box.height / 2; };
  const before = await middleOf(words);
  const looks = () => writing(page).evaluate((field: HTMLTextAreaElement) => {
    const { fontFamily, textAlign, color, fontSize, lineHeight, backgroundColor } = getComputedStyle(field);
    return { fontFamily, textAlign, color, fontSize: parseFloat(fontSize), apart: parseFloat(lineHeight) / parseFloat(fontSize), backgroundColor, caret: field.selectionStart, length: field.value.length };
  });

  await thing(page, 'Two').dblclick();
  await expect(writing(page)).toBeFocused();
  const open = await looks();
  expect(open).toMatchObject({ ...drawn, backgroundColor: 'rgba(0, 0, 0, 0)', caret: 7, length: 7 });
  expect(Math.abs(await middleOf(writing(page)) - before)).toBeLessThan(4);
  // What stood there is not seen under what is written.
  await expect(words).toHaveCSS('color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(words).toHaveCSS('color', drawn.color);

  // Only Chromium can be told that a screen is touched.
  if (browserName !== 'chromium') return;
  // Far off, and on a screen that is touched, where small letters are made larger: lines still stand apart.
  await (await page.context().newCDPSession(page)).send('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (let step = 0; step < 3; step += 1) await press(page, 'Smaller');
  await thing(page, 'Two').dblclick();
  await expect(writing(page)).toBeFocused();
  const far = await looks();
  expect(far.apart).toBeGreaterThan(1.2);
  expect(far.fontSize).toBeGreaterThanOrEqual(16);
  const [field, note] = [(await writing(page).boundingBox())!, (await thing(page, 'Two').locator('.ink-body').boundingBox())!];
  expect(Math.abs(field.width - note.width)).toBeLessThan(2);
});

test('words that are being written when the board is closed are not lost', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await thing(page, 'Draft').dblclick();
  await writing(page).fill('Draft\nand more');
  await close(page);
  await open(page);
  await expect(thing(page, 'and more')).toHaveCount(1);
});

test('a board is got into by two presses on it or by Edit, and words for an agent say which post and board they are about', async ({ inside: page }) => {
  await letCopy(page);
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  // What the menu begins with is all that is seen of it.
  await page.keyboard.type('/');
  await expect(page.getByRole('option', { name: 'Board' })).toBeInViewport();
  await page.getByRole('option', { name: 'Board' }).click();
  await add(page, 'Card');
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await close(page);
  const card = cardOf(page);
  await expect(card.frameLocator('iframe:not([data-next])').getByText('Draft')).toBeVisible();

  await card.locator('.ed-media').dblclick();
  await expect(dialogOf(page)).toBeVisible();
  await close(page);
  await card.hover();
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(dialogOf(page)).toBeVisible();
  await close(page);

  await card.hover();
  await card.getByRole('button', { name: 'Describe the change' }).click();
  await card.getByRole('textbox', { name: 'Code or description' }).fill('Add a step');
  await card.getByRole('button', { name: /Copy for an agent/u }).click();
  const words = await copied(page);
  expect(words).toContain('(id `demo-start`)');
  expect(words).toMatch(/That is about the board `[\w-]+` in my post /u);
  expect(words).not.toContain('give all of it back');
  // The clipboard is the browser's, and the next test in it may paste. Where it cannot be written unasked, it cannot be read by them either.
  await page.evaluate(() => navigator.clipboard.writeText('').catch(() => undefined));
});

test('a board that is written from elsewhere stays as it was until the new one is drawn, and nothing under it moves', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('Before');
  await page.keyboard.press('Escape');
  await close(page);
  const card = cardOf(page);
  await expect(card.frameLocator('iframe:not([data-next])').getByText('Before')).toBeVisible();
  const high = (await card.locator('.ed-media').boundingBox())!.height;

  // Every frame that is put where it is seen without having been drawn out of sight first, and every height the board has meanwhile.
  await card.locator('.ed-media').evaluate((media, high) => {
    const seen = window as unknown as { bare: number; heights: Set<number> };
    [seen.bare, seen.heights] = [0, new Set([Math.round(high)])];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) if (node instanceof HTMLIFrameElement && !node.hasAttribute('data-next')) seen.bare += 1;
    }).observe(media, { childList: true });
    const look = () => { seen.heights.add(Math.round(media.getBoundingClientRect().height)); requestAnimationFrame(look); };
    look();
  }, high);

  await card.hover();
  await card.getByRole('button', { name: 'Code', exact: true }).click();
  const code = card.getByRole('textbox', { name: 'Code or description' });
  await code.fill((await code.inputValue()).replace('Before', 'After'));
  await card.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(card.frameLocator('iframe:not([data-next])').getByText('After')).toBeVisible();
  await expect(card.locator('iframe')).toHaveCount(1);
  expect(await page.evaluate(() => { const seen = window as unknown as { bare: number; heights: Set<number> }; return [seen.bare, seen.heights.size]; })).toEqual([0, 1]);
});

test('on a computer without Chinese letters, a board in a text is set in those of the site', async ({ inside: page }) => {
  await onlyWith(page.context());
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('雨');
  await page.keyboard.press('Escape');
  await close(page);
  // Its frame has no origin, so the letters have to be let in and be given out to strangers.
  const card = cardOf(page).frameLocator('iframe:not([data-next])');
  await expect(card.getByText('雨')).toBeVisible();
  await expect.poll(() => card.locator(':root').evaluate(async () => (await document.fonts.load("450 14px 'Chinese Fitted'", '雨')).map(({ status }) => status))).toEqual(['loaded']);
});

test('a board still being drawn offers no "Edit" that would open something else', async ({ inside: page }) => {
  await begin(page);
  await add(page, 'Card');
  await writing(page).fill('Draft');
  await page.keyboard.press('Escape');
  await close(page);
  await expect(page.getByRole('status', { name: 'Saved' }).or(cardOf(page))).toBeVisible();

  // Its frame is slow to come, as on a slow line.
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  await page.route('**/widget/**', async (route) => { await held; await route.continue(); });
  await page.reload();
  await cardOf(page).hover();
  await expect(cardOf(page).getByRole('button', { name: 'Code', exact: true })).toBeVisible();
  await expect(cardOf(page).getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  arrive();
  await open(page);
});

/** A card with these words, put down and written in. */
const card = async (page: Page, words: string) => {
  await add(page, 'Card');
  await writing(page).fill(words);
  await page.keyboard.press('Escape');
  await expect(thing(page, words)).toHaveCount(1);
};

test('a thing that is turned by its handle stays turned', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'Draft');
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Draft'));
  const handle = (await dialogOf(page).locator('.x6-widget-transform-rotate').boundingBox())!;
  const [x, y] = await middle(page, 'Draft');
  await drag(page, [handle.x + handle.width / 2, handle.y + handle.height / 2], [x - 150, y + 100]);
  await expect(thing(page, 'Draft')).toHaveAttribute('transform', /rotate\(/u);
  const turned = await thing(page, 'Draft').getAttribute('transform');
  // Nothing else is done to it: the turn alone is saved.
  await close(page);
  await open(page);
  await expect(thing(page, 'Draft')).toHaveAttribute('transform', turned!);
});

test('what was copied stays to be pasted after another thing is duplicated, and SVG that is pasted again comes again', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'One');
  await card(page, 'Two');
  await letCopy(page);
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'One'));
  await page.keyboard.press('ControlOrMeta+c');
  await page.mouse.click(40, 700);
  await page.mouse.click(...await middle(page, 'Two'));
  await page.keyboard.press('ControlOrMeta+d');
  await expect(thing(page, 'Two')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(thing(page, 'One')).toHaveCount(2);
  await expect(thing(page, 'Two')).toHaveCount(2);

  // Named, as a program that draws writes them.
  const svg = '<svg viewBox="0 0 400 300"><g id="pair"><rect id="wall" x="0" y="0" width="80" height="60" fill="#8a5a44"/><rect id="roof" x="100" y="0" width="80" height="60" fill="#5a2e2e"/></g><rect id="sun" x="0" y="200" width="40" height="40" fill="#fc0"/></svg>';
  await page.keyboard.press('Escape');
  await pasteWords(page, svg);
  await expect(things(page)).toHaveCount(7);
  await page.keyboard.press('Escape');
  await pasteWords(page, svg);
  await expect(things(page)).toHaveCount(10);
  // The second is a group of its own: taking away what is held takes its two and no more.
  await page.keyboard.press('Escape');
  const last = (await things(page).nth(7).locator('.ink-body').boundingBox())!;
  await page.mouse.click(last.x + last.width / 2, last.y + last.height / 2);
  await page.keyboard.press('Delete');
  await expect(things(page)).toHaveCount(8);
});

test('a second pointer ends nothing that the first is drawing', async ({ inside: page }) => {
  await begin(page);
  await press(page, 'Rectangle');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(500, 360, { steps: 4 });
  await dialogOf(page).locator('.hand-stage').evaluate((stage) => {
    for (const type of ['pointermove', 'pointerup']) stage.dispatchEvent(new PointerEvent(type, { pointerId: 77, clientX: 900, clientY: 700, bubbles: true }));
  });
  await expect(things(page)).toHaveCount(0);
  await page.mouse.move(600, 420, { steps: 4 });
  await page.mouse.up();
  await expect(things(page)).toHaveCount(1);
  const box = (await things(page).locator('.ink-body').boundingBox())!;
  expect([box.width, box.height].map(Math.round)).toEqual([200, 120]);
});

test('a button of the board is pressed by the space bar, and Vector on the shelf gives the pencil', async ({ inside: page }) => {
  await begin(page);
  // It is off until the board is there: a click waits for that, but the focus does not.
  const plus = dialogOf(page).getByRole('button', { name: 'Add', exact: true });
  await expect(plus).toBeEnabled();
  await plus.focus();
  await page.keyboard.press('Space');
  const shelf = page.getByRole('dialog', { name: 'Add' });
  await expect(shelf).toBeVisible();
  await shelf.getByRole('button', { name: 'Shapes', exact: true }).click();
  await shelf.getByRole('button', { name: 'Vector', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(shelf).toHaveCount(0);
  await expect(dialogOf(page).getByRole('button', { name: 'Pencil', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await drag(page, [400, 300], [600, 380]);
  await expect(things(page)).toHaveCount(1);
  // Enter on a button presses it, and writes in nothing that is held.
  await page.keyboard.press('v');
  await page.mouse.click(40, 700);
  await page.mouse.click(500, 340);
  await dialogOf(page).getByRole('button', { name: 'Duplicate', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(things(page)).toHaveCount(2);
  await expect(writing(page)).toHaveCount(0);
});

test('a board that is being moved about is let go when the system takes the pointer away', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'Draft');
  await page.mouse.move(200, 600);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(240, 600, { steps: 4 });
  const [at] = await middle(page, 'Draft');
  await dialogOf(page).locator('.hand-stage').evaluate((stage) => { stage.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1, bubbles: true })); });
  await page.mouse.move(400, 600, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  expect((await middle(page, 'Draft'))[0]).toBe(at);
});

test('coming nearer before the board has come breaks nothing', async ({ inside: page }) => {
  let come = () => {};
  const held = new Promise<void>((done) => { come = done; });
  // What the board waits for before it is drawn.
  await page.context().route('**/*.wasm', async (route) => { await held; await route.continue(); });
  await begin(page);
  await press(page, 'Larger');
  await press(page, 'Smaller');
  come();
  await card(page, 'Here');
});

test('a board that cannot be made is said so', async ({ inside: page }) => {
  await page.route('**/api/widgets', (route) => route.fulfill({ status: 500, json: {} }));
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Failed, try again')).toBeVisible();
});

test('a new board put in beside an older one is the one that opens', async ({ inside: page }) => {
  // In a text of our own: the older board, and behind it a paragraph of one line, longer than a board takes up in it.
  const words = 'long enough for the older one to be nearer';
  await textOf(page).getByRole('paragraph').first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(textOf(page)).not.toContainText('Inkstone is where you write');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await card(page, 'Old');
  await close(page);
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText('Old')).toBeVisible();
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.type(words);
  // At the start of it: the new one goes behind it.
  await page.keyboard.press('Home');
  await page.keyboard.type('/board ');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialogOf(page).locator('.hand-stage .x6-graph')).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(things(page)).toHaveCount(0);
});

test('a board that cannot be told from the others of its text is not opened, and the app says so in its own words', async ({ inside: page }) => {
  await begin(page);
  await card(page, 'One');
  await close(page);
  await begin(page);
  await card(page, 'Two');
  await close(page);
  await page.reload();
  // The one that is opened is there, and the other cannot be read.
  let asked = 0;
  await page.route('**/api/widgets/*', (route) => (route.request().method() === 'GET' && (asked += 1) > 1 ? route.fulfill({ status: 500, json: { error: 'Broken' } }) : route.continue()));
  await cardOf(page).hover();
  await cardOf(page).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByText('Cannot open the widget')).toBeVisible();
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(page.getByText('Broken')).toHaveCount(0);
  expect(asked).toBeGreaterThan(1);
});

test('a box that is pressed while another writes a row above it is the one that is ticked', async ({ inside: page, browser, baseURL }) => {
  await begin(page);
  await add(page, 'List');
  await writing(page).fill('[ ] milk\n[ ] eggs');
  await page.keyboard.press('Escape');
  await expect(cardOf(page).frameLocator('iframe:not([data-next])').getByText('eggs')).toBeVisible();
  const { lin, context, wrong } = await another(page, browser, baseURL!);
  await open(lin);
  await page.mouse.click(40, 700);
  const box = (await thing(page, 'milk').locator('li').nth(1).locator('.check').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await thing(lin, 'milk').dblclick();
  await writing(lin).fill('[ ] tea\n[ ] milk\n[ ] eggs');
  await lin.keyboard.press('Escape');
  await expect(thing(page, 'tea')).toHaveCount(1);
  await page.mouse.up();
  const rows = thing(page, 'tea').locator('li');
  await expect(rows.filter({ hasText: 'eggs' })).toHaveAttribute('data-done', '');
  await expect(rows.filter({ hasText: 'milk' })).not.toHaveAttribute('data-done', '');
  expect(wrong).toEqual([]);
  await context.close();
});
