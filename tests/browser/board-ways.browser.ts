// The lines of a board go around the things and beside one another, and still do
// after somebody has moved a thing: on the board in hand, in the picture of it in
// the text, and for a reader. Measured on what is drawn.

import type { Locator } from '@playwright/test';

import { expect, test, textOf, type Page } from './page.ts';

// What stands between the page and the network would answer for the reader's page at the end.
test.use({ serviceWorkers: 'block' });

/** One under another, with lines that each pass the next by on the same side, and one all the way back. */
const BOARD = {
  board: 1,
  items: [
    ...['One', 'Two', 'Three', 'Four', 'Five'].map((text, at) => ({ id: `n${at}`, kind: 'box', x: 0, y: at * 120, text })),
    ...[0, 1, 2].map((at) => ({ id: `l${at}`, kind: 'line', from: `n${at}`, to: `n${at + 2}`, fromSide: 'right', toSide: 'right' })),
    { id: 'back', kind: 'line', from: 'n4', to: 'n0' },
  ],
};

/** What is wrong with the lines of a board as it stands on the screen. `shared`: whether lines on one another count. */
const wrongIn = (graph: Locator, shared = true) => graph.evaluate((root, shared) => {
  const boxes = [...root.querySelectorAll('.x6-node')].map((node) => ({ words: node.textContent, at: node.querySelector('.ink-body')!.getBoundingClientRect() }));
  const scale = boxes[0]!.at.width / 160;
  const wrong: string[] = [];
  const lines = [...root.querySelectorAll('.x6-edge')].map((edge) => {
    const path = edge.querySelector('path')!;
    const name = edge.getAttribute('data-cell-id')!;
    // Straight stretches go across or down; the corners between them are curves.
    let last = [0, 0];
    for (const [, command, rest] of path.getAttribute('d')!.matchAll(/([MLC])([^MLC]*)/gu)) {
      const numbers = rest!.trim().split(/[\s,]+/u).map(Number);
      const to = numbers.slice(-2);
      if (command === 'L' && Math.abs(to[0]! - last[0]!) > 1.5 && Math.abs(to[1]! - last[1]!) > 1.5) wrong.push(`${name} is slanted`);
      last = to;
    }
    const seen = path.getScreenCTM()!;
    const points = Array.from({ length: Math.ceil(path.getTotalLength() / 2) + 1 }, (_, at) => path.getPointAtLength(at * 2).matrixTransform(seen));
    return { name, points };
  });
  lines.forEach(({ name, points }, at) => {
    for (const { words, at: box } of boxes) {
      if (points.some(({ x, y }) => x > box.left + 3 * scale && x < box.right - 3 * scale && y > box.top + 3 * scale && y < box.bottom - 3 * scale)) wrong.push(`${name} goes through ${words}`);
    }
    for (const end of [points[0]!, points.at(-1)!]) {
      const reaches = boxes.some(({ at: box }) => Math.hypot(Math.max(box.left - end.x, 0, end.x - box.right), Math.max(box.top - end.y, 0, end.y - box.bottom)) <= 3 * scale);
      if (!reaches) wrong.push(`${name} ends at nothing`);
    }
    for (const other of shared ? lines.slice(at + 1) : []) {
      // Where two only cross, they are near for a few steps.
      let run = 0;
      let longest = 0;
      for (const point of points) {
        run = other.points.some((its) => Math.hypot(its.x - point.x, its.y - point.y) < 4 * scale) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      if (longest > 10) wrong.push(`${name} lies on ${other.name}`);
    }
  });
  return { lines: lines.length, wrong };
}, shared);
// The frame of a picture gives way to one with the next, which can be in the middle of being asked.
const readable = async (graph: Locator) => expect.poll(() => wrongIn(graph).catch(String), { timeout: 15_000 }).toEqual({ lines: 4, wrong: [] });

/** How far right of the first the second stands, in widths of one. */
const aside = (graph: Locator) => graph.evaluate((root) => {
  const [one, two] = ['One', 'Two'].map((words) => [...root.querySelectorAll('.x6-node')].find((node) => node.textContent === words)!.querySelector('.ink-body')!.getBoundingClientRect());
  return (two!.left - one!.left) / one!.width;
});

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Board' });

test('lines stay clear of the things and of one another when a thing is moved: in hand, in the picture and for a reader', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify(BOARD));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();

  // The picture, in a frame that may ask nobody for anything.
  const card = textOf(page).locator('.ed-widget').last();
  const picture = card.frameLocator('iframe:not([data-next])').locator('.x6-graph');
  await expect(picture.locator('.x6-edge')).toHaveCount(4);
  await readable(picture);

  // In hand.
  await card.hover();
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  const hand = dialogOf(page).locator('.hand-stage .x6-graph');
  await expect(hand.locator('.x6-edge')).toHaveCount(4);
  await readable(hand);

  // The second is moved into the way of the line that passed it by.
  const two = (await hand.locator('.x6-node').filter({ hasText: 'Two' }).locator('.ink-body').boundingBox())!;
  const [x, y] = [two.x + two.width / 2, two.y + two.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + two.width / 3, y, { steps: 5 });
  await page.mouse.move(x + two.width * 0.7, y, { steps: 5 });
  // Under the hand they stay in right angles and clear of everything.
  await expect.poll(async () => (await wrongIn(hand, false)).wrong).toEqual([]);
  await page.mouse.up();
  await expect.poll(() => aside(hand)).toBeGreaterThan(0.5);
  await readable(hand);

  // The picture that is taken of it then.
  await dialogOf(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialogOf(page)).toHaveCount(0);
  await expect.poll(() => aside(picture).catch(() => 0)).toBeGreaterThan(0.5);
  await readable(picture);

  // And what a reader is given, on a page that is not the app.
  // The picture has only what was drawn in it. What was written is kept beside it.
  const name = new URL((await card.locator('iframe:not([data-next])').getAttribute('src'))!, page.url()).pathname.split('/').at(-1)!;
  const { code } = await (await page.request.get(`/api/widgets/${name}`)).json() as { code: string };
  const origin = new URL(page.url()).origin;
  const made = await page.request.post('/api/widgets', { headers: { origin }, data: { code, title: 'Ways' } });
  expect(made.status(), await made.text()).toBe(201);
  const src = ((await made.json()) as { src: string }).src.replace('/media/', '/widget/');
  await page.route('**/elsewhere', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><iframe data-widget src="${src}" title="Ways" sandbox="allow-scripts" style="display:block;width:100%;height:760px;border:0"></iframe><script src="/widgets.js"></script>` }));
  await page.goto('/elsewhere');
  const read = page.frameLocator('iframe[data-widget]').locator('.x6-graph');
  await expect(read.locator('.x6-edge')).toHaveCount(4);
  await expect.poll(() => aside(read)).toBeGreaterThan(0.5);
  await readable(read);
});
