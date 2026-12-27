// A board as a reader is shown it: all of it, in the colours it was given, and
// no hindrance to the finger that goes down the page.

import { expect, test, textOf } from './page.ts';

const BOARD = {
  board: 1,
  items: [
    { id: 'a', kind: 'button', x: 0, y: 0, text: 'Write' },
    { id: 'b', kind: 'button', x: 400, y: 0, text: 'Send' },
    // It goes over the top of both, and what it says is higher still.
    { id: 'l', kind: 'line', from: 'a', to: 'b', fromSide: 'top', toSide: 'top', text: 'and round' },
    { id: 't', kind: 'tag', x: 0, y: 80, text: 'Plain' },
    { id: 'u', kind: 'tag', x: 120, y: 80, text: 'Toned', tone: 'blue' },
    { id: 'w', kind: 'text', x: 240, y: 80, text: 'Words' },
  ],
};

test('a reader is shown all of a board, in its colours, and can scroll past it', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify(BOARD));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const shown = textOf(page).locator('.ed-widget').last().frameLocator('iframe');
  await expect(shown.getByText('and round')).toBeVisible();

  // The line and its words are in the page, not above its edge.
  await expect.poll(() => shown.locator('.x6-edge').evaluate((edge) => {
    const box = edge.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth;
  })).toBe(true);

  const fill = (words: string) => shown.getByText(words, { exact: true }).evaluate((part) => getComputedStyle(part).backgroundColor);
  expect(await fill('Toned')).not.toBe(await fill('Plain'));
  const ink = (words: string) => shown.getByText(words, { exact: true }).evaluate((part) => [getComputedStyle(part).color, getComputedStyle(part.closest('.ink-part')!).color]);
  const [text, around] = await ink('Words');
  expect(text).toBe(around);

  expect(await shown.locator('.x6-graph').evaluate((graph) => getComputedStyle(graph).touchAction)).toBe('auto');
});
