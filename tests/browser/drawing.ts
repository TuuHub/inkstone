// What a test of a board does by hand.

import { expect, textOf, type Page } from './page.ts';

export const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Board' });
export const press = (page: Page, name: string) => dialogOf(page).getByRole('button', { name, exact: true }).click();
export const things = (page: Page) => dialogOf(page).locator('.x6-node');
export const lines = (page: Page) => dialogOf(page).locator('.x6-edge');
/** Puts one down, chosen among the components as they look. What a board brings, and HTML, stand with the content. */
export const add = async (page: Page, name: string, group = name === 'Button' ? 'Interface' : 'Content') => {
  await press(page, 'Add');
  const shelf = page.getByRole('dialog', { name: 'Add' });
  await shelf.getByRole('button', { name: group, exact: true }).click();
  await shelf.getByRole('button', { name, exact: true }).click();
};
export const writing = (page: Page) => dialogOf(page).getByRole('textbox', { name: 'Text' });
export const thing = (page: Page, words: string) => things(page).filter({ hasText: words });
export const boxOf = async (page: Page, words: string) => (await thing(page, words).locator('.ink-body').boundingBox())!;
export const middle = async (page: Page, words: string): Promise<[number, number]> => {
  const box = await boxOf(page, words);
  return [box.x + box.width / 2, box.y + box.height / 2];
};
export async function drag(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
  await page.mouse.move(...to, { steps: 4 });
  await page.mouse.up();
}

/** A new board at the end of the text, open. */
export async function begin(page: Page): Promise<void> {
  await textOf(page).getByRole('paragraph').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialogOf(page)).toBeVisible();
}
export const cardOf = (page: Page) => textOf(page).locator('.ed-widget').last();
export const open = async (page: Page) => {
  // Until all of the page is there, it can move away from under the pointer.
  await expect(async () => {
    await cardOf(page).hover();
    await cardOf(page).getByRole('button', { name: 'Edit', exact: true }).click({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(dialogOf(page)).toBeVisible();
};
export const close = async (page: Page) => {
  await press(page, 'Close');
  await expect(dialogOf(page)).toHaveCount(0);
};

/** Puts words on the clipboard of a paste, as the browser would give them. */
export const pasteWords = (page: Page, words: string) => dialogOf(page).locator('.hand').evaluate((hand, said) => {
  const data = new DataTransfer();
  data.setData('text/plain', said);
  hand.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}, words);

/** An agent that may write. Gives how it calls on the server, and what it is answered. */
export async function agentOf(page: Page): Promise<(name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>> {
  const ask = (to: string, body: object, key = '') => page.evaluate(async ([to, body, key]) => (await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) })).json(), [to, body, key] as const);
  const { key } = await ask('/api/agents', { name: 'AI', may: 'write', spaces: null }) as { key: string };
  const said = async (name: string, args: Record<string, unknown>) => (await ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, key) as { result: { content: { text: string }[] } }).result.content[0]!.text;
  return async (name, args) => {
    const first = await said(name, args);
    // Where the owner has conventions, it is told them before anything is written.
    const version = /conventions_version: \W+(\w+)/u.exec(first)?.[1];
    return JSON.parse(version ? await said(name, { ...args, conventions_version: version }) : first) as Record<string, unknown>;
  };
}
