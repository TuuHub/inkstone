// A drawing in a text, changed by hand: moved, written in, taken away, and still
// the same code underneath.

import { expect, test, textOf, type Page } from './page.ts';

const DRAWING = `<svg viewBox="0 0 400 200" width="100%" font-size="16">
  <g><rect x="20" y="20" width="120" height="60" rx="8" fill="#dbe6ff"/><text x="80" y="55" text-anchor="middle">Draft</text></g>
  <g><rect x="240" y="110" width="120" height="60" rx="8" fill="#ffe0e0"/><text x="300" y="145" text-anchor="middle">Ship</text></g>
</svg>`;

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Change on screen' });
const saveOf = (page: Page) => dialogOf(page).getByRole('button', { name: 'Save', exact: true });

/** Where the middle of these words is, in the frame that is on the screen. */
async function middle(page: Page, frame: string, words: string): Promise<[number, number]> {
  const box = (await page.frameLocator(frame).getByText(words, { exact: true }).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
}

async function open(page: Page): Promise<void> {
  const card = textOf(page).locator('.ed-widget').last();
  await card.hover();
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
  // Nothing is explained where nothing is wrong.
  await expect(dialogOf(page).getByRole('status')).toBeEmpty();
  const inside = '.dialog-hand iframe';
  const there = page.frameLocator(inside);
  const [x, y] = await middle(page, inside, 'Draft');
  const [sx, sy] = await middle(page, inside, 'Ship');
  // The box goes with its words.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 8 });
  await page.mouse.up();
  const [mx, my] = await middle(page, inside, 'Draft');
  expect(Math.abs(mx - x - 60)).toBeLessThan(8);
  expect(Math.abs(my - y - 40)).toBeLessThan(8);
  const rect = (await there.locator('rect').first().boundingBox())!;
  expect(Math.abs(rect.x + rect.width / 2 - mx)).toBeLessThan(6);

  // Its colour goes on the box, which had one of its own.
  await dialogOf(page).getByRole('button', { name: 'Fill colour' }).click();
  await page.getByRole('dialog', { name: 'Fill colour' }).getByRole('textbox').fill('#c2410c');
  await expect(there.locator('rect').first()).toHaveCSS('fill', 'rgb(194, 65, 12)');
  await page.keyboard.press('Escape');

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
  const [dx, dy] = await middle(page, inside, 'Draft');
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
