// Without a pointer: from a new post to one that readers have.

import { expect, test, textOf } from './house.ts';

async function written(owner: import('@playwright/test').Page) {
  // What the app has to say about there being nothing is there: it has heard from the server.
  await expect(owner.getByRole('main').getByRole('button', { name: /New|Write/u }).first()).toBeVisible();
  await owner.keyboard.press('c');
  const title = owner.getByRole('textbox', { name: 'Title', exact: true });
  await expect(title).toBeFocused();
  // Enter leads to the text once that is there.
  await expect(textOf(owner)).toBeVisible();
  await owner.keyboard.type('Hands on keys');
  await owner.keyboard.press('Enter');
  await expect(textOf(owner)).toBeFocused();
  await owner.keyboard.type('No mouse was used.');
  await expect(owner.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
}

/** Tabs on until `name` has the focus. */
async function tabTo(owner: import('@playwright/test').Page, name: string) {
  const wanted = owner.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name, exact: true });
  await expect(wanted).toBeVisible();
  for (let steps = 0; steps < 10 && !await wanted.evaluate((button) => button === document.activeElement); steps += 1) await owner.keyboard.press('Tab');
  await expect(wanted).toBeFocused();
}

test('a post is written and published with the keyboard alone', async ({ house, owner }) => {
  await written(owner);
  await owner.keyboard.press('ControlOrMeta+Shift+P');
  await tabTo(owner, 'Publish');
  await owner.keyboard.press('Enter');
  await expect(owner.locator('.head').getByRole('button', { name: 'Live' })).toBeVisible();
  const reader = await house.visitor();
  await reader.goto('/read/hands-on-keys');
  await expect(reader.getByRole('main')).toContainText('No mouse was used.');
});

// The button that was pressed goes as the post goes out, and the focus with it to the page
// behind, where the panel does not hear Escape. Escape should close it as it did a moment before.
test('Escape closes what published the post, also once it is out', async ({ owner }) => {
  await written(owner);
  await owner.keyboard.press('ControlOrMeta+Shift+P');
  await tabTo(owner, 'Publish');
  await owner.keyboard.press('Enter');
  await expect(owner.locator('.head').getByRole('button', { name: 'Live' })).toBeVisible();
  // From here on it does not hold yet. What comes before has to.
  test.fail();
  await owner.keyboard.press('Escape');
  await expect(owner.getByRole('dialog', { name: 'Publish' })).toHaveCount(0, { timeout: 3000 });
});
