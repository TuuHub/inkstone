// What was once looked for by eye, on every screen there is: in each language, as wide as a
// computer and as narrow as a phone. A new page goes into SCREENS and is held to all of it.

import type { Page } from '@playwright/test';

import { SECTIONS } from '../../src/client/route.ts';
import { expect, quiet, test } from './page.ts';

const SCREENS = ['/', '/waiting', '/drafts', '/deferred', '/published', '/pages', '/archived', '/s/demo-notes', '/spaces', '/tags', '/templates', '/trash', '/p/demo-start', '/p/demo-case', '/p/demo-build', '/p/demo-letter', '/docs/start', '/docs/write', '/settings', ...SECTIONS.map((section) => `/settings/${section}`)];

/** From the first picture on: how far things were pushed about, and what said there was nothing. */
function watch(): void {
  const seen = { moved: [] as string[], blank: [] as string[] };
  Object.assign(window, { seen });
  const nameOf = (node: Node | null) => (node instanceof Element ? `${node.tagName.toLowerCase()}.${String(node.getAttribute('class') ?? '').split(' ').join('.')}` : String(node?.parentElement?.getAttribute('class')));
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { value: number; sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[] })[]) if (entry.value > 0.0005) seen.moved.push(`${entry.value.toFixed(4)} at ${Math.round(entry.startTime)}: ${entry.sources.map(({ node, previousRect: a, currentRect: b }) => `${nameOf(node)} ${[a.x, a.y, a.width, a.height].map(Math.round).join(',')} > ${[b.x, b.y, b.width, b.height].map(Math.round).join(',')}`).join(' | ')}`);
  }).observe({ type: 'layout-shift', buffered: true });
  const look = () => {
    for (const one of document.querySelectorAll('.blank')) if (one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && Number(getComputedStyle(one).opacity) > 0) { const said = (one as HTMLElement).innerText.trim(); if (said && !seen.blank.includes(said)) seen.blank.push(said); }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** What is wrong with a screen that has come to rest. */
function wrongOn(): string[] {
  const wrong: string[] = [];
  const shown = (one: Element) => { const box = one.getBoundingClientRect(); return box.width > 0 && box.height > 0 && box.bottom > 0 && box.right > 0 && box.left < innerWidth && one.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const nameOf = (one: Element) => `${one.tagName.toLowerCase()}.${String(one.getAttribute('class') ?? '').split(' ').join('.')} “${(one as HTMLElement).innerText?.trim().slice(0, 30).replaceAll('\n', ' ') || one.getAttribute('aria-label') || ''}”`;
  if (document.documentElement.scrollWidth > innerWidth) wrong.push(`wide: ${document.documentElement.scrollWidth} of ${innerWidth}`);
  const main = [...document.querySelectorAll('.button-main, [data-kind="main"]')].filter((one) => shown(one) && !one.matches('.skip'));
  if (main.length > 1) wrong.push(`main: ${main.map(nameOf).join(', ')}`);
  // Of what can be done side by side one thing stands out and stands last, and no two look the same: whoever has to read them all has been told nothing.
  const RANKS = ['quiet', 'plain', 'main', 'danger'];
  const rankOf = (one: Element) => RANKS.findIndex((kind) => one.classList.contains(`button-${kind}`));
  for (const row of new Set([...document.querySelectorAll('.button')].map((one) => one.parentElement!))) {
    const worded = [...row.children].filter((one) => one.matches('.button:not(.button-icon)') && rankOf(one) >= 0 && shown(one) && /\p{L}/u.test((one as HTMLElement).innerText));
    const most = Math.max(...worded.map(rankOf));
    for (const [i, one] of worded.entries()) {
      const next = worded[i + 1];
      if (!next) continue;
      const a = one.getBoundingClientRect(), b = next.getBoundingClientRect();
      if (b.left < a.right - 1 || b.left - a.right > 24 || Math.abs(a.top + a.height / 2 - b.top - b.height / 2) > 4) continue;
      // Several ways to begin may stand back together, as long as what stands out is apart from them.
      const beside = worded.filter((other) => rankOf(other) === most).some((other) => { const box = other.getBoundingClientRect(); return box.left - b.right > 24 || a.left - box.right > 24; });
      if (rankOf(one) === rankOf(next) && !(rankOf(one) === 0 && most > 0 && beside)) wrong.push(`alike: ${nameOf(one)}, ${nameOf(next)}`);
      if (rankOf(one) >= 2 && rankOf(next) < rankOf(one)) wrong.push(`not last: ${nameOf(one)}, ${nameOf(next)}`);
    }
  }
  // A size says what is what: in a row nothing that is pressed has larger letters than what it is about, and what stands under a name has smaller ones.
  const ROW = 'li, .set-row, .agent-bar, .ed-broken, header';
  const sizeOf = (one: Element) => parseFloat(getComputedStyle(one).fontSize), weightOf = (one: Element) => Number(getComputedStyle(one).fontWeight);
  const said = new Map<Element, { one: Element; box: DOMRect; button: Element | null }[]>();
  const runs = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (runs.nextNode()) {
    const one = runs.currentNode.parentElement!, row = one.closest(ROW);
    if (!row || !/\p{L}/u.test((runs.currentNode as Text).data) || !shown(one) || one.closest('.unseen, .mark, .ProseMirror, .manual, .chip, .pill, .segments, kbd, textarea')) continue;
    const range = document.createRange();
    range.selectNodeContents(runs.currentNode);
    said.set(row, [...said.get(row) ?? [], { one, box: range.getBoundingClientRect(), button: one.closest('.button') }]);
  }
  for (const all of said.values()) {
    const words = all.filter(({ button }) => !button);
    for (const { one, box, button } of all) {
      if (button) {
        const near = words.filter((other) => other.box.top < box.bottom + 20 && other.box.bottom > box.top - 20).sort((a, b) => sizeOf(b.one) - sizeOf(a.one))[0];
        if (near && sizeOf(one) > sizeOf(near.one)) wrong.push(`larger than its row: ${nameOf(button)} ${sizeOf(one)} by ${nameOf(near.one)} ${sizeOf(near.one)}`);
      } else if (weightOf(one) >= 500) {
        const under = words.find((other) => Math.abs(other.box.left - box.left) < 4 && other.box.top >= box.bottom - 6 && other.box.top - box.bottom < 16 && weightOf(other.one) < weightOf(one));
        if (under && sizeOf(under.one) >= sizeOf(one)) wrong.push(`as large as the name: ${nameOf(under.one)} ${sizeOf(under.one)} under ${nameOf(one)} ${sizeOf(one)}`);
      }
    }
  }
  // Where the lines of each run of letters are.
  const lines = (one: Element) => { const range = document.createRange(); range.selectNodeContents(one); return [...new Set([...range.getClientRects()].filter(({ width }) => width > 1).map(({ top, height }) => Math.round((top + height / 2) / 6)))].sort((a, b) => a - b).filter((at, i, all) => !i || at - all[i - 1]! > 1); };
  for (const one of document.querySelectorAll('button, .button')) {
    if (!shown(one) || one.children.length > 2 || one.closest('.ProseMirror') || one.matches('.pic, .key-own')) continue;
    const said = (one as HTMLElement).innerText.trim();
    if (said && said.length < 24 && lines(one).length > 1) wrong.push(`broken button: ${nameOf(one)}`);
  }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode as Text, around = text.parentElement!;
    if (!shown(around) || around.closest('.ProseMirror, .manual, textarea')) continue;
    // A number and what it counts.
    for (const { index, 0: said } of text.data.matchAll(/\d[\d.,]*\s?(?:\p{Script=Han}{1,2}|[a-z]{1,8}|[KMG]?B)\b/gu)) {
      const range = document.createRange();
      range.setStart(text, index); range.setEnd(text, index + said.length);
      if (new Set([...range.getClientRects()].filter(({ width }) => width > 1).map(({ top }) => Math.round(top / 4))).size > 1) wrong.push(`broken number: “${said}” in ${nameOf(around)}`);
    }
    // Cut off without a sign of it.
    const { display, overflowX, textOverflow } = getComputedStyle(around);
    if (/hidden|clip/u.test(overflowX) && textOverflow !== 'ellipsis' && around.scrollWidth > around.clientWidth + 1 && around.clientWidth > 1) wrong.push(`cut off: ${nameOf(around)} ${around.scrollWidth} of ${around.clientWidth}`);
    // A name with so little room that nobody can tell which it is. What stands in a line has no width of its own, and is not cut.
    if (display !== 'inline' && textOverflow === 'ellipsis' && around.clientWidth < 72 && around.scrollWidth > around.clientWidth * 2 && text.data.trim().length > 5) wrong.push(`squeezed: ${nameOf(around)} ${around.scrollWidth} in ${around.clientWidth}`);
  }
  // Edges that all but meet: of whatever stands first in its row.
  const ends: { x: number; y: number; one: Element; now: () => number }[] = [];
  const known = new Set<Element>();
  const add = (measure: () => DOMRect | undefined, one: Element) => { const box = measure(); if (box?.height && box.top > 0 && box.top < innerHeight) ends.push({ x: box.left, y: box.top + box.height / 2, one, now: () => measure()?.left ?? 0 }); };
  const inks = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (inks.nextNode()) {
    const around = inks.currentNode.parentElement!, row = around.closest('button, a, li, p, h1, h2, h3, label') ?? around;
    if (!inks.currentNode.textContent!.trim() || known.has(row) || !shown(around) || getComputedStyle(row).textAlign === 'center') continue;
    known.add(row);
    const range = document.createRange();
    range.selectNodeContents(inks.currentNode);
    add(() => range.getClientRects()[0], row);
  }
  for (const one of document.querySelectorAll('.button, .set-box, .field, input, textarea, img')) if (shown(one)) add(() => one.getBoundingClientRect(), one);
  const starts = ends.filter(({ x, y, one }) => !one.closest('.skip, .pic, .key-own, .sites, .room-row') && !ends.some((other) => other.x < x - 4 && x - other.x < 400 && Math.abs(other.y - y) < 14 && !other.one.contains(one)));
  // What is held from the right or the middle starts wherever its letters let it, and that is another place with every font.
  const wider = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: '* { letter-spacing: 0.6px !important; transition: none !important }' }));
  const first = starts.filter(({ x, now }) => Math.abs(now() - x) < 0.1);
  wider.remove();
  for (const a of first) for (const b of first) if (a.y < b.y && b.y - a.y < 90 && Math.abs(a.x - b.x) >= 1.5 && Math.abs(a.x - b.x) <= 3.5 && !a.one.contains(b.one) && !b.one.contains(a.one)) wrong.push(`edges ${Math.abs(a.x - b.x).toFixed(1)} px apart: ${nameOf(a.one)} and ${nameOf(b.one)}`);
  // A sign and the letters beside it, and a sign by itself in its button.
  for (const icon of document.querySelectorAll('svg.icon, .icon')) {
    // The name of a shelf is so large that its sign goes by the small letters.
    if (!shown(icon) || icon.closest('.ProseMirror, .shelf')) continue;
    const box = icon.getBoundingClientRect(), middle = box.top + box.height / 2;
    const button = icon.closest('.button-icon');
    if (button && button.querySelectorAll('.icon').length === 1) { const around = button.getBoundingClientRect(); const dx = box.left + box.width / 2 - around.left - around.width / 2, dy = middle - around.top - around.height / 2; if (Math.abs(dx) > 0.75 || Math.abs(dy) > 0.75) wrong.push(`off middle: ${nameOf(button)} ${dx.toFixed(1)} ${dy.toFixed(1)}`); continue; }
    const next = [icon.nextSibling, icon.previousSibling].find((one) => one?.textContent?.trim());
    if (!next) continue;
    const range = document.createRange(); range.selectNodeContents(next);
    const line = range.getClientRects()[0];
    if (line && Math.abs(line.top + line.height / 2 - middle) > 1.25 && Math.abs(line.top + line.height / 2 - middle) < 6) wrong.push(`sign beside letters: ${nameOf(icon.parentElement!)} ${(middle - line.top - line.height / 2).toFixed(1)}`);
  }
  // On a desk at rest, fold arrows in the sidebar and signs in the properties panel wait for the pointer or the keys,
  // and each screen keeps to at most 6 distinct UI text styles (size / line-height / weight).
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    for (const one of document.querySelectorAll('.side-fold')) if (shown(one)) wrong.push(`resting arrow: ${nameOf(one)}`);
    for (const one of document.querySelectorAll('.trait-is[aria-haspopup], .trait-is:has(> .line), .prop-tall > .prop-name')) {
      if (shown(one) && Number(getComputedStyle(one, '::after').opacity) > 0) wrong.push(`resting hint: ${nameOf(one)}`);
    }
    if (matchMedia('(min-width: 861px)').matches) {
      const styles = new Set<string>();
      const letters = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (letters.nextNode()) {
        const text = letters.currentNode as Text, around = text.parentElement!;
        if (!text.data.trim() || !shown(around) || around.closest('.ProseMirror, .prose, .title, .door, .mark, .mark-letter, .face, .emoji, .pic-face, .site-letter, .site-emoji, .unseen, .skip')) continue;
        const { fontSize, lineHeight, fontWeight } = getComputedStyle(around);
        styles.add(`${Math.round(parseFloat(fontSize))}/${Math.round(parseFloat(lineHeight) || 0)}/${fontWeight}`);
      }
      if (styles.size > 6) wrong.push(`too many text styles: ${styles.size} (${[...styles].sort().join(', ')})`);
    }
  }
  return [...new Set(wrong)];
}

