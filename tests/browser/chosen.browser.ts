// Several posts at once: chosen in the sidebar or in a list, and then moved, put away or deleted together.

import { expect, quiet, test, type Page } from './page.ts';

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
  await expect(page.locator('.dialog-sure').getByRole('heading')).toHaveText('Delete 2 posts?');
  await page.locator('.dialog-sure').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.said')).toContainText('Moved 2 posts to the trash');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  for (const id of [HOMEWORK, SHAPES]) await expect(inSide(page, id)).toBeVisible();

  await choose(page, HOMEWORK, SHAPES);
  await page.keyboard.press('a');
  await expect(page.locator('.dialog-sure').getByRole('heading')).toHaveText('Archive 2 posts?');
  await page.locator('.dialog-sure').getByRole('button', { name: 'Archive', exact: true }).click();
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

test('a page and the one above it go elsewhere together, and lie as before when that is undone', async ({ inside: page }) => {
  // Only in a list can the page come first.
  await page.goto('/s/demo-notes');
  await rows(page).filter({ hasText: 'What to pack' }).hover();
  await page.keyboard.press('x');
  await rows(page).filter({ hasText: 'New Year by the sea' }).hover();
  await page.keyboard.press('x');
  await bar(page).getByRole('button', { name: 'Move to' }).click();
  await page.getByRole('menuitemradio', { name: 'Diary' }).click();
  const diary = page.locator('.side-group').filter({ has: page.locator('a[href="/s/demo-diary"]') });
  await expect(diary.getByText('What to pack')).toBeVisible();
  await quiet(page);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(diary.getByText('What to pack')).toHaveCount(0);
  await quiet(page);
  await page.reload();
  const top = page.locator('.side li').filter({ has: page.locator('> [data-post="demo-note-top"]') });
  await top.locator('.side-fold').first().click();
  await expect(top.locator('ul').getByText('What to pack')).toBeVisible();
});

test('with one chosen, Enter still presses the button that has the focus', async ({ inside: page }) => {
  await choose(page, MEETING);
  await bar(page).getByRole('button', { name: 'Deselect all' }).focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toHaveCount(0);
  await expect(page).toHaveURL(/demo-start/u);
});

test('where all spaces are laid out, those chosen look so under the pointer too, and go to where one of them is already', async ({ inside: page }) => {
  await page.goto('/spaces');
  const row = (id: string) => page.locator(`.room-row[data-post="${id}"]`);
  await row(MEETING).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await row('demo-day-snow').click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await expect(bar(page)).toContainText('2 selected');
  const look = (id: string) => row(id).evaluate((one) => getComputedStyle(one).backgroundColor);
  expect(await look('demo-day-snow')).toBe(await look(MEETING));
  await row(MEETING).dragTo(page.locator('.room').filter({ has: row('demo-note-conventions') }).locator('.room-head'));
  await expect(page.locator('.room').filter({ has: row('demo-note-conventions') }).locator('[data-post="demo-day-snow"]')).toBeVisible();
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

test('which of those chosen has the focus is seen, in a list and where all spaces are laid out', async ({ inside: page }) => {
  const ring = (one: Element, of?: string) => getComputedStyle(one, of).boxShadow;
  await page.goto('/spaces');
  const row = (id: string) => page.locator(`.room-row[data-post="${id}"]`);
  for (const id of [MEETING, SHAPES]) await row(id).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await page.keyboard.press('Tab');
  await row(MEETING).locator('h3 > a').focus();
  expect(await row(MEETING).evaluate(ring)).not.toBe('none');
  expect(await row(SHAPES).evaluate(ring)).toBe('none');
  await page.goto('/s/demo-notes');
  for (const at of [0, 1]) await rows(page).nth(at).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await page.keyboard.press('Tab');
  await rows(page).nth(0).locator('.entry-title > a').focus();
  expect(await rows(page).nth(0).evaluate(ring, '::before')).not.toBe('none');
  expect(await rows(page).nth(1).evaluate(ring, '::before')).toBe('none');
});
