// A board in a text: begun empty, drawn on by hand, and kept as the list of
// what is on it.

import { expect, test, textOf, type Page } from './page.ts';

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Board' });
const press = (page: Page, name: string) => dialogOf(page).getByRole('button', { name, exact: true }).click();
const things = (page: Page) => dialogOf(page).locator('.x6-node');
const lines = (page: Page) => dialogOf(page).locator('.x6-edge');
const writing = (page: Page) => dialogOf(page).getByRole('textbox', { name: 'Text' });
const thing = (page: Page, words: string) => things(page).filter({ hasText: words });
const middle = async (page: Page, words: string): Promise<[number, number]> => {
  const box = (await thing(page, words).locator('.ink-body').boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

test('a board is drawn by hand: things, words, a line between them, and it stays', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialogOf(page)).toBeVisible();

  // A box is put down and written in at once.
  await press(page, 'Add box');
  await writing(page).fill('Draft');
  await page.keyboard.press('Enter');
  await expect(thing(page, 'Draft')).toHaveCount(1);

  // Another one, moved aside.
  await press(page, 'Add ellipse');
  await writing(page).fill('Ship it');
  await page.keyboard.press('Enter');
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
  await expect(thing(page, 'Draft').locator('.ink-body')).toHaveClass(/tone-blue/);
  await page.keyboard.press('Delete');
  await expect(thing(page, 'Draft')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(0);
  await press(page, 'Undo');
  await expect(thing(page, 'Draft')).toHaveCount(1);
  await expect(lines(page)).toHaveCount(1);

  await press(page, 'Save');
  await expect(dialogOf(page)).toHaveCount(0);
  const card = textOf(page).locator('.ed-widget').last();
  const shown = card.frameLocator('iframe');
  await expect(shown.getByText('Draft')).toBeVisible();
  await expect(shown.getByText('Ship it')).toBeVisible();

  // Opened again it is as it was left, and leaving it untouched asks nothing.
  await card.hover();
  await card.getByRole('button', { name: 'Change on screen' }).click();
  await expect(thing(page, 'Ship it')).toHaveCount(1);
  await expect(lines(page)).toHaveCount(1);
  await press(page, 'Cancel');
  await expect(dialogOf(page)).toHaveCount(0);

  // Words are changed where they stand.
  await card.hover();
  await card.getByRole('button', { name: 'Change on screen' }).click();
  await thing(page, 'Draft').dblclick();
  await writing(page).fill('Write');
  await page.keyboard.press('Enter');
  await press(page, 'Save');
  await expect(shown.getByText('Write')).toBeVisible();
});
