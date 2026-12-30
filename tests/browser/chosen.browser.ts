// Several posts at once: chosen in the sidebar or in a list, and then moved, put away or deleted together.

import { expect, test, type Page } from './page.ts';

const inSide = (page: Page, id: string) => page.locator(`.side [data-post="${id}"]`);
const rows = (page: Page) => page.locator('.sheet .entries [data-post]');
const bar = (page: Page) => page.getByRole('region', { name: 'Selection' });
const chosen = (page: Page, within = '.side') => page.locator(`${within} [data-chosen]`).evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.post));
/** Chosen one by one, whatever lies between them. */
async function choose(page: Page, ...ids: string[]) {
  for (const id of ids) await inSide(page, id).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await expect(bar(page)).toContainText(`${ids.length} selected`);
}
const HOMEWORK = 'demo-note-homework', MEETING = 'demo-note-meeting', SHAPES = 'demo-note-shapes';

test('⇧ takes all up to there, ⌘⇧ and X one more or one less, and Esc lets go', async ({ inside: page }) => {
  await inSide(page, HOMEWORK).click();
  await expect(page).toHaveURL(/demo-note-homework/u);
  // From the one that is open. The page stays, and no window opens.
  await inSide(page, SHAPES).click({ modifiers: ['Shift'] });
  expect(await chosen(page)).toEqual([HOMEWORK, MEETING, SHAPES]);
  await expect(page).toHaveURL(/demo-note-homework/u);
  expect(page.context().pages()).toHaveLength(1);
  await expect(bar(page)).toContainText('3 selected');
  await inSide(page, MEETING).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  expect(await chosen(page)).toEqual([HOMEWORK, SHAPES]);
  await inSide(page, MEETING).hover();
  await page.keyboard.press('x');
  expect(await chosen(page)).toEqual([HOMEWORK, MEETING, SHAPES]);
  await page.keyboard.press('Escape');
  await expect(bar(page)).toHaveCount(0);
  expect(await chosen(page)).toEqual([]);
  // With a click on another they are let go of too.
  await choose(page, MEETING, SHAPES);
  await inSide(page, SHAPES).click();
  await expect(page).toHaveURL(/demo-note-shapes/u);
  await expect(bar(page)).toHaveCount(0);
});

test('in a list ⇧ with an arrow goes on, and ⌘A takes all of it', async ({ inside: page }) => {
  await page.goto('/drafts');
  await expect(rows(page)).toHaveCount(8);
  await rows(page).nth(1).hover();
  await page.keyboard.press('x');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(bar(page)).toContainText('3 selected');
  await page.keyboard.press('Shift+ArrowUp');
  await expect(bar(page)).toContainText('2 selected');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(bar(page)).toContainText('8 selected');
  await bar(page).getByRole('button', { name: 'Deselect all' }).click();
  await expect(bar(page)).toHaveCount(0);
});

test('several are deleted, put away and moved together, and one step back brings all of them again', async ({ inside: page }) => {
  await choose(page, HOMEWORK, SHAPES);
  await inSide(page, SHAPES).click({ button: 'right' });
  // Only what can be done with all of them.
  await expect(page.getByRole('menuitem', { name: 'Archive' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.locator('.said')).toContainText('Moved 2 posts to the trash');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toBeVisible();

  await choose(page, HOMEWORK, SHAPES);
  await page.keyboard.press('a');
  await expect(page.locator('.said').last()).toContainText('Archived 2 posts');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toBeVisible();

  const guide = page.locator('.side-group').filter({ has: page.locator('a[href="/s/demo-guide"]') });
  await choose(page, HOMEWORK, SHAPES);
  await bar(page).getByRole('button', { name: 'Move to' }).click();
  await page.getByRole('menuitemradio', { name: 'House Guide' }).click();
  for (const id of [HOMEWORK, SHAPES]) await expect(guide.locator(`[data-post="${id}"]`)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
  for (const id of [HOMEWORK, SHAPES]) await expect(guide.locator(`[data-post="${id}"]`)).toHaveCount(0);
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toBeVisible();
});

test('those chosen are dragged together, and lie there in the order they had', async ({ inside: page }) => {
  // Both spaces in sight.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await choose(page, SHAPES, HOMEWORK);
  const to = (await inSide(page, 'demo-guide-kitchen').boundingBox())!;
  await inSide(page, SHAPES).dragTo(inSide(page, 'demo-guide-kitchen'), { targetPosition: { x: 60, y: to.height - 2 } });
  const guide = page.locator('.side-group').filter({ has: page.locator('a[href="/s/demo-guide"]') }).locator('[data-post]');
  await expect.poll(() => guide.evaluateAll((all) => all.map((one) => (one as HTMLElement).dataset.post).slice(0, 4))).toEqual(['demo-guide-arrive', 'demo-guide-kitchen', HOMEWORK, SHAPES]);
  await expect(guide).toHaveCount(6);
  await expect(bar(page)).toHaveCount(0);
});

test('what readers have is not deleted with others, and it says why', async ({ inside: page }) => {
  await page.goto('/published');
  await expect(rows(page)).toHaveCount(4);
  await rows(page).first().hover();
  await page.keyboard.press('x');
  await page.keyboard.press('Shift+ArrowDown');
  await bar(page).getByRole('button', { name: 'Delete' }).click({ force: true });
  await expect(page.locator('.said')).toContainText('Unpublish first');
  await page.keyboard.press('ControlOrMeta+Backspace');
  await expect(rows(page)).toHaveCount(4);
  await expect(bar(page)).toContainText('2 selected');
});
