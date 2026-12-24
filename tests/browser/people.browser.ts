// Others who are let in, each in a browser of their own.

import type { Page } from '@playwright/test';

import { expect, lines, publish, test, textOf, write, type House } from './house.ts';

/** The owner makes a link under Settings, as they would. */
async function invite(owner: Page, email: string, level: 'Read' | 'Edit'): Promise<string> {
  await owner.goto('/settings/team');
  await owner.getByRole('button', { name: 'Invite', exact: true }).click();
  const dialog = owner.getByRole('dialog', { name: 'Invite' });
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByRole('group', { name: 'Permission' }).getByText(level, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Create link' }).click();
  const link = await dialog.locator('code').innerText();
  await dialog.getByRole('button', { name: 'Done' }).click();
  return link;
}

/** Whoever was sent the link says who they are, and is in. */
async function arrive(house: House, link: string, name: string, open: 'Open' | 'Start writing'): Promise<Page> {
  const page = await house.visitor();
  await page.goto(link);
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: open }).click();
  await expect(page.locator('.door')).toHaveCount(0);
  return page;
}

const postIn = (path: string) => path.split('/').at(-1)!;

test('somebody invited to read signs in, reads, and cannot write', async ({ house, owner }) => {
  const at = await write(owner, 'For your eyes', 'Nobody else may change this.');
  const link = await invite(owner, 'ben@example.com', 'Read');
  const reader = await arrive(house, link, 'Ben', 'Open');

  await reader.goto(at);
  await expect(reader.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('For your eyes');
  const text = reader.getByRole('textbox', { name: 'Text', exact: true });
  await expect(text).toContainText('Nobody else may change this.');
  await expect(text).toHaveAttribute('contenteditable', 'false');
  await expect(reader.locator('.head').getByRole('button', { name: 'Publish' })).toHaveCount(0);
  // Not only hidden: the server says no to the same.
  expect((await house.ask(reader, 'POST', `posts/${postIn(at)}/publish`, {})).status).toBe(403);
  // The link was good for one of them.
  const another = await house.visitor();
  await another.goto(link);
  await expect(another.getByRole('alert')).toContainText('The link has expired');
});

test('somebody invited to edit writes in a post, and cannot put it out', async ({ house, owner }) => {
  const at = await write(owner, 'Ours', 'Begun by Ada. ');
  const writer = await arrive(house, await invite(owner, 'cleo@example.com', 'Edit'), 'Cleo', 'Start writing');
  await owner.goto(at);
  await writer.goto(at);
  const text = textOf(writer);
  await expect(text).toContainText('Begun by Ada.');
  await text.click();
  await writer.keyboard.press('End');
  await writer.keyboard.type('Gone on by Cleo.');
  await expect(textOf(owner)).toContainText('Gone on by Cleo.');
  await expect(writer.locator('.head').getByRole('button', { name: 'Publish' })).toHaveCount(0);
  expect((await house.ask(writer, 'POST', `posts/${postIn(at)}/publish`, {})).status).toBe(403);
  // The owner still may.
  await publish(owner);
});

test('an address that is let in already is refused at its field, and another is taken', async ({ owner }) => {
  await invite(owner, 'ben@example.com', 'Read');
  await owner.getByRole('button', { name: 'Invite', exact: true }).click();
  const dialog = owner.getByRole('dialog', { name: 'Invite' });
  const email = dialog.getByLabel('Email');
  await email.fill('ben@example.com');
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Already a member');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveValue('ben@example.com');
  await expect(dialog.locator('code')).toHaveCount(0);
  // Typing again takes the word back.
  await email.fill('bea@example.com');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.locator('code')).toContainText('/login#');
});

test('two people write in one post at once, and no word of either is lost', async ({ house, owner }) => {
  const at = await write(owner, 'Together', 'Top');
  const writer = await arrive(house, await invite(owner, 'cleo@example.com', 'Edit'), 'Cleo', 'Start writing');
  await owner.goto(at);
  await writer.goto(at);
  await expect(textOf(owner)).toContainText('Top');
  await expect(textOf(writer)).toContainText('Top');

  // A line of their own each.
  await textOf(owner).click();
  await owner.keyboard.press('End');
  await owner.keyboard.press('Enter');
  await owner.keyboard.type('.');
  await expect(textOf(writer).locator('p')).toHaveCount(2);
  await textOf(writer).locator('p').first().click();
  await writer.keyboard.press('End');

  const hers = ' one two three four five six';
  const his = ' alpha beta gamma delta epsilon zeta';
  await Promise.all([owner.keyboard.type(his, { delay: 20 }), writer.keyboard.type(hers, { delay: 20 })]);
  for (const page of [owner, writer]) await expect.poll(() => lines(page)).toEqual([`Top${hers}`, `.${his}`]);
  // And it is what the server has, for whoever opens it next.
  for (const page of [owner, writer]) await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await writer.reload();
  await expect.poll(() => lines(writer)).toEqual([`Top${hers}`, `.${his}`]);
});