test('what is wrong with a screen is found', async ({ page }) => {
  await page.setContent(`<style>body { margin: 0; font: 14px/20px sans-serif } button { display: block; margin: 0 0 40px 20px; padding: 0; border: 0 } .icon { display: inline-block; width: 16px; height: 16px } .trait-is::after { content: ''; display: inline-block; width: 12px; height: 12px; opacity: 0.55 }</style>
    <button class="button button-main">One</button><button class="button button-main" style="margin-left: 22px">Two</button>
    <button class="button" style="width: 40px">Accept all</button>
    <p style="width: 30px; margin: 0">1,492 words</p>
    <p style="width: 60px; height: 20px; overflow: hidden; white-space: nowrap; margin-left: 200px">What is cut off here</p>
    <p style="width: 40px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin-left: 200px">The name of a long post</p>
    <button class="button button-icon" aria-label="Off" style="position: absolute; left: 400px; top: 0; width: 28px; height: 28px; line-height: 0; text-align: left"><i class="icon"></i></button>
    <span style="position: absolute; left: 400px; top: 60px"><i class="icon" style="position: relative; top: 5px"></i>Sign</span>
    <div style="position: absolute; left: 500px; top: 0; width: 200px; text-align: right"><a>Held from</a><br><a>the right</a></div>
    <div style="position: absolute; left: 800px; top: 0; display: flex; gap: 8px">${['View quiet', 'Revert quiet', 'Keep plain'].map((said) => `<button class="button button-${said.split(' ')[1]}" style="margin: 0">${said.split(' ')[0]}</button>`).join('')}</div>
    <div style="position: absolute; left: 800px; top: 60px; display: flex; gap: 8px"><button class="button button-danger" style="margin: 0">Delete</button><button class="button button-quiet" style="margin: 0">Cancel</button></div>
    <div style="position: absolute; left: 800px; top: 120px; display: flex; gap: 8px"><button class="button button-quiet" style="margin: 0">Blank</button><button class="button button-quiet" style="margin: 0 90px 0 0">Import</button><button class="button button-plain" style="margin: 0">Make</button></div>
    <ul style="position: absolute; left: 800px; top: 180px; list-style: none"><li style="font-size: 13px"><b>Rename the site</b><br><small style="font-size: 13px">Drizzle, just now</small> <button class="button button-plain" style="display: inline; margin: 0">Allow</button></li></ul>
    <button class="side-fold" aria-label="Expand" style="position: absolute; left: 800px; top: 240px; width: 24px; height: 24px; margin: 0"></button>
    <button class="trait-is" aria-haspopup="dialog" style="position: absolute; left: 840px; top: 240px; margin: 0">Status</button>
    <div style="position: absolute; left: 800px; top: 300px">${[11, 12, 15, 16, 18, 20, 24].map((size) => `<span style="font: 450 ${size}px/${size + 6}px sans-serif">A</span>`).join('')}</div>
    <div style="width: 2000px; height: 1px"></div>`);
  expect((await page.evaluate(wrongOn)).map((said) => said.replace(/[:\d].*$/u, '').trim())).toEqual(['wide', 'main', 'alike', 'not last', 'as large as the name', 'larger than its row', 'broken button', 'broken number', 'cut off', 'squeezed', 'edges', 'off middle', 'sign beside letters', 'resting arrow', 'resting hint', 'too many text styles']);
});

