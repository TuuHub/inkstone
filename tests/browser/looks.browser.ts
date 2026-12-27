// What was once looked for by eye, on every screen there is: in each language, as wide as a
// computer and as narrow as a phone. A new page goes into SCREENS and is held to all of it.

import type { Page } from '@playwright/test';

import { SECTIONS } from '../../src/client/route.ts';
import { expect, test } from './page.ts';

const SCREENS = ['/', '/waiting', '/drafts', '/deferred', '/published', '/pages', '/archived', '/s/demo-notes', '/spaces', '/tags', '/templates', '/trash', '/p/demo-start', '/p/demo-case', '/p/demo-build', '/p/demo-letter', '/docs/start', '/docs/write', '/settings', ...SECTIONS.map((section) => `/settings/${section}`)];

/** Most of it is waiting until a screen has come to rest, so a few at a time are looked at beside each other. Everybody comes in by the first. */
const [DOOR, ...BEHIND] = SCREENS;
const FEW = 6;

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
  return [...new Set(wrong)];
}

test('what is wrong with a screen is found', async ({ page }) => {
  await page.setContent(`<style>body { margin: 0; font: 14px/20px sans-serif } button { display: block; margin: 0 0 40px 20px; padding: 0; border: 0 } .icon { display: inline-block; width: 16px; height: 16px }</style>
    <button class="button button-main">One</button><button class="button button-main" style="margin-left: 22px">Two</button>
    <button class="button" style="width: 40px">Accept all</button>
    <p style="width: 30px; margin: 0">1,492 words</p>
    <p style="width: 60px; height: 20px; overflow: hidden; white-space: nowrap; margin-left: 200px">What is cut off here</p>
    <p style="width: 40px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; margin-left: 200px">The name of a long post</p>
    <button class="button button-icon" aria-label="Off" style="position: absolute; left: 400px; top: 0; width: 28px; height: 28px; line-height: 0; text-align: left"><i class="icon"></i></button>
    <span style="position: absolute; left: 400px; top: 60px"><i class="icon" style="position: relative; top: 5px"></i>Sign</span>
    <div style="position: absolute; left: 500px; top: 0; width: 200px; text-align: right"><a>Held from</a><br><a>the right</a></div>
    <div style="width: 2000px; height: 1px"></div>`);
  expect((await page.evaluate(wrongOn)).map((said) => said.replace(/[:\d].*$/u, '').trim())).toEqual(['wide', 'main', 'broken button', 'broken number', 'cut off', 'squeezed', 'edges', 'off middle', 'sign beside letters']);
});

const settled = async (page: Page) => { await page.waitForLoadState('networkidle').catch(() => undefined); await page.waitForTimeout(500); };

for (const [lang, locale] of [['en', 'en-US'], ['zh', 'zh-CN'], ['ja', 'ja-JP']] as const) for (const [on, width, height] of [['a computer', 1280, 800], ['a phone', 375, 700]] as const) {
  test.describe(`${lang}, on ${on}`, () => {
    test.use({ locale, viewport: { width, height } });
    for (let first = 0; first < BEHIND.length; first += FEW) test(`every screen is whole, from ${BEHIND[first]} on`, async ({ page, baseURL }) => {
      const made = await page.request.post('/api/demo', { headers: { origin: new URL(baseURL!).origin, 'x-test-from': `test-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang } });
      expect(made.status()).toBe(200);
      await page.addInitScript(watch);
      // As from far away: what comes late is seen to come.
      await page.route(/\/api\/|\?room$|\/temml/u, async (route) => { await new Promise((done) => { setTimeout(done, 400); }); await route.continue().catch(() => undefined); });
      const wrong: string[] = [];
      for (const at of [DOOR!, ...BEHIND.slice(first, first + FEW)]) {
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
