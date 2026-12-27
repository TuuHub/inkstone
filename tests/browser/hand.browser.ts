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
  await card.hover();
  // What is said to an agent is under "Edit" on a widget that is no board.
  await expect(card.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Change on screen' }).click();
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
