// A whole site brought from elsewhere, out of the file it gave away.

import { resolve } from 'node:path';
import type { Page } from '@playwright/test';

import { expect, test, textOf } from './house.ts';

const file = (name: string) => resolve(import.meta.dirname, '../../packages/import/tests/exports', name);

async function bring(owner: Page, from: 'Ghost' | 'WordPress', path: string) {
  await owner.goto('/settings/data');
  const chooser = owner.waitForEvent('filechooser');
  await owner.getByRole('group', { name: 'Import from' }).getByRole('button', { name: from }).click();
  await (await chooser).setFiles(path);
  // Ghost does not say where it was, and its links need that.
  if (from === 'Ghost') await owner.getByLabel('Old site').fill('https://old.example');
  // Its pictures are at a site that nobody here can reach.
  // The export further down has a switch of the same name.
  await owner.getByRole('switch', { name: 'Include pictures and media' }).first().click();
  await owner.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(owner.getByRole('status').filter({ hasText: /^Imported \d+ posts/u })).toBeVisible();
}

for (const { from, name, title, held } of [
  { from: 'WordPress', name: 'wordpress.xml', title: 'Classic', held: 'With password' },
  { from: 'Ghost', name: 'ghost.json', title: 'Old editor', held: 'For members' },
] as const) {
  test(`what ${from} gave away is brought in, and only what anybody could read is put out`, async ({ house, owner }) => {
    // Files left at a site without https are not loaded from there.
    house.excuse(/(?:img|media)-src 'self' https:/u);
    await bring(owner, from, file(name));
    await owner.goto('/published');
    const post = owner.getByRole('main').getByRole('link', { name: title }).first();
    await expect(post).toBeVisible();
    await post.click();
    await expect(textOf(owner)).not.toBeEmpty();
    const reader = await house.visitor();
    await reader.goto('/read');
    await expect(reader.getByRole('link', { name: title }).first()).toBeVisible();
    // A draft there, and what was behind a lock, are for the owner alone here.
    await expect(reader.getByRole('link', { name: 'A draft' })).toHaveCount(0);
    await expect(reader.getByRole('link', { name: held })).toHaveCount(0);
    await owner.goto('/drafts');
    for (const kept of ['A draft', held]) await expect(owner.getByRole('main').getByRole('link', { name: kept }).first()).toBeVisible();
  });
}

test('a file that holds no posts is said to hold none', async ({ owner }) => {
  await owner.goto('/settings/data');
  const chooser = owner.waitForEvent('filechooser');
  await owner.getByRole('group', { name: 'Import from' }).getByRole('button', { name: 'Ghost' }).click();
  await (await chooser).setFiles({ name: 'ghost.json', mimeType: 'application/json', buffer: Buffer.from('{ "not": "an export" }') });
  await expect(owner.getByText('No posts found')).toBeVisible();
  await expect(owner.getByRole('group', { name: 'Import from' })).toBeVisible();
});
