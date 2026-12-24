// An agent may write and may not publish: it asks, and the owner says.

import type { Page } from '@playwright/test';

import { expect, test, write, type House } from './house.ts';

/** Lets an agent in, and gives what it needs to ask with, over /v1. */
async function agent(house: House, owner: Page) {
  const { body } = await house.ask<{ key: string }>(owner, 'POST', 'agents', { name: 'Wren', may: 'write' });
  return async (operation: string, input: object) => {
    const answer = await fetch(`${house.origin}/v1/${operation}`, { method: 'POST', headers: { authorization: `Bearer ${body.key}`, 'content-type': 'application/json' }, body: JSON.stringify(input) });
    return { status: answer.status, body: await answer.json() as { answers?: unknown[] } };
  };
}

/** A post of the owner's that has its address, so that nothing but leave is wanting. */
async function ready(owner: Page) {
  const path = await write(owner, 'Ready to go', 'Written by Ada, to be sent by Wren.');
  await owner.getByRole('button', { name: 'Show side panel' }).click();
  await owner.getByRole('button', { name: 'Use this' }).click();
  await expect(owner.getByRole('textbox', { name: 'Address' })).toHaveValue('ready-to-go');
  await expect(owner.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  return path;
}

for (const yes of [true, false]) {
  test(`an agent asks to publish, and the owner says ${yes ? 'yes' : 'no'}`, async ({ house, owner }) => {
    const path = await ready(owner);
    const use = await agent(house, owner);
    const bar = owner.getByRole('region', { name: 'For you' });
    await expect(bar).toHaveCount(0);

    // 202: it is noted, and nothing is done.
    expect((await use('publish_post', { post: path.split('/').at(-1), note: 'Read it through' })).status).toBe(202);
    await expect(bar).toContainText('Wren asks to publish');
    await expect(bar).toContainText('Read it through');
    const reader = await house.visitor();
    expect((await reader.goto('/read/ready-to-go'))!.status()).toBe(404);

    if (yes) {
      await bar.getByRole('button', { name: 'View' }).click();
      await owner.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
    } else await bar.getByRole('button', { name: 'Dismiss' }).click();
    await expect(bar).toHaveCount(0);
    const answer = await use('wait_for_comments', { seconds: 30 });
    expect(answer.body.answers).toMatchObject([{ what: 'publish_post', done: yes }]);
    if (yes) await expect(owner.locator('.head').getByRole('button', { name: 'Live' })).toBeVisible();
    const read = await reader.goto('/read/ready-to-go');
    expect(read!.status()).toBe(yes ? 200 : 404);
    if (yes) await expect(reader.getByRole('main')).toContainText('to be sent by Wren');
  });
}
