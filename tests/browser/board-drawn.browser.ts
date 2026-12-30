// What a reader is given of a board: what another browser drew of it, and not
// what it takes to draw one.

import { PARTS } from '../../packages/board/src/board.ts';
import { expect, test, type Page } from './page.ts';

const PICTURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Words for every kind that has more to say than its name. */
const WORDS: Record<string, string> = {
  card: 'Publish\nBefore Friday, with *all* of the pictures', list: 'To do\n[x] Write it\n[ ] Ask somebody\nplain', table: 'Name | Since\nInk | 2019\n纸 | 2024', class: 'Post\ntitle: string\n---\npublish()',
  code: 'ts\nconst a = "<b>"; // why', formula: '\\frac{a}{b} + \\sqrt{x}', quote: 'It rains\n— Somebody', callout: 'Careful\nIt is hot', image: PICTURE, qr: 'https://example.com', person: 'Ada\nWrites',
  chart: 'bar: Rain\nMay: 12\nJune: 30\nJuly: 21', progress: 'Done\n60%', stat: '328\nthis month', steps: 'One\nTwo\nThree', timeline: '2019: Began\n2024: Went on', kanban: 'To do\nCall them\n发布', quadrant: 'Now\nLater\nHand on\nDrop',
  segments: 'Day\nWeek\nMonth', switch: '[x] On', text: '一段中文，和 English 在一起。', note: 'Remember\n\nthis',
};
const kinds = PARTS.filter((kind) => kind !== 'path');
const EVERY = {
  board: 1,
  items: [
    ...kinds.map((kind, at) => ({ id: kind, kind, x: (at % 5) * 340, y: Math.floor(at / 5) * 280, ...(kind === 'frame' || kind === 'image' ? { w: 240, h: 160 } : {}), text: WORDS[kind] ?? kind, ...(at % 3 ? {} : { tone: 'blue' }) })),
    { id: 'path', kind: 'path', x: 1700, y: 0, w: 120, h: 80, d: 'M0 80L60 0L120 80Z', text: '' },
    { id: 'line', kind: 'line', from: 'box', to: 'heading', text: 'goes <there>' },
    { id: 'runs', kind: 'html', x: 1700, y: 280, w: 240, h: 120, text: 'A counter', code: '<button onclick="this.textContent=Number(this.textContent)+1">1</button>' },
  ],
};

/** Makes one, lets a browser that is in the app draw it, and says where its page is. */
async function drawn(page: Page, board: object): Promise<string> {
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify(board), title: 'Drawn' } });
  expect(made.status(), await made.text()).toBe(201);
  const address = ((await made.json()) as { src: string }).src.replace('/media/', '/widget/');
  // An agent's board waits like this one until somebody comes by.
  await page.reload();
  await expect.poll(async () => ((await (await page.request.get(`${address}?room`)).json()) as { sizes: number[] | null }).sizes, { timeout: 20_000 }).not.toBeNull();
  return address;
}
const shows = async (page: Page, address: string) => {
  await page.goto('about:blank');
  // Its page tells whoever holds it when it can be seen. By itself it tells itself.
  await page.goto(address);
  await expect(page.locator('.inkboard .x6-graph-svg-viewport')).toHaveAttribute('transform', /matrix/u);
  await page.evaluate(async () => { await document.fonts.ready; });
};

test('every kind of thing looks to a reader as it did where it was drawn, in either light', async ({ inside: page }) => {
  const address = await drawn(page, EVERY);
  await page.setViewportSize({ width: 1400, height: 1200 });
  for (const theme of ['light', 'dark']) {
    await shows(page, `${address}#theme=${theme}`);
    const given = await page.screenshot({ fullPage: true });
    // This one has nothing in it to draw by.
    expect(await page.evaluate(() => '__board' in window)).toBe(false);
    expect(await page.locator('.inkboard [data-cell-id]').count()).toBe(EVERY.items.length);
    await shows(page, `${address}?whole#theme=${theme}`);
    expect(await page.evaluate(() => '__board' in window)).toBe(true);
    const made = await page.screenshot({ fullPage: true });
    await test.info().attach(`${theme}-given`, { body: given, contentType: 'image/png' });
    await test.info().attach(`${theme}-made`, { body: made, contentType: 'image/png' });
    expect(given.equals(made), theme).toBe(true);
  }
});

test('a reader is sent nothing that draws, can bring it nearer and use what runs on it', async ({ inside }) => {
  const address = await drawn(inside, EVERY);
  // The demo is another one for everybody, so it is the same person in a page of its own.
  const page = await inside.context().newPage();
  const scripts: number[] = [];
  page.on('response', async (response) => { if (/\.js$/u.test(new URL(response.url()).pathname)) scripts.push((await response.body()).length); });
  await shows(page, `${address}#large`);
  await expect.poll(() => scripts.length).toBe(1);
  // What draws a board is 2.7 MB. This is mostly the letters and the styles.
  expect(scripts[0]).toBeLessThan(250_000);

  const card = page.locator('[data-cell-id=card]').first();
  const wide = async () => (await card.boundingBox())!.width;
  const was = await wide();
  await page.getByRole('button', { name: 'Larger' }).click();
  await expect.poll(wide).toBeGreaterThan(was);
  await page.getByRole('button', { name: 'Fit the window' }).click();
  await expect.poll(wide).toBe(was);

  const runs = page.frameLocator('iframe[title="A counter"]').getByRole('button');
  await runs.click();
  await expect(runs).toHaveText('2');
  await page.close();
});

test('a board that is held against how it was draws both, and says so in place of what was drawn', async ({ inside: page }) => {
  const board = (text: string) => ({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text }, { id: 'b', kind: 'card', x: 320, y: 0, text: 'Stays' }] });
  const address = await drawn(page, board('Write it'));
  const mine = (src: string) => page.evaluate((to) => { const own = document.createElement('iframe'); own.id = 'mine'; own.setAttribute('sandbox', 'allow-scripts'); own.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99'; own.src = to; document.body.append(own); }, src);
  await mine(address);
  const frame = page.frameLocator('#mine');
  await expect(frame.getByText('Write it')).toBeVisible();
  // As the page around does it (host.ts): once more whenever somebody is there.
  await page.evaluate((held) => {
    const own = document.querySelector<HTMLIFrameElement>('#mine')!;
    const say = () => own.contentWindow!.postMessage({ type: 'inkstone-widget', held }, '*');
    addEventListener('message', ({ source, data }: MessageEvent<{ is?: string }>) => { if (source === own.contentWindow && data.is === 'here') say(); if (source === own.contentWindow && data.is === 'whole') own.contentWindow!.location.replace(`${own.src}?whole`); });
    say();
  }, JSON.stringify(board('Draft it')));
  await expect(frame.locator('.ink-differs[data-change=changed][data-id=a]')).toBeVisible();
  await expect(frame.locator('.ink-words-was')).toContainText('Draft it');
});
