// What somebody runs into who does not see the page, or not well: axe looks at each as it stands.

import { AxeBuilder } from '@axe-core/playwright';

import { expect, test, type Page } from './page.ts';

const INSIDE = ['/', '/drafts', '/all', '/spaces', '/s/demo-notes', '/p/demo-build', '/p/demo-trip', '/p/demo-books', '/templates', '/settings/write', '/settings/look', '/settings/data', '/settings/keys', '/settings/account', '/docs/en/write'];

async function look(page: Page, place: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    // Before the page is there: colours take a moment to change.
    await page.emulateMedia({ colorScheme });
    await page.goto(place);
    await expect(page.locator('main, [role=main]').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      // Widgets let the colour of the page through, which axe takes for white.
      .setLegacyMode()
      .exclude('iframe')
      // A box to tick is as high as the line it stands in.
      .disableRules(['target-size',
        // What shows only a number or keys has a name that says what they are.
        'label-content-name-mismatch'])
      .analyze();
    expect(violations.flatMap(({ id, nodes }) => nodes.map(({ target, failureSummary }) => `${colorScheme} ${id}: ${target.join(' ')} ${failureSummary}`))).toEqual([]);
  }
}

for (const place of INSIDE) test(`anybody can use ${place}`, async ({ inside: page }) => look(page, place));
for (const place of ['/en', '/zh', '/docs/en/start']) test(`anybody can read ${place} from outside`, async ({ page }) => look(page, place));
