// What an agent changed on a board is said on the board's own picture.

import { expect, test, textOf } from './page.ts';

const BOARD = {
  board: 1,
  items: [
    { id: 'a', kind: 'card', x: 0, y: 0, text: 'Draft it' },
    { id: 'b', kind: 'card', x: 320, y: 0, text: 'Send it' },
    { id: 'c', kind: 'card', x: 0, y: 160, text: 'Old step' },
    { id: 'k', kind: 'list', x: 320, y: 160, text: 'To do\nSurvey\nCover' },
    { id: 's', kind: 'card', x: 640, y: 0, text: 'Stays' },
    { id: 'l', kind: 'line', from: 'a', to: 'b' },
  ],
};

test('what an agent changed on a board is marked on it, with the words that went, and taken away again', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/widget');
  await expect(page.getByRole('option', { name: 'Widget' })).toBeVisible();
  await page.keyboard.press('Enter');
  await page.getByRole('textbox', { name: 'Code or description' }).fill(JSON.stringify(BOARD));
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  const card = textOf(page).locator('.ed-widget').last();
  // The one that is seen: a next picture of it is drawn out of sight before it takes its place.
  const shown = card.frameLocator('iframe:not([data-next])');
  await expect(shown.getByText('Draft it')).toBeVisible();

  const changed = await page.evaluate(async () => {
    const ask = async (to: string, body: object, headers = {}) => (await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
    const { key } = await ask('/api/agents', { name: 'AI', may: 'write', spaces: null });
    const call = (args: object) => ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write', arguments: args } }, { Authorization: `Bearer ${key}` });
    const change = { post: 'demo-start', why: 'as we agreed', board: { items: [{ id: 'a', text: 'Write it' }, { id: 'c', gone: true }, { id: 'n', kind: 'card', x: 640, y: 160, text: 'New step' }, { id: 'k', text: 'To do\nCover\nPrint' }] } };
    // It reaches the server a moment after it was put in.
    for (let tries = 0; ; tries += 1) {
      const told = JSON.stringify(await call(change));
      const said = JSON.stringify(await call({ ...change, conventions_version: /conventions_version: \W+(\w+)/u.exec(told)?.[1] }));
      if (said.includes('changed') || tries > 40) return said;
      await new Promise((done) => setTimeout(done, 250));
    }
  });
  expect(changed).toContain('changed\\": true');
  await expect(shown.getByText('Write it')).toBeVisible();

  const bar = page.getByRole('region', { name: 'Agent changes' });
  await expect(bar).toContainText('AI changed Board');
  await expect(bar.locator('.agent-said')).toHaveAttribute('data-tip', /^as we agreed/u);
  await bar.getByRole('button', { name: 'Show changes' }).click();

  const marked = (change: string, id: string) => shown.locator(`.ink-differs:not(.ink-before)[data-change=${change}][data-id=${id}]`);
  await expect(marked('added', 'n')).toBeVisible();
  await expect(marked('changed', 'a')).toBeVisible();
  await expect(marked('changed', 'k')).toBeVisible();
  await expect(marked('removed', 'c')).toBeVisible();
  await expect(shown.locator('.ink-differs')).toHaveCount(4);
  // What is gone is there as it was, and faint.
  await expect(shown.locator('.x6-node[data-gone]')).toContainText('Old step');
  // The words that went stand by the new, and of a list also those that came.
  await expect(shown.locator('.ink-words-was[data-id=a] del')).toHaveText(['Draft it']);
  await expect(shown.locator('.ink-words-was[data-id=a] ins')).toHaveCount(0);
  await expect(shown.locator('.ink-words-was[data-id=k] del')).toHaveText(['Survey']);
  await expect(shown.locator('.ink-words-was[data-id=k] ins')).toHaveText(['Print']);
  // Nothing was taken out of the text, and the board is not new.
  await expect(textOf(page).locator('.ed-cut-block, .ed-put-block, .ed-gone')).toHaveCount(0);
  await expect(textOf(page).locator('.ed-redrawn')).toHaveCount(1);
  // And over the picture they are named.
  const named = ['+ New step', '− Old step', 'Draft it → Write it', 'Survey → Print · To do'];
  await expect(textOf(page).locator('.board-changes li')).toHaveText(named);
  // All that is said is in sight.
  await expect.poll(() => shown.locator(':root').evaluate(() => {
    const low = Math.max(...[...document.querySelectorAll('.ink-differs, .ink-words-was')].map((one) => one.getBoundingClientRect().bottom));
    return low - innerHeight;
  })).toBeLessThanOrEqual(1);
  await page.screenshot({ path: process.env.SHOT ?? 'test-results/board-changes.png' });

  await bar.getByRole('button', { name: 'Paragraph by paragraph' }).click();
  await expect(textOf(page).locator('.ed-cut-block')).toHaveCount(0);
  await expect(marked('removed', 'c')).toBeVisible();

  await bar.getByRole('button', { name: 'Collapse' }).click();
  await expect(shown.locator('.ink-differs, .ink-words-was, [data-gone]')).toHaveCount(0);
  await expect(shown.getByText('Old step')).toHaveCount(0);
  await expect(textOf(page).locator('.board-changes')).toHaveCount(0);

  // Where a version is looked at, the board is read and not written in: brought nearer and opened large, it is still marked.
  await page.locator('.head').getByRole('button', { name: /^More/u }).click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history.locator('.board-changes li')).toHaveText(named);
  const old = history.locator('.ed-widget').last().frameLocator('iframe:not([data-next])');
  const mark = old.locator('.ink-differs[data-id=n]');
  await expect(mark).toBeVisible();
  const apart = async () => {
    const [outline, thing] = [(await mark.boundingBox())!, (await old.locator('.x6-node[data-cell-id=n] .ink-body').boundingBox())!];
    // Under half a pixel short rounds to -0, which is not 0 to a matcher.
    return { wide: Math.round(outline.width - thing.width) + 0, from: Math.round(thing.x - outline.x) + 0, width: thing.width };
  };
  const before = await apart();
  await old.locator('.inkboard').hover({ position: { x: 20, y: 20 } });
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await apart()).width).toBeGreaterThan(before.width * 1.1);
  expect(await apart()).toMatchObject({ wide: before.wide, from: before.from });
  await old.getByRole('button', { name: 'Open large' }).click();
  const large = page.frameLocator('dialog:not(.dialog-history) > iframe');
  await expect(large.locator('.ink-differs[data-id=n]')).toBeVisible();
  await expect(large.locator('.ink-words-was[data-id=a] del')).toHaveText(['Draft it']);
});
