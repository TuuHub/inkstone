// The picture that goes along wherever the address of the first page is passed on: the
// headline, what it is, and the stone, large enough to be read when a chat shows it as small
// as a stamp. It is one for all languages: what stands under it is in that of whoever reads it.
//
//   bun demo/landing/card.ts
//
// writes card.jpg beside this. After changing the headline
// or the stone it is to be run again. CHROMIUM names a browser other than Playwright's own.

import { join } from 'node:path';

import { chromium } from '@playwright/test';

import { openFront } from './front.ts';
import { WORDS } from './words.ts';

/** What stands under the headline. */
const SAYS = 'An open-source writing workspace\nfor humans and AI';
const LOOK = `
  .top nav, .top-go, .ways, .paper, .desk, .say[data-act], .hill, .site, .last, .foot, .stone[data-stone='last'], h1::after, h1 .line::after { display: none !important; }
  .landing.landing { --left: 76px; --size: 107px; }
  .hello.hello { top: 0; bottom: 0; padding: 150px 0 0 var(--left); }
  .hello .line { transition: none !important; }
  h1 { max-width: none !important; }
  .top { margin: 56px 76px 0; }
  .brand { gap: 14px; font-size: 31px; }
  .brand svg { width: 38px; height: 38px; }
  .hello > p { position: absolute; left: var(--left); bottom: 62px; margin: 0; max-width: none; color: var(--ink); font: 400 31px/1.42 var(--large); white-space: pre-line; }
  .stone[data-stone='hello'] { left: 1012px; top: 630px; width: 1036px; }
`;

/** What stands on it, and whose it is, as a remark at the beginning, which every reader of pictures passes over: so a test can tell whether the headline is still the one of the page. */
function signed(picture: Buffer, says: string): Buffer {
  const remark = Buffer.from(`${says} © TuuHub`);
  const head = Buffer.from([0xFF, 0xFE, 0, 0]);
  head.writeUInt16BE(remark.length + 2, 2);
  return Buffer.concat([picture.subarray(0, 2), head, remark, picture.subarray(2)]);
}

const front = await openFront({ index: async () => '', file: async () => new Response('') });
const server = Bun.serve({ port: 0, fetch: async (request) => { const { pathname } = new URL(request.url); return pathname === '/' ? front.page('en', '') : front.file(pathname) ?? new Response(null, { status: 404 }); } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
/** So long the ink has been in the water, in seconds. */
const SPREADS = 6;
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: 'no-preference', colorScheme: 'light' });
await page.goto(server.url.href);
await page.addStyleTag({ content: LOOK });
await page.locator('.hello > p').evaluate((line, says) => { line.textContent = says; }, SAYS);
await page.evaluate(() => document.fonts.ready);
await page.locator('.stage[data-pours]').waitFor();
await page.waitForTimeout(SPREADS * 1000);
const made = signed(await page.screenshot({ type: 'jpeg', quality: 84 }), WORDS.en.title.join(' '));
await Bun.write(join(import.meta.dir, 'card.jpg'), made);
process.stdout.write(`${made.length} bytes\n`);
await browser.close();
await server.stop(true);
