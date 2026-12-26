// Only for a look at the other browsers. It goes again.
import { expect, test, textOf } from './page.ts';

const KINDS = ['pointermove', 'pointerover', 'pointerdown', 'pointerup', 'pointercancel', 'scroll', 'dragstart', 'dragover', 'dragend', 'drop', 'focusin', 'focusout', 'selectionchange', 'click', 'keydown'];
const listen = (kinds: string[]) => {
  const seen: string[] = [];
  Object.assign(window, { seen });
  const t0 = performance.now();
  for (const kind of kinds) document.addEventListener(kind, (event) => {
    const e = event as PointerEvent;
    const at = e.target instanceof Element ? `${e.target.tagName}.${String(e.target.className).slice(0, 20)}` : 'doc';
    seen.push(`${Math.round(performance.now() - t0)} ${kind} ${at} ${e.pointerType ?? ''} c${e.clientX},${e.clientY} s${e.screenX},${e.screenY} b${e.buttons}`);
  }, true);
};
test('probe', async ({ inside: page, browserName }) => {
  test.skip(browserName === 'chromium', 'not needed');
  const tell = async (what: string) => console.log(`PROBE ${what}\n${(await page.evaluate(() => (window as unknown as { seen: string[] }).seen.splice(0))).slice(-40).join('\n')}`);
  await page.evaluate(listen, KINDS);
  await textOf(page).locator('a[href*="/p/demo-case"]').first().hover();
  await page.waitForTimeout(900);
  await tell(`lead ${await page.locator('.lead').count()}`);
  await page.goto('/all');
  await page.evaluate(listen, KINDS);
  await page.locator('.entry').nth(1).click({ button: 'right', position: { x: 300, y: 30 } });
  const row = page.getByRole('menuitem', { name: 'Status' });
  await row.hover();
  await page.waitForTimeout(600);
  await tell(`menu ${await row.getAttribute('aria-expanded')}`);
  await page.goto('/p/demo-start');
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).click();
  for (const line of ['One', 'Two', 'Three']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  await page.evaluate(listen, KINDS);
  const box = (await textOf(page).locator('p', { hasText: 'Three' }).boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  const grip = page.locator('.ed-grip');
  await page.waitForTimeout(400);
  await grip.hover();
  await page.mouse.down();
  await page.mouse.move(box.x + 60, box.y - 40, { steps: 8 });
  await page.waitForTimeout(500);
  await tell(`drag ${await page.locator('html').getAttribute('data-carried')}`);
  await page.mouse.up();
  await page.waitForTimeout(300);
  await tell('dropped');
  await page.goto('/en');
  await page.evaluate(listen, KINDS);
  await page.getByRole('heading', { level: 1 }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press('End');
  await page.waitForTimeout(500);
  await tell(`caret ${await page.evaluate(() => { const s = getSelection()!; const a = document.activeElement; return [a?.tagName, a?.getAttribute('contenteditable'), s.focusNode?.nodeName, s.focusOffset, s.isCollapsed, document.querySelector('.own-caret')?.outerHTML].join(' | '); })}`);
  // What was folded, and what goes to the server of it.
  page.on('request', (asked) => { if (asked.method() !== 'GET') console.log('PROBE sent', asked.method(), asked.url(), asked.postData()?.slice(0, 300)); });
  page.on('response', (got) => { if (/prefs|\/me/u.test(got.url())) void got.text().then((words) => console.log('PROBE got', got.status(), got.url(), words.slice(0, 900)), () => undefined); });
  await page.goto('/p/demo-build');
  await textOf(page).waitFor();
  const notes = page.locator('.side-group', { has: page.locator('a[href="/s/demo-notes"]') });
  await notes.locator('.side-space').hover();
  await notes.locator('.side-space [aria-expanded]').click();
  await page.waitForTimeout(900);
  console.log('PROBE kept', await page.evaluate(() => JSON.stringify({ ...localStorage }).slice(0, 900)));
  await page.evaluate(() => localStorage.clear());
  await page.goto('/p/demo-build');
  await textOf(page).waitFor();
  await page.waitForTimeout(900);
  console.log('PROBE folded', await notes.locator('.side-space [aria-expanded]').getAttribute('aria-expanded'));
  expect(1).toBe(1);
});
