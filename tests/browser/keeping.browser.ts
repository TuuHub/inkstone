// What was written is had again: from the trash, from an older version, and by a word in it.

import { expect, lines, test, textOf, write } from './house.ts';

test('a post put in the trash is gone from the lists and brought back whole', async ({ owner }) => {
  const at = await write(owner, 'Thrown out', 'Still here afterwards.');
  await owner.locator('.head').getByRole('button', { name: 'More' }).click();
  await owner.getByRole('menuitem', { name: 'Delete' }).click();
  await owner.goto('/drafts');
  const listed = owner.getByRole('main').getByRole('link', { name: 'Thrown out' });
  await expect(owner.getByRole('main')).not.toBeEmpty();
  await expect(listed).toHaveCount(0);
  // Its address says where it went.
  await owner.goto(at);
  await expect(owner.getByText('“Thrown out” is in the trash')).toBeVisible();

  await owner.goto('/trash');
  await expect(owner.getByRole('main')).toContainText('Thrown out');
  await owner.getByRole('main').getByRole('button', { name: 'Restore' }).click();
  await expect(owner.getByText('Nothing in the trash')).toBeVisible();
  await owner.goto('/drafts');
  await expect(listed.first()).toBeVisible();
  await listed.first().click();
  await expect.poll(() => lines(owner)).toEqual(['Still here afterwards.']);
});

test('an older version is looked at and brought back', async ({ owner }) => {
  await write(owner, 'Two drafts', 'The first way of saying it.');
  const history = owner.getByRole('dialog', { name: 'Version history' });
  const open = async () => {
    await owner.locator('.head').getByRole('button', { name: 'Saved' }).click();
    await owner.getByRole('menuitem', { name: 'Version history' }).click();
  };
  // A name keeps it as it is now.
  await open();
  await history.getByRole('button', { name: 'Name this version' }).click();
  await history.getByRole('textbox', { name: 'Name this version' }).fill('First way');
  await owner.keyboard.press('Enter');
  await expect(history.getByRole('button', { name: /First way/u })).toBeVisible();
  await history.getByRole('button', { name: 'Close' }).click();

  await textOf(owner).click({ clickCount: 3 });
  await owner.keyboard.type('Something else entirely.');
  await expect.poll(() => lines(owner)).toEqual(['Something else entirely.']);
  await expect(owner.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();

  await open();
  await history.getByRole('button', { name: /First way/u }).click();
  // Without the marks of what was changed in it, which show the words that went as well.
  await history.getByRole('button', { name: 'No marks' }).click();
  // Looked at, it changes nothing yet.
  await expect(history.locator('.version')).toContainText('The first way of saying it.');
  await history.getByRole('button', { name: 'Restore' }).click();
  await expect(history).toHaveCount(0);
  await expect.poll(() => lines(owner)).toEqual(['The first way of saying it.']);
  await owner.reload();
  await expect.poll(() => lines(owner)).toEqual(['The first way of saying it.']);
});

test('search finds a post by a word that is only in its text', async ({ owner }) => {
  const at = await write(owner, 'Plain title', 'Among the words stands a cormorant, once.');
  await write(owner, 'Another one', 'Nothing of the sort here.');
  await owner.goto('/');
  await owner.getByRole('main').waitFor();
  await owner.keyboard.press('ControlOrMeta+k');
  const commands = owner.getByRole('dialog', { name: 'Commands' });
  await commands.getByRole('combobox').fill('cormorant');
  // Under what was found, a new post of that name is offered.
  await expect(commands.getByRole('option')).toContainText(['Plain title', 'New post: cormorant']);
  const found = commands.getByRole('option').first();
  await expect(found).toContainText('Plain title');
  await expect(found).toContainText('a cormorant, once');
  await owner.keyboard.press('Enter');
  await expect(owner).toHaveURL(new RegExp(`${at}$`, 'u'));
  await expect(textOf(owner)).toContainText('cormorant');
});
