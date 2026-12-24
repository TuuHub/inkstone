import { expect, test } from './page.ts';

// How a fan is pressed is tested with @bunizao/blocks, which it comes from.
// Here: that a face picked from it is worn, and that the last on it takes a picture.
test('a face from the fan is worn, and a picture of one\'s own can be sent from it', async ({ inside: page }) => {
  // Asked for at the start: the browser takes a moment to hand choosers over, and a key is faster than that.
  const picture = page.waitForEvent('filechooser');
  await page.goto('/settings/account');
  const own = page.getByRole('button', { name: 'Choose a face' });
  const fan = page.getByRole('group', { name: 'Choose a face' });
  await own.click();
  await expect(fan.getByRole('button')).toHaveCount(7);
  await fan.getByRole('button', { name: 'More faces' }).click();
  await expect(fan.locator('.is-dealing')).toHaveCount(0);
  const face = fan.getByRole('button', { name: 'Face 3' });
  const drawn = await face.innerHTML();
  await face.click();
  await expect(fan).toHaveCount(0);
  await expect.poll(() => own.locator('.face').innerHTML()).toBe(drawn);
  await expect(own).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(fan.getByRole('button', { name: 'Face 1' })).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await (await picture).setFiles('public/icon-180.png');
  // It is sent. A demo takes no files, and says so.
  await expect(page.getByText('A demo takes no files')).toBeVisible();
});
