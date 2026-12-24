// What readers get, who come with nothing: not before it is put out, and not after it is taken back.

import { expect, publish, test, textOf, write } from './house.ts';

/** The address readers have it at, as the app says it. */
const address = async (page: import('@playwright/test').Page) => {
  await page.locator('.head').getByRole('button', { name: 'Live' }).click();
  const href = await page.getByRole('dialog', { name: 'Publish' }).locator('.publish-url a').getAttribute('href');
  await page.locator('.head').getByRole('button', { name: 'Live' }).click();
  return href!;
};

test('a published post is changed and put out again, and taken back from readers', async ({ house, owner }) => {
  await write(owner, 'Tide table', 'High water at noon.');
  await publish(owner);
  const url = await address(owner);
  const reader = await house.visitor();
  await reader.goto(url);
  await expect(reader.getByRole('main')).toContainText('High water at noon.');

  await textOf(owner).click();
  await owner.keyboard.press('End');
  await owner.keyboard.type(' Low water at six.');
  const changes = owner.locator('.head').getByRole('button', { name: 'Update', exact: true });
  await expect(changes).toBeVisible();
  // Written is not put out.
  await reader.reload();
  await expect(reader.getByRole('main')).not.toContainText('Low water at six.');
  await publish(owner, 'Update');
  await reader.reload();
  await expect(reader.getByRole('main')).toContainText('Low water at six.');

  await owner.locator('.head').getByRole('button', { name: 'Live' }).click();
  await owner.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: 'Unpublish' }).click();
  await owner.getByRole('dialog', { name: 'Unpublish “Tide table”?' }).getByRole('button', { name: 'Unpublish' }).click();
  await expect(owner.locator('.head').getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  const gone = await reader.reload();
  expect(gone!.status()).toBe(404);
  await expect(reader.locator('body')).not.toContainText('High water');
  // The post is still the owner's, with all of it.
  await expect(textOf(owner)).toContainText('High water at noon. Low water at six.');
});

test('a post is given a time to go out, and the time is taken back', async ({ house, owner }) => {
  const at = await write(owner, 'Next week', 'Not before its time.');
  const head = owner.locator('.head');
  const dialog = owner.getByRole('dialog', { name: 'Publish' });
  await head.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog.getByRole('button', { name: 'Schedule' }).click();
  // Tomorrow is chosen already, and this is a week after.
  await owner.keyboard.press('ArrowDown');
  await owner.keyboard.press('Enter');
  await dialog.getByRole('spinbutton', { name: 'Hour' }).fill('09');
  await dialog.getByRole('spinbutton', { name: 'Minute' }).fill('30');
  await dialog.getByRole('button', { name: 'Schedule' }).click();
  await expect(dialog).toContainText(/Goes out .*9:30/u);
  await head.getByRole('button', { name: 'Scheduled' }).click();
  await expect(dialog).toHaveCount(0);

  // The server has it, and readers do not.
  await owner.reload();
  await expect(head.getByRole('button', { name: 'Scheduled' })).toBeVisible();
  const reader = await house.visitor();
  expect((await reader.goto('/read/next-week'))!.status()).toBe(404);

  await head.getByRole('button', { name: 'Scheduled' }).click();
  await dialog.getByRole('button', { name: 'Unschedule' }).click();
  await expect(head.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  await owner.goto(at);
  await expect(head.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  await expect(head.getByRole('button', { name: 'Scheduled' })).toHaveCount(0);
});