const settled = async (page: Page) => { await quiet(page).catch(() => undefined); await page.waitForTimeout(500); };

for (const [lang, locale] of [['en', 'en-US'], ['zh', 'zh-CN'], ['ja', 'ja-JP']] as const) for (const [on, width, height] of [['a computer', 1280, 800], ['a phone', 375, 700]] as const) {
  test.describe(`${lang}, on ${on}`, () => {
    test.use({ locale, viewport: { width, height } });
    test('every screen is whole', async ({ page, baseURL }) => {
      test.setTimeout(240_000);
      const made = await page.request.post('/api/demo', { headers: { origin: new URL(baseURL!).origin, 'x-test-from': `test-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang } });
      expect(made.status()).toBe(200);
      await page.addInitScript(watch);
      // Otherwise the others in the demo start writing and a new line counts as a jump.
      await page.routeWebSocket('**/sync', (line) => {
        const server = line.connectToServer();
        line.onMessage((said) => { if (typeof said !== 'string' || !said.startsWith('{"type":"here"')) server.send(said); });
      });
      // As from far away: what comes late is seen to come.
      await page.route(/\/api\/|\?room$|\/temml/u, async (route) => { await new Promise((done) => { setTimeout(done, 400); }); await route.continue().catch(() => undefined); });
      const wrong: string[] = [];
      for (const at of SCREENS) {
        await page.goto(at);
        await settled(page);
        const { moved, blank } = await page.evaluate(() => (window as unknown as { seen: { moved: string[]; blank: string[] } }).seen);
        const now = await page.locator('.blank').allInnerTexts();
        for (const said of blank) if (!now.some((text) => text.trim() === said)) wrong.push(`${at}: said “${said}” too early`);
        // Keep the room for what comes late, or wait with what is under it.
        for (const said of moved) wrong.push(`${at}: moved ${said}`);
        for (const said of await page.evaluate(wrongOn)) wrong.push(`${at}: ${said}`);
      }
      expect(wrong).toEqual([]);
    });
  });
}

test('fold arrows and panel hints wait for the pointer or keys on a desk, and stay by finger', async ({ browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const desk = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await desk.newPage();
  expect((await page.request.post('/api/demo', { headers: { origin, 'x-test-from': `arrows-desk-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } })).status()).toBe(200);
  await page.goto('/p/demo-start');
  await settled(page);
  await page.getByRole('button', { name: 'Show side panel' }).click();
  await page.locator('.panel .trait-is').first().waitFor({ state: 'visible' });
  await page.mouse.move(640, 400);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(() => page.evaluate(wrongOn)).toEqual([]);
  const visibleArrows = await page.evaluate(() => {
    const folds = [...document.querySelectorAll('.side-fold')].filter((one) => Number(getComputedStyle(one).opacity) > 0).length;
    const hints = [...document.querySelectorAll('.trait-is[aria-haspopup], .trait-is:has(> .line), .prop-tall > .prop-name')].filter((one) => Number(getComputedStyle(one, '::after').opacity) > 0).length;
    const sections = [...document.querySelectorAll('.panel .prop-section h2 .icon')].filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length;
    return { folds, hints, sections };
  });
  expect(visibleArrows).toEqual({ folds: 0, hints: 0, sections: 2 });
  // Keyboard focus brings out the sidebar fold arrow and the panel menu sign.
  await page.locator('.side-list .side-row').first().focus();
  await page.keyboard.press('Tab');
  await expect.poll(() => page.locator('.side-list .side-fold').first().evaluate((one) => Number(getComputedStyle(one).opacity))).toBe(1);
  await page.locator('.panel button.trait-is[aria-haspopup]').first().focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => page.locator('.panel button.trait-is[aria-haspopup]').first().evaluate((one) => Number(getComputedStyle(one, '::after').opacity))).toBe(1);

  // Share popover: input field, fixed role labels, and trailing selector chevron line up on the right edge.
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Share' }).click();
  await page.locator('.lend').waitFor({ state: 'visible' });
  const shareRight = await page.evaluate(() => {
    const askRight = document.querySelector('.lend-ask')!.getBoundingClientRect().right;
    const fixedRight = document.querySelector('.lend-fixed')!.getBoundingClientRect().right;
    const chevron = document.querySelector('.lend-link .lend-may svg')!.getBoundingClientRect();
    // Drawn stroke of the down chevron reaches 12.3 / 16 of its viewBox width.
    const chevronStrokeRight = chevron.left + chevron.width * (12.3 / 16);
    return { fixedDelta: Math.abs(fixedRight - askRight), chevronDelta: Math.abs(chevronStrokeRight - askRight) };
  });
  expect(shareRight.fixedDelta).toBeLessThanOrEqual(1);
  expect(shareRight.chevronDelta).toBeLessThanOrEqual(1.5);
  await page.keyboard.press('Escape');

  // Settings -> Data: Add bucket is inside the Store files in selector menu, and the selector is quiet with 4px gap.
  await page.goto('/settings/data');
  await settled(page);
  const store = page.locator('[data-name="Store files in"] button').first();
  await expect(store).toHaveClass(/button-quiet/u);
  await expect(store).toHaveCSS('gap', '4px');
  await store.click();
  await page.getByRole('menuitem', { name: 'Add bucket' }).click();
  await expect(page.getByRole('textbox', { name: 'Endpoint' })).toBeVisible();
  await desk.close();

  // By finger: sidebar data-always arrows and panel hints stay visible.
  const phone = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const touch = await phone.newPage();
  expect((await touch.request.post('/api/demo', { headers: { origin, 'x-test-from': `arrows-touch-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } })).status()).toBe(200);
  await touch.goto('/drafts');
  await settled(touch);
  await touch.getByRole('button', { name: 'Open sidebar' }).tap();
  await expect.poll(() => touch.locator('.side-fold[data-always]').first().evaluate((one) => Number(getComputedStyle(one).opacity))).toBe(1);
  await touch.goto('/p/demo-start');
  await settled(touch);
  await touch.getByRole('button', { name: 'More' }).tap();
  const propItem = touch.getByRole('menuitem', { name: 'Properties' });
  await expect(propItem).toBeVisible();
  await touch.locator('.hang').evaluate(async (of) => { await Promise.all(of.getAnimations().map(({ finished }) => finished)); });
  await propItem.tap();
  await touch.locator('.trait-is[aria-haspopup]').first().waitFor({ state: 'visible' });
  await expect.poll(() => touch.locator('.trait-is[aria-haspopup]').first().evaluate((one) => Number(getComputedStyle(one, '::after').opacity))).toBeGreaterThan(0);
  await phone.close();
});

test('word count takes its own panel footer row, active traits stay ink, byline is quiet, and group tail aligns with its card', async ({ browser, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const desk = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await desk.newPage();
  expect((await page.request.post('/api/demo', { headers: { origin, 'x-test-from': `pr2-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } })).status()).toBe(200);
  await page.goto('/p/demo-start');
  await settled(page);

  // Author and status buttons under the title have no border or white fill at rest, and gain hover fill.
  const metaButtons = page.locator('.meta > button');
  expect(await metaButtons.count()).toBe(2);
  const metaRest = await metaButtons.evaluateAll((list) => list.map((one) => ({ bg: getComputedStyle(one).backgroundColor, shadow: getComputedStyle(one).boxShadow })));
  for (const one of metaRest) expect(one).toEqual({ bg: 'rgba(0, 0, 0, 0)', shadow: 'none' });
  await metaButtons.first().hover();
  await expect.poll(() => metaButtons.first().evaluate((one) => getComputedStyle(one).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await page.mouse.move(640, 400);

  // Open Properties panel: word count sits in its own footer row below .panel-in, never covering prose or scrolled SEO controls.
  await page.getByRole('button', { name: 'Show side panel' }).click();
  await page.locator('.panel .trait-is').first().waitFor({ state: 'visible' });
  await page.locator('.panel').getByRole('button', { name: 'Search and sharing' }).click();
  await page.locator('.panel-in').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const layout = await page.evaluate(() => {
    const length = document.querySelector('.panel > .length')!.getBoundingClientRect();
    const panelIn = document.querySelector('.panel-in')!.getBoundingClientRect();
    const prose = document.querySelector('.prose')!.getBoundingClientRect();
    return { lengthLeft: length.left, lengthTop: length.top, panelInBottom: panelIn.bottom, proseRight: prose.right };
  });
  expect(layout.lengthLeft).toBeGreaterThanOrEqual(layout.proseRight);
  expect(layout.lengthTop).toBeGreaterThanOrEqual(layout.panelInBottom - 1);

  // Switch to Speech tab: word count stays visible in its own footer row below .speech-foot, never hidden or overlapping.
  await page.locator('.strip').getByRole('button', { name: 'Speech' }).click();
  await page.locator('.speech').waitFor({ state: 'visible' });
  const speechLayout = await page.evaluate(() => {
    const length = document.querySelector('.panel > .length')!;
    const speech = document.querySelector('.speech')!.getBoundingClientRect();
    const box = length.getBoundingClientRect();
    return { opacity: Number(getComputedStyle(length).opacity), height: box.height, top: box.top, speechBottom: speech.bottom };
  });
  expect(speechLayout.opacity).toBe(1);
  expect(speechLayout.height).toBeGreaterThan(0);
  expect(speechLayout.top).toBeGreaterThanOrEqual(speechLayout.speechBottom - 1);
  await page.locator('.strip').getByRole('button', { name: 'Properties' }).click();
  await page.locator('.panel .trait-is').first().waitFor({ state: 'visible' });

  // Active settings in the panel ("Who can read", "Language") are present and use full ink (no data-blank), while unset "Add tag" stays blank.
  const visibility = page.locator('.panel [data-field="visibility"] .trait-is');
  const langTrait = page.locator('.panel [data-field="lang"] .trait-is');
  const status = page.locator('.panel [data-field="status"] .trait-is');
  const addTag = page.locator('.panel [data-field="tags"] .trait-is[data-blank]');
  await expect(visibility).toHaveCount(1);
  await expect(langTrait).toHaveCount(1);
  await expect(addTag).toHaveCount(1);
  await expect(visibility).not.toHaveAttribute('data-blank', '');
  await expect(langTrait).not.toHaveAttribute('data-blank', '');
  const [visColor, langColor, statusColor, blankColor] = await Promise.all([
    visibility.evaluate((one) => getComputedStyle(one).color),
    langTrait.evaluate((one) => getComputedStyle(one).color),
    status.evaluate((one) => getComputedStyle(one).color),
    addTag.evaluate((one) => getComputedStyle(one).color),
  ]);
  expect(visColor).toBe(statusColor);
  expect(langColor).toBe(statusColor);
  expect(blankColor).not.toBe(statusColor);

  // "+ Invite" in Settings -> Members aligns its text right edge with the card's right edge.
  await page.goto('/settings/team');
  await settled(page);
  const inviteAlign = await page.evaluate(() => {
    const group = document.querySelector('[data-name="Members"]');
    const button = group?.querySelector('.set-over .button');
    const card = group?.querySelector('.set-box');
    if (!button || !card) return null;
    const range = document.createRange();
    const text = [...button.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    if (!text) return null;
    range.selectNodeContents(text);
    return Math.abs(range.getBoundingClientRect().right - card.getBoundingClientRect().right);
  });
  expect(inviteAlign).not.toBeNull();
  expect(inviteAlign!).toBeLessThanOrEqual(1.5);
  await expect(page.locator('[data-name="Members"] .set-over .button')).toHaveCSS('font-size', '14px');

  // Share and Publish popovers share 16px padding, and Publish language toggle rows are 36px.
  await page.goto('/p/demo-start');
  await settled(page);
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Share' }).click();
  await expect(page.locator('.lend')).toHaveCSS('padding', '16px');
  await page.keyboard.press('Escape');
  await page.locator('.head .publish-button').click();
  await expect(page.locator('.publish')).toHaveCSS('padding', '16px');
  const langRow = page.locator('.publish-langs > .set-row').first();
  await expect(langRow).toBeVisible();
  await expect(langRow).toHaveCSS('min-height', '36px');

  // List dates sit at 16px/24px/450 on the same baseline as the 16px post titles.
  await page.goto('/published');
  await settled(page);
  const dateDay = page.locator('.entry-date b').first();
  await expect(dateDay).toHaveCSS('font-size', '16px');
  await expect(dateDay).toHaveCSS('line-height', '24px');
  await expect(dateDay).toHaveCSS('font-weight', '450');
  await desk.close();
});
