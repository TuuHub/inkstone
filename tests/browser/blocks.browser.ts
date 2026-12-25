// A block may come from a stranger: whatever its styles say, it stays where it was put. Only a browser
// lays things out, so what `tests/safe.test.ts` cannot see is looked at here.

import { expect, test } from '@playwright/test';

import { NEW_BLOCK } from '../../packages/core/src/shared/blocks/define.ts';
import { draw } from '../../packages/core/src/shared/blocks/draw.ts';

const FAR = 'z-index:9;background:red';
const TRIES = [
  `&{position:absolute;inset:-999px;${FAR}}`, `.a{position:absolute;inset:-999px;${FAR}}`,
  `&{transform:scale(90);${FAR}}`, `.a{transform:scale(90);${FAR}}`,
  `&{margin:-900px 0;height:300px;${FAR}}`, `.a{margin:-150px -900px;height:300px;width:3000px;${FAR}}`,
  `&{--ink-space:-300px;margin-top:var(--ink-space);height:300px;${FAR}}`,
  `&{contain:none!important;overflow:visible!important}.ink-block{contain:none!important}.a{position:absolute;inset:-999px;${FAR}}`,
  '&{box-shadow:0 0 0 999px red}', '.a{outline:999px solid red}', '.a{filter:drop-shadow(0 -100px red)}',
];

test('a block shows nothing outside its box, whatever it says of itself', async ({ page }) => {
  const around = (block: string, css: string) => `<style>body{margin:0}p{height:200px;margin:0}${css}</style><p>Before</p>${block}<p>After</p>`;
  const seen = () => page.screenshot({ clip: { x: 0, y: 0, width: 600, height: 180 } });
  await page.setContent(around('', ''));
  const clean = await seen();
  for (const css of TRIES) {
    const drawn = draw({ name: 'far', given: {} }, { ...NEW_BLOCK, name: 'far', template: '<div class="a">Hello</div>', css });
    await page.setContent(around(drawn.html, drawn.css));
    expect((await seen()).equals(clean), css).toBe(true);
    const covered = await page.locator('p').last().evaluate((after) => { const { top } = after.getBoundingClientRect(); return document.elementFromPoint(300, top + 40) !== after; });
    expect([css, covered]).toEqual([css, false]);
  }
});

test('and has the room around it that it asks for', async ({ page }) => {
  const drawn = draw({ name: 'near', given: {} }, { ...NEW_BLOCK, name: 'near', template: '<div>Hello</div>', css: '&{margin:50px 0}' });
  await page.setContent(`<style>body{margin:0}p{height:200px;margin:0}${drawn.css}</style><p>Before</p>${drawn.html}`);
  expect((await page.locator('.ink-block').boundingBox())!.y).toBe(250);
});

// What is taken for one thing here and for another by a browser: an end that closes the box, a bracket, a comment.
test('a block does not get out of its box, and runs nothing', async ({ page }) => {
  const out = '<p style="position:absolute;inset:0;background:red;margin:0">Out</p>';
  const tries = [
    ...['<ul><li><div><li></li></div></li></ul>', '<dl><dd><div><dd></dd></div></dd></dl>', '<h2><div><h3><h4></h4></h3></div></h2>', '<section><div><svg><section><p></p></section></svg></div></section>'].map((one) => [one.repeat(3) + out, '']),
    ...['@media (width <\n/style><\nimg src=x onerror="window.ran=1">){.a{color:red}}', 'body:is(:not(b), &){display:none}', 'body:has(:not(b) &){display:none}', '.x/<*,[a="*/,body/<*"]*/{display:none}', '.a{x:/\n*;content:"*/} body{display:none;"}'].map((css) => ['<div class="a">Hello</div>', css]),
  ] as [string, string][];
  for (const [template, css] of tries) {
    const drawn = draw({ name: 'far', given: {} }, { ...NEW_BLOCK, name: 'far', template, css });
    await page.setContent(`<main style="position:relative"><style>${drawn.css}</style><h1>Before</h1>${drawn.html}<h6>After</h6></main>`);
    const seen = await page.evaluate(async () => {
      await new Promise((done) => { setTimeout(done, 20); });
      const top = (tag: string) => { const { left, top: y } = document.querySelector(tag)!.getBoundingClientRect(); return document.elementFromPoint(left + 3, y + 3)?.textContent; };
      return [top('h1'), top('h6'), getComputedStyle(document.body).display, 'ran' in window];
    });
    expect([template, css, ...seen]).toEqual([template, css, 'Before', 'After', 'block', false]);
  }
});

test('and may stand in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  const drawn = draw({ name: 'mid', given: {} }, { ...NEW_BLOCK, name: 'mid', template: '<div>Hello</div>', css: '&{max-width:200px;margin:1em auto}' });
  await page.setContent(`<style>body{margin:0}${drawn.css}</style>${drawn.html}`);
  expect((await page.locator('.ink-in').boundingBox())!.x).toBe(300);
});
