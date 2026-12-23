// A word in the margin, from the one who writes to the one whose post it is, and back.

import type { Page } from '@playwright/test';

import { expect, lines, test, textOf, write } from './house.ts';

/** The words that are marked as spoken of. Another's caret among them cuts the mark in two. */
const marked = (page: Page) => textOf(page).locator('.ed-remark').evaluateAll((all) => all.map((part) => {
  const words = part.cloneNode(true) as HTMLElement;
  for (const caret of words.querySelectorAll('.ed-caret')) caret.remove();
  return words.textContent!.replaceAll('\u2060', '');
}).join(''));

test('a comment is written, answered and settled, and both see it', async ({ house, owner }) => {
  const at = await write(owner, 'To look over', 'The ferry leaves at seven.');
  const { body } = await house.ask<{ link: string }>(owner, 'POST', 'people', { email: 'cleo@example.com', may: 'write' });
  const cleo = await house.visitor();
  await cleo.goto(body.link);
  await cleo.getByLabel('Your name').fill('Cleo');
  await cleo.getByRole('button', { name: 'Start writing' }).click();
  await expect(cleo.locator('.door')).toHaveCount(0);
  await cleo.goto(at);
  await owner.goto(at);

  await textOf(cleo).getByText('The ferry leaves at seven.').dblclick({ position: { x: 45, y: 10 } });
  await cleo.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Comment' }).click();
  await cleo.getByRole('textbox', { name: 'Comment' }).fill('Is it not at eight?');
  await cleo.getByRole('button', { name: 'Send' }).click();
  // The words it is about are marked for both.
  for (const page of [cleo, owner]) await expect.poll(() => marked(page)).toBe('ferry');

  const hers = owner.getByRole('complementary', { name: 'Comments' });
  await textOf(owner).locator('.ed-remark').first().click();
  await expect(hers).toContainText('Is it not at eight?');
  await hers.getByRole('textbox', { name: 'Reply' }).fill('Seven on Sundays.');
  await hers.getByRole('button', { name: 'Reply' }).click();
  await textOf(cleo).locator('.ed-remark').first().click();
  const his = cleo.getByRole('complementary', { name: 'Comments' });
  await expect(his).toContainText('Seven on Sundays.');

  await hers.getByRole('button', { name: 'Resolve' }).click();
  for (const page of [owner, cleo]) {
    await expect(textOf(page).locator('.ed-remark')).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Comments' }).getByText('Is it not at eight?')).toBeHidden();
  }
  // Settled, and the words are as they were.
  await expect.poll(() => lines(owner)).toEqual(['The ferry leaves at seven.']);
  await owner.reload();
  await expect.poll(() => lines(owner)).toEqual(['The ferry leaves at seven.']);
  await expect(textOf(owner).locator('.ed-remark')).toHaveCount(0);
});
