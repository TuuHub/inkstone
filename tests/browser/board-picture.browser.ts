// Pictures on a board: chosen, dropped or pasted, sent as a text's are, and
// there for readers. A demo takes no files, so the sending is answered here, and
// so is the file it then stands at, which the browser asks for like any other.

import { expect, test, textOf, type Page } from './page.ts';

// What stands between the page and the network would answer for the files.
test.use({ serviceWorkers: 'block' });

const FILE = `/media/${'0'.repeat(32)}.png`;
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Board' });
const things = (page: Page) => dialogOf(page).locator('.x6-node');
const pictures = (page: Page) => things(page).locator('.ink-image img');
const stage = (page: Page) => dialogOf(page).locator('.hand-stage');

/** A picture of this size, as a file would hold it. */
const png = async (page: Page, w: number, h: number) => (await page.evaluate(([wide, high]) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high });
  const paint = canvas.getContext('2d')!;
  paint.fillStyle = '#48a';
  paint.fillRect(0, 0, wide!, high!);
  return canvas.toDataURL('image/png').split(',')[1]!;
}, [w, h]));

/** A new board at the end of the text, open, on a server that takes this picture. */
async function begin(page: Page): Promise<{ file: { name: string; mimeType: string; buffer: Buffer }; sent: () => number }> {
  const buffer = Buffer.from(await png(page, 640, 400), 'base64');
  let sent = 0;
  // As the server says it: with its own address, which the board does without.
  await page.route('**/api/media', (route) => { sent += 1; return route.fulfill({ status: 201, json: { url: new URL(FILE, page.url()).href } }); });
  await page.context().route(`**${FILE}`, (route) => route.fulfill({ contentType: 'image/png', body: buffer }));
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(stage(page).locator('.x6-graph')).toBeVisible();
  return { file: { name: 'rain.png', mimeType: 'image/png', buffer }, sent: () => sent };
}

const sizes = (page: Page) => things(page).locator('.ink-body').evaluateAll((all) => all.map((one) => { const box = one.getBoundingClientRect(); return [Math.round(box.width), Math.round(box.height)]; }));

test('a picture is chosen or dropped, put down in its proportions, and readers see it', async ({ inside: page }) => {
  const { file, sent } = await begin(page);

  // The entry of the shelf asks for a file, and puts nothing down before it has one.
  await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click();
  const shelf = page.getByRole('dialog', { name: 'Add' });
  await shelf.getByRole('button', { name: 'Content', exact: true }).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), shelf.getByRole('button', { name: 'Picture', exact: true }).click()]);
  await expect(things(page)).toHaveCount(0);
  await chooser.setFiles(file);
  await expect(things(page)).toHaveCount(1);
  await expect(pictures(page)).toHaveAttribute('src', FILE);
  expect(await sizes(page)).toEqual([[320, 200]]);

  // Several at once stand side by side.
  await page.keyboard.press('Delete');
  await expect(things(page)).toHaveCount(0);
  await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click();
  const [again] = await Promise.all([page.waitForEvent('filechooser'), shelf.getByRole('button', { name: 'Picture', exact: true }).click()]);
  await again.setFiles([file, { ...file, name: 'more.png' }]);
  await expect(things(page)).toHaveCount(2);
  const [one, two] = await things(page).locator('.ink-body').evaluateAll((all) => all.map((body) => body.getBoundingClientRect().toJSON() as DOMRect));
  expect([two!.x - one!.right, two!.y - one!.y].map(Math.round)).toEqual([20, 0]);
  await page.keyboard.press('Delete');
  await expect(things(page)).toHaveCount(0);
  await dialogOf(page).getByRole('button', { name: 'Add', exact: true }).click();
  const [single] = await Promise.all([page.waitForEvent('filechooser'), shelf.getByRole('button', { name: 'Picture', exact: true }).click()]);
  await single.setFiles(file);
  await expect(things(page)).toHaveCount(1);

  // Dropped, it lies where it was let go.
  const data = await page.evaluateHandle(async (base64) => {
    const held = new DataTransfer();
    held.items.add(new File([Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))], 'wide.png', { type: 'image/png' }));
    return held;
  }, file.buffer.toString('base64'));
  const from = (await stage(page).boundingBox())!;
  const at = { clientX: from.x + 260, clientY: from.y + 180 };
  await stage(page).dispatchEvent('dragover', { dataTransfer: data, ...at });
  await stage(page).dispatchEvent('drop', { dataTransfer: data, ...at });
  await expect(things(page)).toHaveCount(2);
  const box = (await things(page).last().locator('.ink-body').boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - at.clientX)).toBeLessThan(8);
  expect(Math.abs(box.y + box.height / 2 - at.clientY)).toBeLessThan(8);

  // Pasted, it lies where the pointer is.
  const pointer = [from.x + from.width - 260, from.y + from.height - 180] as const;
  await page.mouse.move(...pointer);
  await dialogOf(page).locator('.hand').evaluate((hand, clipboardData) => { hand.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })); }, data);
  await expect(things(page)).toHaveCount(3);
  const pasted = (await things(page).last().locator('.ink-body').boundingBox())!;
  expect(Math.abs(pasted.x + pasted.width / 2 - pointer[0])).toBeLessThan(8);
  expect(Math.abs(pasted.y + pasted.height / 2 - pointer[1])).toBeLessThan(8);
  expect(sent()).toBe(6);

  // A reader's page is shut in on its own, and lets in the pictures of its site.
  const shown = textOf(page).locator('.ed-widget').last().frameLocator('iframe:not([data-next])');
  await expect(shown.locator('.ink-image img')).toHaveCount(3);
  await expect.poll(() => shown.locator('.ink-image img').evaluateAll((all) => all.map((one) => (one as HTMLImageElement).naturalWidth))).toEqual([640, 640, 640]);
});

test('what is pasted is a picture, words, or what was copied on the board', async ({ inside: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test write on the clipboard');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const { file, sent } = await begin(page);

  // At once, before anything was pressed on the canvas.
  await page.evaluate(async (base64) => {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([Uint8Array.from(atob(base64), (one) => one.charCodeAt(0))], { type: 'image/png' }) })]);
  }, file.buffer.toString('base64'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(pictures(page)).toHaveCount(1);
  expect(sent()).toBe(1);

  // Words from elsewhere are a thing of text.
  await page.evaluate(() => navigator.clipboard.writeText('Rain all day\r\n下了一天的雨'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(things(page).locator('.ink-text')).toHaveText('Rain all day下了一天的雨');
  await expect(things(page)).toHaveCount(2);

  // What is copied here is pasted as what it is, and not as its words; its words are what others get.
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(things(page).locator('.ink-text')).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Rain all day\n下了一天的雨');
  await page.keyboard.press('ControlOrMeta+x');
  await expect(things(page)).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(things(page)).toHaveCount(3);
  // Until something else is copied.
  await page.evaluate(() => navigator.clipboard.writeText('Elsewhere'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect(things(page).filter({ hasText: 'Elsewhere' })).toHaveCount(1);

  // While words are written, what is pasted goes among them.
  await things(page).filter({ hasText: 'Elsewhere' }).dblclick();
  const writing = dialogOf(page).getByRole('textbox', { name: 'Text' });
  await expect(writing).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(writing).toHaveValue('ElsewhereElsewhere');
  await page.keyboard.press('Escape');
  await expect(things(page)).toHaveCount(4);
  // Left empty: the clipboard is the browser's, and the next to paste here would get it.
  await page.evaluate(() => navigator.clipboard.writeText(''));
});
