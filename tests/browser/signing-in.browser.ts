// The door of an Inkstone that somebody installed: making an account, and coming back.

import type { Page } from '@playwright/test';

import { expect, PASSWORD, test } from './house.ts';

/** A phone or a laptop that keeps passkeys, and says yes. */
async function authenticator(page: Page): Promise<{ keys: () => Promise<number> }> {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return { keys: async () => (await session.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length };
}

async function signOut(page: Page) {
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Rain Check' })).toBeVisible();
}

test('somebody makes an account with a passkey, and comes back with nothing else', async ({ house }) => {
  const page = await house.visitor();
  const device = await authenticator(page);
  await page.goto(house.link);
  await page.getByLabel('Site name').fill('Rain Check');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Your name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Add a passkey' }).click();
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.locator('.door')).toHaveCount(0);
  expect(await device.keys()).toBe(1);

  await signOut(page);
  // No password was ever chosen, so none is asked for.
  await expect(page.getByLabel('Password')).toHaveCount(0);
  expect((await house.ask(page, 'GET', 'people')).status).toBe(401);
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(page.locator('.door')).toHaveCount(0);
  expect((await house.ask(page, 'GET', 'people')).status).toBe(200);
});

test('a wrong password is said at its field, and the right one then lets in', async ({ house }) => {
  const page = await house.visitor({ viewport: { width: 393, height: 760 }, isMobile: true, hasTouch: true });
  await house.settle(page);
  await signOut(page);
  await page.getByLabel('Email').fill('ada@example.com');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('not the right one');
  await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await expect(password).toBeFocused();
  // What was typed is still there to be put right.
  await expect(page.getByLabel('Email')).toHaveValue('ada@example.com');
  await expect(password).toHaveValue('not the right one');
  expect((await house.ask(page, 'GET', 'people')).status).toBe(401);

  await password.fill(PASSWORD);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
  await expect(page.locator('.door')).toHaveCount(0);
});
