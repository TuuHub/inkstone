// What people do most: write, find it again, put it out, look around.

import type { Locator, Page } from '@playwright/test';
import type { Editor, JSONContent } from '@tiptap/core';

import { CARD_THEMES } from '../../packages/core/src/shared/card.ts';
import { SECTIONS } from '../../src/client/route.ts';
import { copied, expect, FRONT, letCopy, quiet, test, textOf } from './page.ts';

test('a copy that is gone leads back to the first page', async ({ inside: page }) => {
  await page.context().clearCookies();
  await page.goto('/p/demo-start');
  await expect(page.getByRole('button', { name: 'Try it' }).first()).toBeVisible(FRONT);
});

test('a post is written, kept, put out and read', async ({ inside: page }) => {
  await page.goto('/');
  await page.getByRole('main').waitFor();
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('A quiet title');
  await textOf(page).click();
  await page.keyboard.type('Some words. ');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.type('quote');
  await page.keyboard.press('Enter');
  await page.keyboard.type('And a quotation.');
  await expect(textOf(page).locator('blockquote')).toContainText('And a quotation.');
  const saved = page.getByRole('button', { name: 'Saved' });
  await expect(saved).toBeVisible();
  // It stands in the line at the top, not over what is under it.
  expect((await saved.boundingBox())!.height).toBeLessThan(40);
  await page.reload();
  await expect(textOf(page)).toContainText('Some words.');

  await page.locator('.head').getByRole('button', { name: 'Publish', exact: true }).click();
  // In the panel: until its own button is ready the one above is the only one of that name, and closes it.
  await page.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('.head').getByRole('button', { name: 'Live' })).toBeVisible();
  await page.goto('/read');
  await page.getByRole('link', { name: 'A quiet title' }).first().click();
  await expect(page.locator('body')).toContainText('And a quotation.');
});

test('a new post goes out though the page has yet to hear from the server', async ({ inside: page }) => {
  await page.goto('/');
  await page.getByRole('main').waitFor();
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('An early one');
  await textOf(page).click();
  await page.keyboard.type('Some words.');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  let on = (): void => undefined;
  const pressed = new Promise<void>((resolve) => { on = resolve; });
  await page.routeWebSocket(/./u, async (line) => { await pressed; line.connectToServer(); });
  await page.reload();
  await page.locator('.head').getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForTimeout(500);
  on();
  await expect(page.locator('.head').getByRole('button', { name: 'Live' })).toBeVisible();
});

test('lines stand in the middle, and words are found and replaced', async ({ inside: page }) => {
  await page.goto('/drafts');
  await page.getByRole('main').waitFor();
  await page.keyboard.press('c');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Aligned');
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('The rain came. The rain went.');
  await page.keyboard.press('Shift+Home');
  await page.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitem', { name: 'Align' }).click();
  await page.getByRole('menuitemradio', { name: 'Align centre' }).click();
  await expect(text.locator('p').first()).toHaveCSS('text-align', 'center');
  // As a heading it stays there, and so does the line after it until Backspace.
  await page.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitemradio', { name: 'Heading 1' }).click();
  await expect(text.locator('h2')).toHaveCSS('text-align', 'center');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(text.locator('p').first()).toHaveCSS('text-align', 'center');
  await page.keyboard.press('Backspace');
  await expect(text.locator('p').first()).not.toHaveCSS('text-align', 'center');
  await page.keyboard.type('/right');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- ');
  await expect(text.locator('li p')).not.toHaveCSS('text-align', 'right');

  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('replace');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Find', exact: true })).toBeFocused();
  await page.keyboard.type('rain');
  await page.getByRole('textbox', { name: 'Replace with' }).fill('snow');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(text).toContainText('The snow came. The snow went.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text).toContainText('The rain came. The rain went.');
});

test('a post is found by what it says, and opens there', async ({ inside: page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.getByRole('combobox', { name: 'Search posts and actions' });
  // In another order than in the title.
  await search.fill('stew tomato');
  await expect(page.getByRole('option').first()).toContainText('Tomato Beef Stew');
  await search.fill('last twenty minutes');
  await page.getByRole('option', { name: /Tomato Beef Stew/u }).click();
  await expect(page.getByRole('search').getByRole('textbox').first()).toHaveValue('last twenty minutes');
  await expect(textOf(page).locator('.ed-find-now')).toHaveText('last twenty minutes');
  // Escape goes on writing there.
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('last twenty minutes');
  // Nothing is called that yet. With words chosen the keys would make a link.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ControlOrMeta+k');
  await search.fill('A walk in the fog');
  // What is found in the texts comes a moment later, above it.
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('option', { name: 'New post: A walk in the fog' }).click();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('A walk in the fog');
  await expect(textOf(page)).toBeFocused();
});

test('a dialog that closes gives back the caret, and what was chosen', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('We walked');
  for (const [keys, more] of [['ControlOrMeta+k', ' along'], ['ControlOrMeta+/', ' the river.']] as const) {
    await page.keyboard.press(keys);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(text).toBeFocused();
    await page.keyboard.type(more);
  }
  await expect(text).toHaveText('We walked along the river.');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+/');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => getSelection()?.toString())).toBe('We walked along the river.');
});

test('what is typed right after a dialog closes is all there, however busy the browser is', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('We walked');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog')).toBeVisible();
  // Keys come before what was put off, and here that takes its time.
  await page.evaluate(() => {
    const { setTimeout } = window;
    window.setTimeout = ((work: () => void, ms = 0) => setTimeout(work, ms + 1500)) as typeof window.setTimeout;
  });
  await page.keyboard.press('Escape');
  await expect(text).toBeFocused();
  await page.keyboard.type(' along the river.');
  await expect(text).toHaveText('We walked along the river.');
});

test('the same keys make a link of chosen words, and once more lead to everything else', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('We walked along the river.');
  await page.keyboard.press('Shift+Home');
  await expect(page.getByRole('toolbar')).toBeVisible();
  const chosen = () => page.evaluate(() => getSelection()?.toString());
  const address = page.getByRole('combobox', { name: 'Link address' });
  const search = page.getByRole('combobox', { name: 'Search posts and actions' });
  await page.keyboard.press('ControlOrMeta+k');
  await expect(address).toBeFocused();
  // The same keys once more lead on to everything else, and from there back to the words.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(search).toBeFocused();
  await expect(address).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+k');
  await expect(search).toHaveCount(0);
  await expect(text).toBeFocused();
  await expect.poll(chosen).toBe('We walked along the river.');
  // An address given there is for the words as well.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(address).toBeFocused();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(search).toBeFocused();
  await search.fill('https://example.com/river');
  await expect(page.getByRole('option')).toHaveText(['Insert link']);
  await page.keyboard.press('Enter');
  await expect(text.locator('a[href="https://example.com/river"]')).toHaveText('We walked along the river.');
  // With nothing chosen it goes where the caret is, and writing goes on after it.
  await expect(text).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('See ');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(search).toBeFocused();
  await search.fill('https://example.com/map');
  await page.keyboard.press('Enter');
  await expect(text).toBeFocused();
  await page.keyboard.type(' for the way.');
  await expect(text.locator('a[href="https://example.com/map"]')).toHaveText('https://example.com/map');
  await expect(text).toContainText('See https://example.com/map for the way.');
  // Away from a text an address is nothing to put anywhere.
  await page.getByRole('textbox', { name: 'Title', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+k');
  await search.fill('https://example.com/map');
  await expect(page.getByRole('option', { name: 'Insert link' })).toHaveCount(0);
});

test('texts still on their way are found as they come in', async ({ inside: page }) => {
  // A new device, whose texts are held up until somebody has asked for them.
  const held: (() => void)[] = [];
  let open = false;
  await page.routeWebSocket(/./u, (here) => {
    const server = here.connectToServer();
    server.onMessage((message) => {
      if (open || typeof message === 'string') here.send(message);
      else held.push(() => here.send(message));
    });
  });
  const app = page.url();
  await page.goto('/robots.txt');
  await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) await new Promise((done) => { indexedDB.deleteDatabase(name!).onsuccess = done; });
  });
  await page.goto(app);
  await expect(page.getByRole('button', { name: 'New post' }).first()).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Search posts and actions' }).fill('last twenty minutes');
  const found = page.getByRole('option', { name: /Tomato Beef Stew/u });
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await expect(found).toHaveCount(0);
  open = true;
  for (const send of held.splice(0)) send();
  await expect(found).toBeVisible();
});

test('hands that know Markdown get what they mean', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('```js let a');
  // Above code there is no line to click on.
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Open README.md, see https://example.com/a, and go on');
  await expect(text.locator('p').first()).toHaveText('Open README.md, see https://example.com/a, and go on');
  await expect(text.locator('a')).toHaveText(['https://example.com/a']);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- [ ] one');
  await expect(text.locator('pre')).toHaveText('let a');
  await expect(text.locator('ul[data-type="taskList"] li')).toHaveCount(1);
  // The other way round, and by one step at a time.
  // Where typing took longer than half a second, the words after it are a step of their own.
  await expect(async () => {
    await page.keyboard.press('ControlOrMeta+z');
    await expect(text.locator('ul[data-type="taskList"]')).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(text.locator('pre')).toHaveText('let a');
});

test('a quote or a bracket goes around what is chosen', async ({ inside: page, browserName }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('Read the rain');
  const line = text.locator('p').first();
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  // Longer than what is one step with the typing before it.
  await page.waitForTimeout(600);
  await page.keyboard.type('"');
  await expect(line).toHaveText('Read the “rain”');
  expect(await page.evaluate(() => String(getSelection()))).toBe('rain');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(line).toHaveText('Read the rain');
  // What a Chinese keyboard sends comes without a key.
  await page.keyboard.insertText('《');
  await expect(line).toHaveText('Read the 《rain》');
  await page.keyboard.insertText('》');
  await expect(line).toHaveText('Read the rain');
  await page.keyboard.type('_');
  await expect(line.locator('em')).toHaveText('rain');
  // Over two lines it goes around both.
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('And go');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('（');
  await expect(text.locator('p')).toHaveText(['（Read the rain', 'And go）']);

  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.fill('On rain');
  await title.press('End');
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  await page.keyboard.insertText('《');
  await expect(title).toHaveValue('On 《rain》');
  await page.keyboard.type('(');
  await expect(title).toHaveValue('On 《(rain)》');
  await page.keyboard.type('(');
  await expect(title).toHaveValue('On 《rain》');
  if (browserName === 'chromium') {
    await page.keyboard.press('ControlOrMeta+z');
    await expect(title).toHaveValue('On 《(rain)》');
  }
});

test('a sign that is composed goes around what is chosen too', async ({ inside: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told to compose.');
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('Read the rain');
  const line = text.locator('p').first();
  const keyboard = await page.context().newCDPSession(page);
  const composeIn = async (sign: string) => {
    await keyboard.send('Input.imeSetComposition', { text: sign, selectionStart: 1, selectionEnd: 1 });
    await keyboard.send('Input.insertText', { text: sign });
  };
  const compose = async (sign: string) => {
    // The bar is there once the editor knows what is chosen, and after what is one step with the last.
    await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
    await page.waitForTimeout(600);
    await composeIn(sign);
  };
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  await compose('“');
  await expect(line).toHaveText('Read the “rain”');
  await compose('”');
  await expect(line).toHaveText('Read the rain');
  await compose('《');
  await expect(line).toHaveText('Read the 《rain》');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(line).toHaveText('Read the rain');
  // All of a text, over two lines.
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('And go');
  await page.keyboard.press('ControlOrMeta+a');
  await compose('（');
  await expect(text.locator('p')).toHaveText(['（Read the rain', 'And go）']);
  // And in a field.
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.fill('On rain');
  await title.press('End');
  await page.keyboard.press('ControlOrMeta+Shift+ArrowLeft');
  await composeIn('《');
  await expect(title).toHaveValue('On 《rain》');
  expect(await title.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe('rain');
  await composeIn('《');
  await expect(title).toHaveValue('On rain');
  // What is no sign takes the place of the words, as ever.
  await composeIn('雨');
  await expect(title).toHaveValue('On 雨');
});

test('what a Chinese keyboard sends is a formula and the number of a note, and a price is not', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  // Each arrives without a key, as input methods send it.
  for (const sign of ['满', '￥', '100', '减', '￥', '20', '，', '￥', 'x', '……', '2', '￥', '，', '＝＝', '很冷', '＝', '＝', '，', '～～', '不冷', '～', '～', '。', '【', '……', '1', '】']) await page.keyboard.insertText(sign);
  const line = text.locator('p').first();
  await expect(line.locator('.ed-math')).toHaveCount(1);
  await expect(line.locator('annotation')).toHaveText('x^2');
  await expect(line.locator('mark')).toHaveText('很冷');
  await expect(line.locator('s')).toHaveText('不冷');
  await expect(line).toContainText('满￥100减￥20，');
  await expect(line).toContainText('[^1]');
  await page.keyboard.press('Enter');
  for (const sign of ['【', '……', '1', '】', '：', '冬天']) await page.keyboard.insertText(sign);
  await expect(text.locator('p.ed-note')).toHaveText('[^1]: 冬天');
  await expect(line.locator('.ed-reference')).toHaveAttribute('data-number', '1');

  // Whoever does not want that says so, and has them as they are.
  await page.goto('/settings/write');
  await page.locator('.set-row', { hasText: 'Typing aids' }).getByRole('button').click();
  await page.getByRole('menuitemcheckbox', { name: 'Full-width signs' }).click();
  await page.keyboard.press('Escape');
  await page.goBack();
  await expect(text.locator('p.ed-note')).toBeVisible();
  await text.locator('p').first().click();
  await page.keyboard.press('Home');
  for (const sign of ['～～', '不冷', '～', '～']) await page.keyboard.insertText(sign);
  await expect(line).toContainText('～～不冷～～');
});

test('a sentence is chosen with one click, and goes past the next', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('One is here. Two is there. Three went home.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Below.');
  const line = text.locator('p').first();
  await line.click({ modifiers: ['ControlOrMeta'], position: { x: 20, y: 12 } });
  const chosen = () => page.evaluate(() => String(getSelection()));
  await expect.poll(chosen).toBe('One is here.');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(text.locator('p')).toHaveText(['Two is there. One is here. Three went home.', 'Below.']);
  await expect.poll(chosen).toBe('One is here.');
  await page.keyboard.press('Alt+ArrowDown');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(text.locator('p')).toHaveText(['Two is there. Three went home. One is here.', 'Below.']);
  // Only a caret: the paragraph goes.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Alt+ArrowDown');
  await expect(text.locator('p')).toHaveText(['Below.', 'Two is there. Three went home. One is here.']);
});

test('what was copied to be quoted is a quote with its source, and one step back what it was', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  const paste = (words: string) => text.evaluate((at, given) => {
    const data = new DataTransfer();
    data.setData('text/plain', given);
    at.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
  }, words);
  await text.click();
  await paste('https://example.com/rain#:~:text=It%20rained%20all%20day.');
  const quote = text.locator('blockquote p');
  await expect(quote.first()).toHaveText('It rained all day.');
  await expect(quote.last().locator('a')).toHaveAttribute('href', 'https://example.com/rain#:~:text=It%20rained%20all%20day.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text.locator('blockquote')).toHaveCount(0);
  await expect(text).toContainText('https://example.com/rain');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await paste('“It rained.”\n\nExcerpt From\nThe Rain Reader\nAda Lake\nThis material may be protected by copyright.');
  await expect(quote).toHaveText(['It rained.', '— Ada Lake, The Rain Reader']);
});

test('a link to music is its player, also when somebody has to be asked where it leads', async ({ inside: page }) => {
  const EPISODE = 'https://www.xiaoyuzhoufm.com/episode/0123456789abcdef01234567';
  let hold = Promise.withResolvers<void>();
  await page.route('**/api/player?*', async (route) => {
    await hold.promise;
    const known: Record<string, object> = {
      'https://163cn.tv/Rain01': { type: 'embed', attrs: { src: 'https://music.163.com/outchain/player?type=2&id=1&auto=0&height=66', w: null, h: 86 } },
      [EPISODE]: { type: 'audio', attrs: { src: 'https://a.example/rain.m4a', cover: '' }, content: [{ type: 'text', text: '雨 - Rain', marks: [{ type: 'link', attrs: { href: EPISODE } }] }] },
    };
    await route.fulfill({ json: { player: known[new URL(route.request().url()).searchParams.get('url')!] ?? null } });
  });
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  const paste = (words: string) => text.evaluate((at, given) => {
    const data = new DataTransfer();
    data.setData('text/plain', given);
    at.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
  }, words);
  const clear = async () => { await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace'); await expect(text.locator('iframe')).toHaveCount(0); };
  const frame = text.locator('.ed-embed iframe');
  await text.click();
  // A sentence of the app's, with an address that says enough.
  await paste('分享阿湖的单曲《Rain》: https://y.music.163.com/m/song?id=1&userid=2 (来自@网易云音乐)');
  await expect(frame).toHaveAttribute('src', 'https://music.163.com/outchain/player?type=2&id=1&auto=0&height=66');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(frame).toHaveCount(0);
  await expect(text).toContainText('分享阿湖的单曲');
  await clear();

  // A short one is a link until the answer is there. Whoever goes on writing is not disturbed.
  await paste('分享阿湖的单曲《Rain》: https://163cn.tv/Rain01 (来自@网易云音乐)');
  await expect(text.locator('a')).toHaveText('https://163cn.tv/Rain01');
  await page.keyboard.press('Enter');
  await page.keyboard.type('It rai');
  hold.resolve();
  await expect(frame).toHaveCount(1);
  await page.keyboard.type('ned.');
  await expect(text.locator('p').last()).toHaveText('It rained.');
  await expect(text).not.toContainText('163cn.tv');
  await clear();

  // One undo gives back what was pasted.
  await paste('https://163cn.tv/Rain01');
  await expect(frame).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(frame).toHaveCount(0);
  await expect(text.locator('a')).toHaveText('https://163cn.tv/Rain01');
  await clear();

  // A podcast without a player for other pages is a sound with its name.
  await paste(EPISODE);
  await expect(text.locator('.ed-audio-title a')).toHaveText('雨 - Rain');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text.locator('.ed-audio')).toHaveCount(0);
  await expect(text.locator('a')).toHaveText(EPISODE);
  await clear();

  // Nothing comes over what was written beside it, and an address without a player stays a link.
  hold = Promise.withResolvers<void>();
  await paste('https://163cn.tv/Rain01');
  await page.keyboard.type(' is rain.');
  await page.keyboard.press('Enter');
  await paste('https://163cn.tv/Nobody');
  const answers = Promise.all(['Rain01', 'Nobody'].map((name) => page.waitForResponse((answer) => answer.url().endsWith(name))));
  hold.resolve();
  await answers;
  await expect(text.locator('p')).toHaveText(['https://163cn.tv/Rain01 is rain.', 'https://163cn.tv/Nobody']);
  await expect(text.locator('a')).toHaveCount(2);
  await expect(frame).toHaveCount(0);
});

test('what is still to be written is marked, and said before the post goes out', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Rain');
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('It rained for TK days, says TK.');
  await expect(text.locator('.ed-owed')).toHaveText(['TK', 'TK']);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText('2 placeholders left')).toBeVisible();
});

test('a block made of text begins as its example, and the first letter takes the place of that', async ({ inside: page }) => {
  await textOf(page).locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/poem');
  await page.keyboard.press('Enter');
  const quote = textOf(page).locator('blockquote').filter({ hasText: '[!poem]' });
  await expect(quote).toContainText('[!poem] Quiet night');
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0);
  await page.keyboard.type('Rain');
  await expect(quote).toHaveText('[!poem] Rain');
});

test('what somebody else puts in beside the caret does not take it', async ({ inside: page }) => {
  await textOf(page).locator('h2').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mine');
  const other = await page.context().newPage();
  await other.goto('/p/demo-start');
  await textOf(other).locator('p', { hasText: /^Mine$/u }).click();
  await other.keyboard.press('Home');
  await other.keyboard.press('Enter');
  await other.keyboard.press('ArrowUp');
  await other.keyboard.type('/embed');
  await other.keyboard.press('Enter');
  await expect(other.locator('.ed-embed input')).toBeFocused();
  await page.bringToFront();
  await expect(page.locator('.ed-embed input')).toBeVisible();
  await page.keyboard.type(' and nobody else’s');
  await expect(textOf(page).locator('p', { hasText: /^Mine and nobody else’s$/u })).toBeVisible();
});

test('what the page of a post can do is found by its name', async ({ inside: page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('export');
  await expect(page.getByRole('option', { name: 'Export › Word' })).toBeVisible();
  await page.getByRole('combobox').fill('version history');
  await page.getByRole('option').filter({ has: page.getByText('Version history', { exact: true }) }).click();
  await expect(page.getByRole('dialog', { name: 'Version history' })).toBeVisible();
});

test('the version history shows what one version changed, line by line, and brings it back', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('We left at seven in the rain.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nobody was on the bus.');
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  // A version is of what has reached the server, so all of it has to.
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  // A name puts the text by at once, where writing alone would take minutes.
  await expect.poll(async () => (await page.request.put(`/api/versions/${id}`, { headers: { origin: new URL(page.url()).origin }, data: { name: 'First draft' } })).status()).toBe(200);
  await expect.poll(async () => (await page.request.get(`/api/versions/${id}`)).text()).toContain('First draft');
  await page.keyboard.type(' The driver sang.');
  // Right after typing the caret can be put back once where it was, so each key is pressed until it is where it should be.
  const first = text.locator('p').first();
  const goTo = (key: 'Home' | 'End') => expect(async () => {
    await page.keyboard.press(key);
    await page.waitForTimeout(100);
    expect(await first.evaluate((line) => {
      const range = document.createRange();
      range.selectNodeContents(line);
      const { focusNode, focusOffset } = getSelection()!;
      if (!focusNode || !line.contains(focusNode)) return 'elsewhere';
      range.setEnd(focusNode, focusOffset);
      const before = range.toString().length;
      return before === 0 ? 'Home' : before === line.textContent.length ? 'End' : before;
    })).toBe(key);
  }).toPass();
  await first.click();
  await goTo('Home');
  await page.keyboard.type('Late, ');
  await goTo('End');
  await page.keyboard.type(' Cold, too.');
  await expect(first).toHaveText('Late, We left at seven in the rain. Cold, too.');
  await page.locator('.head').getByRole('button', { name: /^More/u }).click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  const restore = history.getByRole('button', { name: 'Restore' });
  // Two edits in the first line are one place.
  await expect(history.locator('.history-steps')).toHaveText('1 / 2');
  await expect(history.locator('ins')).toHaveCount(3);
  await expect(history.locator('.ed-touched.ed-here')).toContainText('We left at seven');
  await expect(restore).toBeDisabled();
  await history.getByRole('button', { name: 'Next change' }).click();
  await expect(history.locator('.ed-touched.ed-here')).toContainText('The driver sang');
  await history.getByRole('switch', { name: 'Highlights' }).click();
  await expect(history.locator('ins, .ed-touched')).toHaveCount(0);
  await history.getByRole('button', { name: 'First draft' }).click();
  await expect(history.locator('.version')).not.toContainText('Late,');
  await restore.click();
  await expect(history).toBeHidden();
  await expect(text).not.toContainText('Late,');
  await expect(text).toContainText('We left at seven');
});

test('a version is not named while the server lacks some of what is on the screen', async ({ inside: page }) => {
  // The line stands, and what is written does not come through.
  let isHeld = false;
  await page.routeWebSocket('**/sync', (line) => {
    const server = line.connectToServer();
    line.onMessage((said) => { if (!isHeld || typeof said === 'string') server.send(said); });
  });
  await page.reload();
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).click();
  await page.keyboard.type('We left at seven.');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  isHeld = true;
  await page.keyboard.type(' It rained.');
  const named: string[] = [];
  page.on('request', (request) => { if (request.method() === 'PUT' && request.url().includes('/api/versions/')) named.push(request.url()); });
  await page.locator('.head').getByRole('button', { name: /^More/u }).click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await history.getByRole('button', { name: 'Name this version' }).click();
  await history.getByRole('textbox', { name: 'Name this version' }).fill('With the rain');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Failed, try again')).toBeVisible({ timeout: 10_000 });
  expect(named).toEqual([]);
});

test('a name given to how the text is now goes to that, also where it was another when the history was opened', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).click();
  await page.keyboard.type('We left at seven.');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  const names = async () => ((await (await page.request.get(`/api/versions/${id}`)).json()) as { versions: { name: string | null }[] }).versions.map(({ name }) => name).filter(Boolean);
  await page.request.put(`/api/versions/${id}`, { headers: { origin: new URL(page.url()).origin }, data: { name: 'First draft' } });
  await page.locator('.head').getByRole('button', { name: /^More/u }).click();
  await page.getByRole('menuitem', { name: 'Version history' }).click();
  const history = page.getByRole('dialog', { name: 'Version history' });
  await expect(history.getByText('First draft')).toBeVisible();
  const other = await page.context().newPage();
  await other.goto(page.url());
  await textOf(other).click();
  await other.keyboard.press('ControlOrMeta+End');
  await other.keyboard.type(' It rained.');
  await expect(textOf(page).first()).toContainText('It rained.');
  await history.getByRole('button', { name: /^(?:Name this version|Rename)/u }).first().click();
  await history.getByRole('textbox', { name: 'Name this version' }).fill('With the rain');
  await page.keyboard.press('Enter');
  await expect.poll(names).toEqual(['With the rain', 'First draft']);
});

/** An agent changes something: two words in one line of the first post, if nothing else is said. */
const letAgentChange = (page: Page, given = { post: 'demo-start', find: 'Inkstone is where you write', replace: 'Inkstone was where they write' }) => page.evaluate(async ({ post, ...edit }) => {
  const ask = async (to: string, body: object, headers = {}) => (await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
  const { key } = await ask('/api/agents', { name: 'AI', may: 'write', spaces: null });
  const call = (args: object) => ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write', arguments: args } }, { Authorization: `Bearer ${key}` });
  // What it is told first is how things are written here.
  const change = { post, edits: [edit] };
  const told = JSON.stringify(await call(change));
  await call({ ...change, conventions_version: /conventions_version: \W+(\w+)/u.exec(told)?.[1] });
}, given);

test('what an agent changed is marked in the text by itself, and what one writes oneself is not', async ({ inside: page }) => {
  await letAgentChange(page);
  const text = textOf(page);
  const [put, cut] = [text.locator('.ed-put'), text.locator('.ed-cut')];
  await expect(put).toHaveText(['was', 'they']);
  await expect(cut).toHaveText(['is', 'you']);
  // Nobody goes through them yet, so none stands out and the notice is as it was.
  await expect(text.locator('.ed-here')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Keep' })).toBeVisible();
  // In the same line, right behind theirs, and taken back again.
  const line = text.locator('.ed-touched');
  await line.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' So they said.');
  await expect(line).toContainText('So they said.');
  await expect(put).toHaveText(['was', 'they']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(line).not.toContainText('So they said.');
  await expect(put).toHaveText(['was', 'they']);
  // Also once all of it has been asked for anew.
  await page.keyboard.type(' So they said.');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.reload();
  await expect(put).toHaveText(['was', 'they']);
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Keep' }).click();
  await expect(put).toHaveCount(0);
  await expect(text).toContainText('Inkstone was where they write');
});

test('who does not want them marked by themselves turns that off, and still sees them when they ask', async ({ inside: page }) => {
  await page.goto('/settings/write');
  await page.locator('[data-name="Show"]').getByRole('button').click();
  const saved = page.waitForResponse((answer) => answer.url().endsWith('/api/account/prefs') && answer.ok());
  await page.getByRole('menuitemcheckbox', { name: 'Agent changes' }).click();
  await saved;
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/without')) asked.push(request.url()); });
  await page.goto('/p/demo-start');
  await letAgentChange(page);
  await expect(textOf(page)).toContainText('Inkstone was where they write');
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Keep' }).hover();
  expect(asked).toEqual([]);
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Show changes' }).click();
  await expect(textOf(page).locator('.ed-put')).toHaveText(['was', 'they']);
});

test('where changes are marked, blocks stay drawn but for those that were changed, and the text can be opened as Markdown', async ({ inside: page }) => {
  await page.goto('/p/demo-books');
  const drawn = textOf(page).locator('.ed-source');
  await expect(drawn).toHaveCount(5);
  await letAgentChange(page, { post: 'demo-books', find: 'At twenty', replace: 'At thirty' });
  await expect(textOf(page).locator('.ed-put')).toHaveText('thirty');
  await expect(drawn).toHaveCount(4);
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Show changes' }).click();
  await expect(page.locator('ins.ed-here')).toBeInViewport();
  await expect(drawn).toHaveCount(4);
  await page.reload();
  await expect(textOf(page).locator('.ed-put')).toHaveText('thirty');
  await page.keyboard.press("ControlOrMeta+'");
  await expect(sourceOf(page)).toBeVisible();
});

test('pictures an agent put in have a line beside what is seen of them, however wide they are, and no ground behind them', async ({ inside: page }) => {
  await page.setViewportSize({ width: 1680, height: 1000 });
  await page.goto('/p/demo-trip');
  const src = await textOf(page).locator('.ed-gallery img').first().getAttribute('src');
  const picture = (width = '') => `![Rain](${src} "Rain${width}")`;
  const find = 'It rained all morning and we went nowhere.';
  await letAgentChange(page, { post: 'demo-trip', find, replace: [find, `:::gallery\n![Rain](${src})\n![Rain](${src})\n:::`, picture(), picture(' {wide}'), picture(' {full}'), 'And on.'].join('\n\n') });
  const cards = textOf(page).locator('.ed-put-block:has(> .ed-card)');
  await expect(cards).toHaveCount(4);
  // A small centred picture and a wide one nested in a quote exercise both containing blocks.
  await expect(cards.locator('img').last()).toBeVisible();
  const seen = await cards.evaluateAll((all) => {
    const regular = all[1]!.querySelector<HTMLElement>('.ed-media')!;
    regular.style.setProperty('--w', '200px');
    regular.style.setProperty('--ratio', '1');
    const quote = document.createElement('blockquote');
    const wide = all[2]!.cloneNode(true) as HTMLElement;
    quote.append(wide);
    all[2]!.after(quote);
    const result = [...all, wide].map((block) => {
      const card = block.querySelector('.ed-card')!;
      const edge = card.querySelector('.ed-figure img') ?? card.querySelector('.ed-media')!;
      const marker = card.querySelector('.ed-image') ?? card;
      const line = getComputedStyle(marker, '::before');
      const beside = edge.getBoundingClientRect().left - marker.getBoundingClientRect().left - Number.parseFloat(line.left);
      const visible = line.content !== 'none' && line.opacity === '1' && Number.parseFloat(line.width) > 0 && Number.parseFloat(line.height) > 0;
      return { ground: getComputedStyle(block).backgroundColor, visible, beside: Math.round(beside), isOut: card.getBoundingClientRect().width > block.getBoundingClientRect().width };
    });
    quote.remove();
    return result;
  });
  expect(seen).toEqual([true, false, true, true, true].map((isOut) => ({ ground: 'rgba(0, 0, 0, 0)', visible: true, beside: 16, isOut })));
  await expect(cards.nth(1).locator('img')).toHaveCSS('width', '200px');
});

test('the notice of what an agent changed draws back to a face after a while, and comes again', async ({ inside: page }) => {
  await page.clock.install();
  await page.reload();
  await letAgentChange(page);
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const face = page.getByRole('button', { name: 'AI changed Text' });
  // Not from under a hand.
  await bar.getByRole('button', { name: 'Keep' }).hover();
  await page.clock.runFor(12_000);
  await expect(bar).toBeVisible();
  await page.mouse.move(640, 200);
  await page.clock.runFor(12_000);
  await expect(face).toBeVisible();
  await expect(bar).toHaveCount(0);
  await expect(textOf(page).locator('.ed-put')).toHaveText(['was', 'they']);
  // It is remembered while one goes about.
  await page.getByRole('link', { name: 'Tags' }).click();
  await page.goBack();
  await expect(face).toBeVisible();
  await face.click();
  await expect(bar.getByRole('button', { name: 'Keep' })).toBeVisible();
  await page.mouse.move(640, 200);
  await page.clock.runFor(12_000);
  await expect(face).toBeVisible();
  // On a phone it lies over nothing, and the text would move without it.
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(bar).toBeVisible();
  await page.clock.runFor(12_000);
  await expect(bar).toBeVisible();
});

test('what an agent changed can be read paragraph by paragraph, and stays that way', async ({ inside: page }) => {
  await page.goto('/p/demo-start');
  await letAgentChange(page);
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const text = textOf(page);
  const [was, is] = [text.locator('.ed-was'), text.locator('.ed-touched')];
  await bar.getByRole('button', { name: 'Show changes' }).click();
  await expect(is).toContainText('Inkstone wasis where theyyou write');
  await expect(was).toHaveCount(0);
  const way = bar.getByRole('button', { name: 'Paragraph by paragraph' });
  await way.click();
  await expect(way).toHaveAttribute('aria-pressed', 'true');
  await expect(was).toContainText('Inkstone is where you write');
  await expect(is).toContainText('Inkstone was where they write');
  // Right over it.
  await expect(text.locator('.ed-was + .ed-touched')).toHaveCount(1);
  await bar.getByRole('button', { name: 'Collapse' }).click();
  await expect(was).toHaveCount(0);
  await expect(text).toContainText('Inkstone was where they write');
  await bar.getByRole('button', { name: 'Show changes' }).click();
  await expect(was).toHaveCount(1);
  await way.click();
  await expect(was).toHaveCount(0);
});

test('an agent that changed something is known for one, with what came of it, and what else waits is not counted as more of it', async ({ inside: page }) => {
  await page.goto('/p/demo-books');
  const bar = page.getByRole('region', { name: 'Agent changes' });
  await expect(bar.locator('.agent-whose > .icon')).toBeVisible();
  await expect(bar.locator('.agent-said')).toContainText('Barometer changed Search description');
  await expect(bar.locator('.agent-made')).toHaveText('Shen Fu, Austen, Thoreau and Eliot, a sentence on each.');
  // It is a comment, and says so.
  const rest = bar.getByRole('button', { name: 'Xiaoman waits for an answer' });
  await expect(rest).toHaveText('1');
  await rest.click();
  await expect(page.getByRole('menuitem', { name: /^Xiaoman: / })).toBeVisible();
  await page.keyboard.press('Escape');
  // Where there is less room it still says that something was changed, in full.
  await page.setViewportSize({ width: 360, height: 780 });
  const said = bar.locator('.agent-line > span');
  await expect(said).toHaveText('Search description changed');
  expect(await said.evaluate((words) => words.scrollHeight - words.clientHeight)).toBeLessThanOrEqual(1);
});

test('of what can be done about a change one stands out, one stands back, and looking at it is neither', async ({ inside: page }) => {
  await page.goto('/p/demo-books');
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const look = bar.getByRole('button', { name: 'Show changes' });
  const [revert, keep] = [bar.getByRole('button', { name: 'Revert' }), bar.getByRole('button', { name: 'Keep' })];
  const ground = (of: typeof keep) => of.evaluate((button) => getComputedStyle(button).backgroundColor);
  const ranked = async () => {
    const [first, second] = [await ground(keep), await ground(revert)];
    expect(first).not.toBe(second);
    expect(second).not.toBe('rgba(0, 0, 0, 0)');
    return second;
  };
  await expect(look).toContainText('Barometer changed Search description');
  expect(await ground(look)).not.toBe(await ranked());
  await look.click();
  // Open, what only closes it is at the other end.
  const [shut, back] = [await bar.getByRole('button', { name: 'Collapse' }).boundingBox(), await revert.boundingBox()];
  expect(back!.x - shut!.x - shut!.width).toBeGreaterThan(80);
  await ranked();
});

test('what just happened is told over the changes and never on them', async ({ inside: page }) => {
  await letAgentChange(page);
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const note = page.locator('.note:not([data-leaving])');
  for (const [width, height] of [[1280, 800], [390, 780]] as const) {
    await page.setViewportSize({ width, height });
    await bar.getByRole('button', { name: 'Show changes' }).click();
    await expect(bar.getByRole('button', { name: 'Collapse' })).toBeVisible();
    await textOf(page).focus();
    await page.keyboard.press('ControlOrMeta+s');
    await expect(note.first()).toBeVisible();
    // A little room between them, and one over the middle of the other.
    await expect.poll(async () => {
      const [lowest, card] = [await note.last().boundingBox(), await bar.boundingBox()];
      return { over: Math.round(card!.y - lowest!.y - lowest!.height), beside: Math.round(Math.abs(card!.x + card!.width / 2 - lowest!.x - lowest!.width / 2)) };
    }).toEqual({ over: 8, beside: 0 });
    await bar.getByRole('button', { name: 'Collapse' }).click();
  }
});

test('that a post was changed is no news any more once it is open', async ({ inside: page }) => {
  await page.getByRole('link', { name: 'Tags' }).click();
  await expect(page.getByRole('heading', { name: 'Tags' })).toBeVisible();
  await letAgentChange(page);
  const note = page.locator('.note', { hasText: 'AI changed' });
  await expect(note).toBeVisible();
  // By another way than the one it offers.
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Agent changes' })).toBeVisible();
  await expect(note).toHaveCount(0, { timeout: 2000 });
});

test('changes that are looked at before the changed text has come are counted once it has', async ({ inside: page }) => {
  // The texts come in frames of bytes, and all else in words.
  let come = () => { /* once there is something to let through */ };
  let late = Promise.resolve();
  await page.routeWebSocket(/./u, (line) => {
    const server = line.connectToServer();
    line.onMessage((said) => server.send(said));
    server.onMessage((said) => { if (typeof said === 'string') line.send(said); else void late.then(() => line.send(said)); });
  });
  await page.goto('/p/demo-start');
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  late = new Promise((done) => { come = done; });
  await letAgentChange(page);
  const bar = page.getByRole('region', { name: 'Agent changes' });
  await bar.getByRole('button', { name: 'Show changes' }).click();
  await expect(bar.getByRole('button', { name: 'Collapse' })).toBeVisible();
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  come();
  await expect(bar.getByRole('button', { name: 'Paragraph by paragraph' })).toBeVisible();
  await expect(bar.locator('.count-added')).toHaveText('+7');
});

test.describe('in the moment before the editor is there', () => {
  // In WebKit what a page asks for while a service worker is there never comes by the `route` of a test.
  test.use({ serviceWorkers: 'block' });

  test('changes that are asked for are counted once it is', async ({ inside: page }) => {
    await letAgentChange(page);
    let come = () => { /* once there is something to let through */ };
    const late = new Promise<void>((done) => { come = done; });
    await page.route('**/api/posts/*/without*', async (route) => { await late; await route.continue(); });
    // Nobody is as quick as this, but a slow machine makes the moment long.
    await page.addInitScript(() => {
      new MutationObserver((_, watch) => {
        const show = document.querySelector<HTMLButtonElement>('.agent-look:enabled');
        if (!show) return;
        watch.disconnect();
        Object.assign(window, { early: !document.querySelector('.ProseMirror') });
        show.click();
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    await page.goto('/p/demo-start');
    await expect(textOf(page)).toContainText('Inkstone was where they write');
    expect(await page.evaluate(() => (window as unknown as { early: boolean }).early)).toBe(true);
    come();
    const bar = page.getByRole('region', { name: 'Agent changes' });
    await expect(bar.getByRole('button', { name: 'Paragraph by paragraph' })).toBeVisible();
    await expect(bar.locator('.count-added')).toHaveText('+7');
  });
});

test('whoever scrolls while the page goes to a change is not held up by it', async ({ inside: page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto('/p/demo-recipe');
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const at = () => page.locator('.spread').evaluate((box) => box.scrollTop);
  // By what has been drawn: a browser with much to do stands still for longer than that on its way.
  const drawn = () => page.evaluate(async () => { for (let left = 10; left; left -= 1) await new Promise(requestAnimationFrame); });
  const settled = async () => { let was = NaN; await expect.poll(async () => { await drawn(); const now = await at(); const same = now === was; was = now; return same; }, { intervals: [200] }).toBe(true); return at(); };
  const openFromTheEnd = async () => {
    await expect(textOf(page)).toContainText('with the lid on');
    await page.locator('.spread').evaluate((box) => { box.scrollTop = box.scrollHeight; });
    const end = await settled();
    await bar.getByRole('button', { name: 'Show changes' }).click();
    await expect.poll(at).toBeLessThan(end);
  };
  await openFromTheEnd();
  const there = await settled();
  await expect(page.locator('ins.ed-here')).toBeInViewport();
  await bar.getByRole('button', { name: 'Collapse' }).click();
  await openFromTheEnd();
  await page.mouse.move(640, 120);
  await page.mouse.wheel(0, 80);
  // Swallowed by the way to the change, it would end there all the same.
  expect(await settled()).toBeGreaterThan(there + 40);
});

test('up in a list stays in it, and letters go under a picture and not in its place', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const words of ['- one', 'two', 'three']) { await page.keyboard.type(words); await page.keyboard.press('Enter'); }
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('!');
  await expect(text.locator('li').nth(1)).toContainText('!');
  // From the first of them it goes on to the title.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused();

  await page.goto('/p/demo-trip');
  const pictures = text.locator('figure');
  await expect(pictures.first()).toBeVisible();
  const all = await pictures.count();
  await pictures.first().locator('img').click();
  await page.keyboard.type('Under it');
  await expect(text.locator('p', { hasText: /^Under it$/u })).toHaveCount(1);
  await expect(pictures).toHaveCount(all);
});

test('a footnote stands right behind its word, and Enter leads back to it', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('It rains /footnote');
  await page.getByRole('option', { name: 'Footnote' }).click();
  await page.keyboard.type('Since May.');
  await page.keyboard.press('Enter');
  await page.keyboard.type(', and rains.');
  await expect(text.locator('p').first()).toHaveText('It rains[^1], and rains.');
  await expect(text.locator('p').last()).toHaveText('[^1]: Since May.');
  // Whoever comes to the end later is there to write on.
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('More');
  await expect(text.locator('p').last()).toHaveText('More');
});

test('the number of a footnote says all of its note, also while the caret is beside it', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('It rains /footnote');
  await page.getByRole('option', { name: 'Footnote' }).click();
  const long = 'Since May, and on every day of it. '.repeat(40);
  await text.evaluate((_, words) => document.execCommand('insertText', false, words), `${long}The end, `);
  await page.keyboard.type('**in bold**.');
  const mark = text.locator('.ed-reference');
  const note = page.getByRole('note');
  await expect(mark).toHaveAttribute('data-number', '1');
  const rest = async () => { 
    await mark.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.mouse.move(0, 0);
    // The number is drawn over the line and has no height that a test could find.
    const { x, y, width, height } = (await mark.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect));
    await page.mouse.move(x + width / 2, y + (height ? height / 2 : -8));
  };
  await expect(async () => { await rest(); await expect(note).toContainText(`${long}The end, in bold.`, { timeout: 2000 }); }).toPass();
  await expect(note).not.toContainText('[^1]');
  await expect(note.locator('strong')).toHaveText('in bold');
  // What does not fit is scrolled to, and the note stays for that.
  await note.hover();
  await page.mouse.wheel(0, 5000);
  await expect(note.locator('strong')).toBeInViewport();
  await page.mouse.move(0, 0);
  await expect(note).toHaveCount(0);

  await page.keyboard.press('Enter');
  await expect(mark).not.toHaveAttribute('data-number');
  await expect(async () => { await rest(); await expect(note).toContainText('Since May', { timeout: 2000 }); }).toPass();
  await page.keyboard.type('.');
  await expect(note).toHaveCount(0);
});

test('a block that is dragged lands on the half it is let go over, also from the margin', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const line of ['One', 'Two', 'Three', '---', '- a']) {
    await page.keyboard.type(line);
    if (line !== '---') await page.keyboard.press('Enter');
  }
  await page.keyboard.type('b');
  const line = (words: string) => text.locator('p', { hasText: new RegExp(`^${words}$`, 'u') });
  const kinds = () => text.evaluate((element) => [...element.children].map((block) => (block as HTMLElement).innerText.trim().replace(/\s+/gu, ' ') || '—').join(', '));
  await expect.poll(kinds).toBe('One, Two, Three, —, a b');
  const drag = async (words: string, onto: import('@playwright/test').Locator, part: number, beside: number, { stays = false, gives = false } = {}) => {
    const from = (await line(words).boundingBox())!;
    await page.mouse.move(from.x + 10, from.y + from.height / 2);
    const grip = page.locator('.ed-grip');
    await expect.poll(async () => { const box = await grip.boundingBox(); return box && box.y < from.y + from.height && box.y + box.height > from.y; }).toBe(true);
    const to = (await onto.boundingBox())!;
    await grip.hover();
    const { x, y, width, height } = (await grip.boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 8, y + height / 2 + 8, { steps: 4 });
    await expect(page.locator('html')).toHaveAttribute('data-carried');
    await page.mouse.move(to.x + beside, to.y + to.height * part, { steps: 8 });
    // It goes with the pointer at once, by where it was taken, as large as it is and a little over the page. The browser draws nothing.
    await expect(page.locator('.ed-carried')).toContainText(words);
    const copy = (await page.locator('.ed-carried p').boundingBox())!;
    expect(copy.width).toBeCloseTo(from.width, 0);
    expect(copy.height).toBeCloseTo(from.height, 0);
    expect(copy.x - from.x).toBeCloseTo(to.x + beside - (x + width / 2), 0);
    expect(copy.y + 3 - from.y).toBeCloseTo(to.y + to.height * part - (y + height / 2), 0);
    // Where it would go there is a line, but none where it stands. Nothing of the text gives way before it is let go.
    await expect(page.locator('.ed-aim[data-on]')).toHaveCount(stays ? 0 : 1);
    expect(await onto.boundingBox()).toEqual(to);
    expect(await line(words).boundingBox()).toEqual(from);
    if (gives) await page.keyboard.press('Escape');
    else await page.mouse.up();
    await expect(page.locator('html')).not.toHaveAttribute('data-carried');
    await expect(page.locator('.ed-carried, .ed-aim')).toHaveCount(0);
    if (gives) await page.mouse.up();
    // Letting go is no press on the handle.
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  await page.evaluate(() => window.addEventListener('dragstart', () => { document.documentElement.dataset.native = ''; }));
  // Straight up from the handle, which stands in the margin.
  await drag('Three', line('One'), 0.2, -30);
  await expect.poll(kinds).toBe('Three, One, Two, —, a b');
  await drag('Three', line('Two'), 0.8, 2);
  await expect.poll(kinds).toBe('One, Two, Three, —, a b');
  await drag('One', text.locator('hr'), 6, 200);
  await expect.poll(kinds).toBe('Two, Three, —, One, a b');
  await drag('Two', line('b'), 0.9, -30);
  await expect.poll(kinds).toBe('Three, —, One, a b, Two');
  // Put back where it was, it has not moved: what is undone is the move before.
  await page.waitForTimeout(600);
  await drag('One', line('One'), 0.8, -30, { stays: true });
  await drag('One', line('Three'), 0.2, 2, { gives: true });
  await expect.poll(kinds).toBe('Three, —, One, a b, Two');
  await text.focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(kinds).toBe('Two, Three, —, One, a b');
  // What is written next goes on in it, and not in its place.
  await drag('Three', line('Two'), 0.2, 2);
  await page.keyboard.type('!');
  await expect.poll(kinds).toBe('Three!, Two, —, One, a b');
  await expect(page.locator('html')).not.toHaveAttribute('data-native');
});

test('a block that is carried past the end of what is seen goes on to the end of the text, and back to its beginning', async ({ inside: page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (let line = 1; line < 40; line++) { await page.keyboard.type(`Line ${line}`); await page.keyboard.press('Enter'); }
  await page.keyboard.type('Line 40');
  const line = (which: number) => text.locator('p', { hasText: new RegExp(`^Line ${which}$`, 'u') });
  const order = () => text.locator('p').allInnerTexts();
  const take = async (which: number) => {
    await line(which).scrollIntoViewIfNeeded();
    const box = (await line(which).boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 14);
    await expect.poll(async () => { const grip = await page.locator('.ed-grip').boundingBox(); return grip && Math.abs(grip.y + grip.height / 2 - box.y - 14); }).toBeLessThan(6);
    await page.locator('.ed-grip').hover();
    await page.mouse.down();
  };
  await take(38);
  // Out of the window, as a hand does that wants to go on.
  await page.mouse.move(600, -40, { steps: 8 });
  await expect(line(1)).toBeInViewport();
  await expect(page.locator('.ed-aim[data-on]')).toHaveCount(1);
  await expect.poll(() => text.evaluate((element) => element.closest('.scroll')!.scrollTop)).toBe(0);
  await page.mouse.up();
  await expect.poll(async () => (await order()).indexOf('Line 38')).toBeLessThan(3);
  await take(2);
  await page.mouse.move(600, 640, { steps: 8 });
  await expect(line(40)).toBeInViewport();
  await expect.poll(() => text.evaluate((element) => { const box = element.closest('.scroll')!; return box.scrollHeight - box.clientHeight - box.scrollTop; })).toBeLessThan(2);
  await page.mouse.up();
  await expect.poll(async () => (await order()).indexOf('Line 2')).toBeGreaterThan(36);
  // Beside the text it is given up.
  await take(39);
  await page.mouse.move(600, 300, { steps: 4 });
  await page.mouse.move(60, 300, { steps: 4 });
  await expect(page.locator('.ed-aim[data-on]')).toHaveCount(0);
  const before = await order();
  await page.mouse.up();
  await expect(page.locator('.ed-carried')).toHaveCount(0);
  expect(await order()).toEqual(before);
});

test('a block that is carried leaves no menu behind, is not held without a press, and is where its copy falls', async ({ inside: page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  // So narrow the page itself scrolls.
  await page.setViewportSize({ width: 820, height: 700 });
  for (let line = 1; line < 50; line++) { await page.keyboard.type(`Line ${line}`); await page.keyboard.press('Enter'); }
  await page.keyboard.type('Line 50');
  await page.evaluate(() => window.scrollTo(0, 0));
  const line = (which: number) => text.locator('p', { hasText: new RegExp(`^Line ${which}$`, 'u') });
  const order = () => text.locator('p').allInnerTexts();
  const grip = page.locator('.ed-grip');
  const carried = page.locator('.ed-carried');
  const point = async (which: number) => {
    const box = (await line(which).boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 14);
    await expect.poll(async () => { const at = await grip.boundingBox(); return at && Math.abs(at.y + at.height / 2 - box.y - 14); }).toBeLessThan(6);
    await grip.hover();
    return box;
  };

  // Its menu is open, and would be about whatever stands there next.
  await point(4);
  await grip.click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  const [grab, first] = [(await grip.boundingBox())!, (await line(1).boundingBox())!];
  await page.mouse.move(grab.x + grab.width / 2, grab.y + grab.height / 2);
  await page.mouse.down();
  await page.mouse.move(first.x + 60, first.y + 4, { steps: 6 });
  await expect(carried).toHaveCount(1);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(async () => (await order()).slice(0, 4)).toEqual(['Line 4', 'Line 1', 'Line 2', 'Line 3']);
  await expect(carried).toHaveCount(0);
  await expect(page.getByRole('menu')).toHaveCount(0);

  // A menu of the browser's own keeps to itself that the button is up again.
  await point(3);
  await page.evaluate(() => window.addEventListener('pointerup', (event) => event.stopImmediatePropagation(), { capture: true, once: true }));
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(first.x + 60, first.y + 200, { steps: 4 });
  await expect(carried).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-carried');
  // It was a click on the handle after all.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // A wheel goes as far as ever, and the line with the text.
  await page.mouse.move(first.x + 60, first.y + 300);
  await point(8);
  await page.mouse.down();
  await page.mouse.move(first.x + 60, 350, { steps: 6 });
  const aim = page.locator('.ed-aim[data-on]');
  await expect(aim).toHaveCount(1);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(400);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(400);
  await expect.poll(async () => Math.abs((await aim.boundingBox())!.y - 350)).toBeLessThan(30);

  // The text goes on scrolling while it falls: where the copy is last seen, there is the block.
  await page.evaluate(() => {
    const seen: { copy: number; block: number }[] = [];
    Object.assign(window, { seen });
    const look = () => {
      // As the picture has it: before that the text has scrolled, and the copy has yet to follow.
      setTimeout(() => {
        const copy = document.querySelector('.ed-carried p');
        const block = [...document.querySelectorAll('.ed-host [contenteditable] > p')].find((one) => one.textContent === 'Line 8');
        if (copy && block) seen.push({ copy: copy.getBoundingClientRect().top, block: block.getBoundingClientRect().top });
        if (copy) requestAnimationFrame(look);
      });
    };
    requestAnimationFrame(look);
  });
  await page.mouse.up();
  for (let turn = 0; turn < 8; turn++) { await page.mouse.wheel(0, 20); await page.waitForTimeout(16); }
  await expect(carried).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
  const last = await page.evaluate(() => (window as unknown as { seen: { copy: number; block: number }[] }).seen.at(-1)!);
  expect(Math.abs(last.copy - last.block)).toBeLessThan(4);
});

test('a block can be carried while somebody else writes, and falls without a jump', async ({ inside: page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const line of ['One', 'Two', 'Three']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  await page.keyboard.type('Four');
  await expect(page).toHaveURL(/\/p\//u);
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = textOf(other);
  await expect(theirs).toContainText('Four');
  await page.bringToFront();

  const kinds = () => text.evaluate((element) => [...element.children].map((block) => (block as HTMLElement).innerText.trim()).filter(Boolean).join(', '));
  const three = (await text.locator('p', { hasText: 'Three' }).boundingBox())!;
  await page.mouse.move(three.x + 10, three.y + 10);
  await expect.poll(async () => { const box = await page.locator('.ed-grip').boundingBox(); return box && Math.abs(box.y + box.height / 2 - three.y - three.height / 2); }).toBeLessThan(6);
  await page.locator('.ed-grip').hover();
  await page.mouse.down();
  const one = (await text.locator('p', { hasText: 'One' }).boundingBox())!;
  await page.mouse.move(three.x, one.y + 4, { steps: 8 });
  // On its way it is drawn a little ahead of the hand. Where that stops it is just there.
  const held = await page.locator('.ed-carried').evaluate((element) => { const { x, y } = element.getBoundingClientRect(); return { x, y }; });
  await expect.poll(() => page.locator('.ed-carried').evaluate((element) => { const { x, y } = element.getBoundingClientRect(); return [x, y].map(Math.round); })).toEqual([three.x, one.y + 4].map(Math.round));
  expect(Math.hypot(held.x - three.x, held.y - one.y - 4)).toBeLessThan(41);
  const aim = page.locator('.ed-aim[data-on]');
  await expect.poll(async () => { const box = (await aim.boundingBox())!; return box.y < one.y && box.y > one.y - 20; }).toBe(true);
  await theirs.locator('p', { hasText: 'Two' }).click();
  await other.keyboard.press('End');
  await other.keyboard.type(' and more');
  await expect(text).toContainText('Two and more');
  // The line stays with the place it is at when somebody writes above it.
  await theirs.locator('p', { hasText: 'One' }).click({ position: { x: 1, y: 14 } });
  await other.keyboard.press('Enter');
  await expect.poll(() => text.locator('p', { hasText: 'One' }).boundingBox().then((box) => Math.round(box!.y - one.y))).toBeGreaterThan(20);
  await expect(page.locator('.ed-carried')).toContainText('Three');
  await expect(aim).toHaveCount(1);
  // In what is carried too: that is no reason to take it out of a hand.
  await theirs.locator('p', { hasText: 'Three' }).click();
  await other.keyboard.press('End');
  await other.keyboard.type('!');
  await expect(text).toContainText('Three!');
  await expect(page.locator('.ed-carried')).toHaveCount(1);
  await expect(aim).toHaveCount(1);

  // Where the one below is from then on, picture by picture.
  await page.evaluate(() => {
    const four = [...document.querySelectorAll('.ed-host p')].find((line) => line.textContent === 'Four')!;
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => { seen.push(four.getBoundingClientRect().top); if (seen.length < 40) requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  await page.mouse.up();
  await expect.poll(kinds).toBe('Three!, One, Two and more, Four');
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: number[] }).seen.length)).toBe(40);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(4);
  await expect(page.locator('.ed-carried, .ed-aim')).toHaveCount(0);
});

test('of two that are the same, the one in the hand is what is moved, also when somebody writes in it', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const line of ['One', 'Two']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  await page.keyboard.type('Three');
  await expect(page).toHaveURL(/\/p\//u);
  const kinds = () => text.evaluate((element) => [...element.children].map((block) => (block as HTMLElement).innerText.trim()).filter(Boolean).join(', '));
  const take = async () => {
    const one = (await text.locator('p').first().boundingBox())!;
    await page.mouse.move(one.x + 10, one.y + 10);
    await expect.poll(async () => { const box = await page.locator('.ed-grip').boundingBox(); return box && Math.abs(box.y + box.height / 2 - one.y - one.height / 2); }).toBeLessThan(6);
    await page.locator('.ed-grip').hover();
  };
  await take();
  await page.locator('.ed-grip').click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect.poll(kinds).toBe('One, One, Two, Three');
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = textOf(other);
  await expect(theirs.locator('p', { hasText: 'One' })).toHaveCount(2);
  await page.bringToFront();
  await take();
  await page.mouse.down();
  const three = (await text.locator('p', { hasText: 'Three' }).boundingBox())!;
  await page.mouse.move(three.x, three.y + three.height - 4, { steps: 8 });
  await expect(page.locator('.ed-aim[data-on]')).toHaveCount(1);
  await theirs.locator('p').first().click();
  await other.keyboard.press('End');
  await other.keyboard.type('!');
  await expect.poll(kinds).toBe('One!, One, Two, Three');
  await page.mouse.up();
  await expect.poll(kinds).toBe('One, Two, Three, One!');
  // One that is left there and put elsewhere as well is another too.
  await take();
  const copies = await page.evaluate(() => /Mac/u.test(navigator.platform)) ? 'Alt' : 'Control';
  await page.keyboard.down(copies);
  await page.mouse.down();
  await page.mouse.move(three.x, three.y + three.height - 4, { steps: 8 });
  await expect(page.locator('.ed-hand')).toHaveAttribute('data-copies');
  await page.mouse.up();
  await page.keyboard.up(copies);
  await expect.poll(kinds).toBe('One, Two, Three, One!, One');
  expect(await text.evaluate((element) => { const { doc } = (element as HTMLElement & { editor: Editor }).editor.state; return new Set(doc.children).size === doc.childCount; })).toBe(true);
});

test('whatever somebody else does at once, a block in the hand or with its menu open is never taken for another', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const line of ['One', 'Two', 'Three']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  await page.keyboard.type('Four');
  await expect(page).toHaveURL(/\/p\//u);
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = textOf(other);
  await expect(theirs).toContainText('Four');
  await page.bringToFront();
  const kinds = () => text.evaluate((element) => [...element.children].map((block) => (block as HTMLElement).innerText.trim()).filter(Boolean).join(', '));
  const line = (words: string) => text.locator('p', { hasText: new RegExp(`^${words}$`, 'u') });
  /** One after the other, but they come here together, as after a while without a connection. */
  const they = (words: string, { before, more, gone, next }: { before?: string; more?: string; gone?: boolean; next?: string }) => theirs.evaluate((element, { words, before, more, gone, next }) => {
    const { view, schema } = (element as HTMLElement & { editor: Editor }).editor;
    const { doc: shared } = (view.state as unknown as Record<string, { doc: { transact: (work: () => void) => void } }>)['y-sync$']!;
    const at = (words: string) => { let found = -1; view.state.doc.forEach((node, pos) => { if (node.textContent === words) found = pos; }); return found; };
    const write = (words: string, more: string) => view.dispatch(view.state.tr.insertText(more, at(words) + 1 + words.length));
    shared.transact(() => {
      if (more) write(words, more);
      if (before) view.dispatch(view.state.tr.insert(at(words + (more ?? '')), schema.nodes.paragraph!.create(null, schema.text(before))));
      if (gone) { const pos = at(words); view.dispatch(view.state.tr.delete(pos, pos + view.state.doc.nodeAt(pos)!.nodeSize)); }
      if (next) write(next, '?');
    });
  }, { words, before, more, gone, next });
  const take = async (words: string) => {
    const box = (await line(words).boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 10);
    await expect.poll(async () => { const grip = await page.locator('.ed-grip').boundingBox(); return grip && Math.abs(grip.y + grip.height / 2 - box.y - box.height / 2); }).toBeLessThan(6);
    await page.locator('.ed-grip').hover();
  };
  const carry = async (words: string, onto: string) => {
    await take(words);
    await page.mouse.down();
    const to = (await line(onto).boundingBox())!;
    await page.mouse.move(to.x, to.y + 4, { steps: 8 });
    await expect(page.locator('.ed-aim[data-on]')).toHaveCount(1);
  };
  // One like it comes before it while it is written in.
  await carry('Three', 'One');
  await they('Three', { more: '!', before: 'New' });
  await expect.poll(kinds).toBe('One, Two, New, Three!, Four');
  await expect(page.locator('.ed-carried')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(kinds).toBe('Three!, One, Two, New, Four');
  // It goes while the one after it is written in: nothing is left in the hand.
  await carry('Two', 'One');
  await they('Two', { gone: true, next: 'New' });
  await expect.poll(kinds).toBe('Three!, One, New?, Four');
  await expect(page.locator('.ed-carried')).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(kinds).toBe('Three!, One, New?, Four');
  // What the menu says is done to the block it was asked of.
  await take('One');
  await page.locator('.ed-grip').click();
  await they('One', { more: '!', before: 'Newer' });
  await expect.poll(kinds).toBe('Three!, Newer, One!, New?, Four');
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect.poll(kinds).toBe('Three!, Newer, New?, Four');
  await take('Newer');
  await page.locator('.ed-grip').click();
  await they('Newer', { gone: true });
  await expect.poll(kinds).toBe('Three!, New?, Four');
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(await kinds()).toBe('Three!, New?, Four');

  // Done in a single step, it cannot be told which of them it was, and nothing is moved or taken away.
  const inOne = (step: 'write in it and put one before it' | 'take it out and write in the next' | 'write in a film and put one before it') => theirs.evaluate((element, step) => {
    const { view, schema } = (element as HTMLElement & { editor: Editor }).editor;
    const { tr } = view.state;
    const at = (words: string) => { let found = -1; tr.doc.forEach((node, pos) => { if (node.textContent === words) found = pos; }); return found; };
    if (step === 'write in it and put one before it') {
      tr.insertText('!', at('New?') + 5);
      tr.insert(at('New?!'), schema.nodes.paragraph!.create(null, schema.text('Last')));
    } else if (step === 'take it out and write in the next') {
      tr.insertText('?', at('Four') + 5);
      tr.delete(at('New?!'), at('New?!') + 7);
    } else {
      let film = -1;
      tr.doc.forEach((node, pos) => { if (node.type.name === 'video') film = pos; });
      tr.setNodeMarkup(film, null, { ...tr.doc.nodeAt(film)!.attrs, w: 640, h: 360 });
      tr.insert(film, schema.nodes.video!.create({ src: '/media/other.mp4' }));
    }
    view.dispatch(tr);
  }, step);
  await carry('New\\?', 'Three!');
  await inOne('write in it and put one before it');
  await expect.poll(kinds).toBe('Three!, Last, New?!, Four');
  await expect(page.locator('.ed-carried')).toHaveCount(0);
  await page.mouse.up();
  await carry('New\\?!', 'Three!');
  await inOne('take it out and write in the next');
  await expect.poll(kinds).toBe('Three!, Last, Four?');
  await expect(page.locator('.ed-carried')).toHaveCount(0);
  await page.mouse.up();
  expect(await kinds()).toBe('Three!, Last, Four?');
  // The same with what has no words in it, from its menu.
  await text.evaluate((element) => {
    const { view, schema } = (element as HTMLElement & { editor: Editor }).editor;
    view.dispatch(view.state.tr.insert(0, schema.nodes.video!.create({ src: '/media/one.mp4' })));
  });
  const films = () => text.evaluate((element) => {
    const all: string[] = [];
    (element as HTMLElement & { editor: Editor }).editor.state.doc.forEach((node) => { if (node.type.name === 'video') all.push(node.attrs.src as string); });
    return all.join(', ');
  });
  await expect(theirs.locator('.ed-video')).toHaveCount(1);
  await text.locator('.ed-video').hover({ position: { x: 20, y: 10 } });
  await page.locator('.ed-grip').click();
  await inOne('write in a film and put one before it');
  await expect.poll(films).toBe('/media/other.mp4, /media/one.mp4');
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect(await films()).toBe('/media/other.mp4, /media/one.mp4');
});

test('what is carried is as wide as it is in what holds it, and what plays in it is not fetched anew', async ({ inside: page }) => {
  await readBefore(page, 'demo-trip');
  await page.goto('/p/demo-trip');
  const text = textOf(page);
  const carried = page.locator('.ed-carried');
  await text.locator('.ed-figure').first().waitFor();
  await text.evaluate((element) => {
    const { editor } = element as HTMLElement & { editor: Editor };
    let picture: JSONContent = {};
    editor.state.doc.descendants((node) => { if (node.type.name === 'figure') picture = node.toJSON() as JSONContent; });
    editor.commands.insertContentAt(0, { type: 'blockquote', content: [picture, { type: 'paragraph', content: [{ type: 'text', text: 'Under it' }] }] });
  });
  const picture = text.locator('blockquote .ed-figure img');
  await picture.scrollIntoViewIfNeeded();
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBeGreaterThan(0);
  const at = (await picture.boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + 60];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 20, { steps: 4 });
  // It is drawn a little ahead of a hand that is on its way. What stands above the text goes when the title is left, and the text with it.
  await expect.poll(async () => { const [now, was] = [(await carried.locator('img').boundingBox())!, (await picture.boundingBox())!]; return [now.x - was.x, now.y - was.y, now.width - was.width].map(Math.round); }).toEqual([20, 17, 0]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(carried).toHaveCount(0);

  const sound = text.locator('.ed-audio').first();
  await sound.scrollIntoViewIfNeeded();
  await expect(sound.locator('audio')).toHaveAttribute('src', /./u);
  const box = (await sound.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 14);
  await expect.poll(async () => { const at = await page.locator('.ed-grip').boundingBox(); return at && at.y + at.height > box.y && at.y < box.y + box.height; }).toBe(true);
  await page.locator('.ed-grip').hover();
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 40, { steps: 4 });
  await expect(carried.locator('.ed-audio')).toHaveCount(1);
  await expect(carried.locator('[src]:is(audio, video)')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(carried).toHaveCount(0);

  // A film held upright stands in the middle of the line, also while it is carried.
  await text.evaluate((element) => {
    const { editor } = element as HTMLElement & { editor: Editor };
    editor.state.doc.descendants((node, pos) => { if (node.type.name === 'video') editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, null, { ...node.attrs, w: 360, h: 640 })); });
  });
  const film = text.locator('.ed-video video').first();
  await expect(film).toHaveAttribute('data-tall');
  await film.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect.poll(() => film.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(1);
  const tall = (await film.boundingBox())!;
  await page.mouse.move(tall.x + 20, Math.max(tall.y + 14, 120));
  await expect.poll(async () => { const grip = await page.locator('.ed-grip').boundingBox(); return grip && grip.y + grip.height > tall.y && grip.y < tall.y + 60; }).toBe(true);
  await page.locator('.ed-grip').hover();
  const from = (await page.locator('.ed-grip').boundingBox())!;
  const [left, top] = [from.x + from.width / 2, from.y + from.height / 2];
  await page.mouse.down();
  await page.mouse.move(left + 30, top + 10, { steps: 4 });
  await expect.poll(async () => { const [now, was] = [(await carried.locator('canvas').boundingBox())!, (await film.boundingBox())!]; return [now.x - was.x, now.width - was.width].map(Math.round); }).toEqual([30, 0]);
  await page.keyboard.press('Escape');
  await page.mouse.up();
});

test('Escape closes the panel that published a post, though its button is gone', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).waitFor();
  await page.keyboard.type('By hand');
  await page.keyboard.press('Enter');
  await page.keyboard.type('No mouse was used.');
  await page.locator('.head').getByRole('button', { name: 'Publish', exact: true }).focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Publish' });
  await panel.getByRole('button', { name: 'Publish', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('a whole text pasted into the title of an empty post goes where it belongs', async ({ inside: page }) => {
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  const paste = async (words: string, html = '') => {
    await page.getByRole('button', { name: 'New post' }).first().click();
    await expect(title).toHaveValue('');
    await expect(textOf(page)).toHaveText('');
    await title.evaluate((at, [plain, rich]) => {
      const data = new DataTransfer();
      data.setData('text/plain', plain!);
      if (rich) data.setData('text/html', rich);
      // Firefox takes no data from whoever makes such an event.
      at.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
    }, [words, html]);
  };
  await paste('# Rain\n\nIt **rains**.\n\n- one\n- two\n');
  await expect(title).toHaveValue('Rain');
  await expect(textOf(page).locator('strong')).toHaveText('rains');
  await expect(textOf(page).locator('li')).toHaveCount(2);
  await paste('Rain\n\nIt rains.', '<h1>Rain</h1><p>It <em>rains</em>.</p>');
  await expect(title).toHaveValue('Rain');
  await expect(textOf(page).locator('em')).toHaveText('rains');
  await expect(textOf(page).locator('h2')).toHaveCount(0);
});

test('all of the bar over a selection is within a phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.request.post('/api/demo', { headers: { origin: new URL(baseURL!).origin }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } });
  await page.goto('/p/demo-invite');
  await textOf(page).getByText('Saturday, 15 May 2027').dblclick({ position: { x: 170, y: 12 } });
  const bar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(bar.getByRole('button', { name: 'Comment' })).toBeInViewport({ ratio: 1 });
  await expect(bar.getByRole('button', { name: 'Text style' })).toBeInViewport({ ratio: 1 });
  await context.close();
});

test('every kind of content opens', async ({ inside: page }) => {
  await page.goto('/published');
  await page.getByRole('main').getByRole('link', { name: 'Two Days in the Hills' }).first().click();
  await expect(textOf(page)).not.toBeEmpty();
  await expect(textOf(page).locator('table').first()).toBeAttached();
});

test('what is not filled in yet stays as it is when somebody opens the text, and a new one asks at once', async ({ inside: page }) => {
  await page.goto('/p/demo-letter');
  const film = page.getByRole('textbox', { name: 'Paste a video address' });
  const insert = async () => {
    await textOf(page).locator('p').first().click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/video');
    await page.keyboard.press('Enter');
  };
  await insert();
  await expect(film).toBeFocused();
  await expect(page.locator('.head')).toContainText('Saved');
  // As on a slow machine: the caret is back beside it before it has looked where the caret is.
  await page.addInitScript(() => { const real = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (run) => window.setTimeout(() => real(run), 150); });
  await page.reload();
  await expect(film).toBeVisible();
  await page.waitForTimeout(800);
  await expect(film).toHaveCount(1);
  await expect(film).not.toBeFocused();
  await insert();
  await expect(film).toHaveCount(2);
  await expect(film.first()).toBeFocused();
});

test('a text that is still on its way does not look like an empty one', async ({ page, baseURL }) => {
  await page.request.post('/api/demo', { headers: { origin: new URL(baseURL!).origin }, data: { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'en' } });
  // The texts come in frames of bytes, and all else in words.
  let come = () => { /* once there is something to let through */ };
  const late = new Promise<void>((done) => { come = done; });
  await page.routeWebSocket(/./u, (line) => {
    const server = line.connectToServer();
    line.onMessage((said) => server.send(said));
    server.onMessage((said) => { if (typeof said === 'string') line.send(said); else void late.then(() => line.send(said)); });
  });
  await page.goto('/p/demo-letter');
  const article = page.getByRole('main').locator('article').first();
  const coming = article.getByRole('status', { name: 'Downloading' });
  await expect(coming).toBeVisible();
  await expect(textOf(page)).toHaveCount(0);
  await expect(page.locator('.length')).toHaveCount(0);
  await expect(article.getByRole('button', { name: 'Template' })).toHaveCount(0);
  await page.context().setOffline(true);
  await expect(article.getByText('Offline, not available')).toBeVisible();
  await page.context().setOffline(false);
  await expect(coming).toBeVisible();
  come();
  await expect(textOf(page)).toContainText('Flat 402');
  await expect(coming).toHaveCount(0);
  await expect(page.locator('.length')).toHaveText('311 words');
});

test('the count follows the selection and returns to the whole text', async ({ inside: page }) => {
  await page.goto('/p/demo-letter');
  const text = textOf(page);
  const count = page.locator('.length');
  await expect(count).toHaveText('311 words');
  await text.click();
  await text.evaluate((el) => {
    const { editor } = el as unknown as { editor: Editor };
    editor.commands.setContent('<p>你好 <strong>hello</strong></p><p>世界 again</p>');
  });
  await expect(count).toHaveText('6 words');
  await text.evaluate((el) => {
    const lines = el.querySelectorAll('p');
    getSelection()!.setBaseAndExtent(lines[1]!.firstChild!, 2, lines[0]!.firstChild!, 1);
  });
  await expect(count).toHaveText('4 words');
  await text.evaluate((el) => getSelection()!.selectAllChildren(el.querySelector('strong')!));
  await expect(count).toHaveText('1 word');
  await page.keyboard.press("ControlOrMeta+'");
  await expect(sourceOf(page)).toBeFocused();
  await expect(count).toHaveText('1 word');
  await page.keyboard.press("ControlOrMeta+'");
  await expect(text).toBeFocused();
  await expect(count).toHaveText('1 word');
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('6 words');
});

test('of two blocks alike, the one just put in asks, in a text that was opened again too', async ({ inside: page }) => {
  await page.goto('/p/demo-letter');
  await expect(textOf(page)).toContainText('Flat 402');
  // Left empty by hand it would be gone, so it is put in as somebody else would.
  await textOf(page).evaluate((text) => {
    const { view, schema } = (text as unknown as { editor: Editor }).editor;
    const { paragraph, video } = schema.nodes;
    view.dispatch(view.state.tr.insert(0, [paragraph!.create(), video!.createAndFill()!, paragraph!.create()]));
  });
  await expect(page.locator('.head')).toContainText('Saved');
  await page.reload();
  const film = page.getByRole('textbox', { name: 'Paste a video address' });
  await expect(film).toBeVisible();
  await expect(textOf(page)).toContainText('Flat 402');
  await textOf(page).locator('p').first().click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('/video');
  await page.keyboard.press('Enter');
  await expect(film).toHaveCount(2);
  await expect(film.first()).toBeFocused();
});

test('every page of the settings opens', async ({ inside: page }) => {
  for (const section of SECTIONS) {
    await page.goto(`/settings/${section}`);
    await expect(page.locator('.sets h1, .sets h2').first()).toBeVisible();
  }
});

test.describe('with a site that draws a block in a frame', () => {
  test.use({ serviceWorkers: 'block' });

  test.beforeEach(async ({ inside: page }) => {
    await page.route('**/api/me', async (route) => {
      const answer = await route.fetch();
      const library = await answer.json() as object;
      await route.fulfill({ response: answer, json: { ...library, previews: true, directives: { entry: { kind: 'block', attributes: { id: { required: true } } } } } });
    });
  });

  for (const [kind, html] of [
    ['growth', '<div style="min-height:100vh">Card</div><footer style="height:24px">Footer</footer>'],
    ['oscillation', '<style>div{height:260px}@media(min-height:200px){div{height:140px}}</style><div>Card</div>'],
  ] as const) test(`the frame settles after ${kind} and still follows later content`, async ({ inside: page }) => {
    await page.route('**/api/piece', (route) => route.fulfill({ json: { html } }));
    await page.evaluate(() => localStorage.removeItem('library'));
    await page.goto('/p/demo-letter');
    await expect(textOf(page)).toContainText('Flat 402');
    await textOf(page).evaluate((text) => {
      const { view, schema } = (text as unknown as { editor: Editor }).editor;
      view.dispatch(view.state.tr.insert(0, schema.nodes.paragraph!.create(null, schema.text('[!entry id=1]'))));
    });
    const frame = page.locator('.ed-piece iframe');
    await expect(page.locator('.ed-piece').first()).toHaveAttribute('data-state', 'shown');
    const heights = await frame.evaluate(async (element) => {
      const seen = [];
      for (let i = 0; i < 24; i++) {
        await new Promise(requestAnimationFrame);
        seen.push(element.getBoundingClientRect().height);
      }
      return seen;
    });
    expect(new Set(heights.slice(-8)).size).toBe(1);
    // A continuous resize that ends on a new height must leave room for all of it.
    await frame.evaluate(async (element) => {
      const body = (element as HTMLIFrameElement).contentDocument!.body;
      const box = body.ownerDocument.createElement('section');
      body.replaceChildren(box);
      for (let height = 320; height <= 333; height++) {
        await new Promise(requestAnimationFrame);
        box.style.height = `${height}px`;
      }
    });
    await expect(frame).toHaveCSS('height', '333px');
  });

  test('the frame is as high as the page in it says, in a text that was opened again too', async ({ inside: page }) => {
    await page.route('**/api/piece', (route) => route.fulfill({ json: { frame: 'https://site.example/entry' } }));
    await page.route('https://site.example/entry', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>One entry</p><script>parent.postMessage({ height: 128 }, "*")</script>' }));
    // The app goes on with the library it has kept, and asks for the new one beside that.
    await page.evaluate(() => localStorage.removeItem('library'));
    await page.goto('/p/demo-letter');
    await expect(textOf(page)).toContainText('Flat 402');
    await textOf(page).evaluate((text) => {
      const { view, schema } = (text as unknown as { editor: Editor }).editor;
      view.dispatch(view.state.tr.insert(0, schema.nodes.paragraph!.create(null, schema.text('[!entry id=1]'))));
    });
    const frame = page.locator('.ed-piece iframe');
    await expect(frame).toHaveCSS('height', '128px');
    await expect(page.locator('.head')).toContainText('Saved');
    // Without the height this browser has kept by now.
    await page.evaluate(() => caches.delete('pieces'));
    await page.reload();
    await expect(frame).toHaveCSS('height', '128px');
  });

  test('when the site makes nothing of it, its reason stands under what was written, until that is right', async ({ inside: page }) => {
    await page.route('**/api/piece', (route) => route.fulfill({ json: route.request().postData()!.includes('id=1') ? { html: '<style>p { margin: 0 }</style><div></div>', problem: 'No entry 1' } : { html: '<p>One entry</p>' } }));
    await page.evaluate(() => localStorage.removeItem('library'));
    await page.goto('/p/demo-letter');
    await expect(textOf(page)).toContainText('Flat 402');
    const write = (words: string, over: boolean) => textOf(page).evaluate((text, [said, instead]) => {
      const { view, schema } = (text as unknown as { editor: Editor }).editor;
      view.dispatch(view.state.tr.replaceWith(0, instead ? view.state.doc.firstChild!.nodeSize : 0, schema.nodes.paragraph!.create(null, schema.text(said))));
    }, [words, over] as const);
    await write('[!entry id=1]', false);
    const piece = page.locator('.ed-piece').first();
    await expect(piece.getByText('No entry 1')).toBeInViewport();
    await expect(piece).toHaveCSS('height', '18px');
    await expect(textOf(page).locator('.ed-source').first()).toHaveCSS('opacity', '1');
    await write('[!entry id=2]', true);
    await expect(piece).toHaveAttribute('data-state', 'shown');
    await expect(piece).not.toContainText('No entry');
    await expect(textOf(page).locator('.ed-source').first()).toHaveCSS('opacity', '0');
  });
});

test.describe('with a picture that is answered here', () => {
  // In WebKit what a page asks for while a service worker is there never comes by the `route` of a test.
  test.use({ serviceWorkers: 'block' });

  test('the tab of a site with an icon of its own is told from that site by the ring in its corner', async ({ inside: page }) => {
    // To be without a net is not to have this line either: Firefox speaks of an error, and WebKit goes on with it.
    let isCut = false;
    await page.routeWebSocket('**/sync', (line) => { if (isCut) void line.close(); else line.connectToServer(); });
    await page.goto('/settings/sites');
    const icon = page.locator('link[rel="icon"]');
    await expect(icon).toHaveAttribute('href', '/icon.svg');
    // The demo takes no files, so the answer is given here: a picture that is there.
    await page.route('**/api/media', (route) => route.fulfill({ json: { url: '/icon-180.png' } }));
    const choosing = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    await (await choosing).setFiles('public/icon-180.png');
    await expect(icon).toHaveAttribute('href', /^data:image\/png/u);
    const at = (...spots: [number, number][]) => icon.evaluate(async (link: HTMLLinkElement, spots) => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
      const pen = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }).getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return spots.map(([x, y]) => [...pen.getImageData(x, y, 1, 1).data].join());
    }, spots);
    // The icon, the ring's heavy side, and the empty well in it.
    expect(await at([8, 8], [48, 61], [49, 45])).toEqual(['247,246,244,255', '38,37,35,255', '0,0,0,0']);
    // Without a net all of it fades, and the ring stays one.
    isCut = true;
    await page.context().setOffline(true);
    await expect.poll(async () => (await at([8, 8]))[0]).toMatch(/,102$/u);
    expect((await at([49, 45]))[0]).toBe('0,0,0,0');
    isCut = false;
    await page.context().setOffline(false);
    await expect.poll(async () => (await at([8, 8]))[0]).toMatch(/,255$/u);
    // It takes the accent, made dark enough for a light tab, and goes when it is not wanted.
    await page.goto('/settings/look');
    await page.getByRole('button', { name: 'Indigo' }).click();
    await expect.poll(async () => { const [r, , b] = (await at([48, 61]))[0]!.split(',').map(Number); return b! - r! > 60; }).toBe(true);
    await page.getByRole('switch', { name: 'Tab badge' }).click();
    await expect(icon).toHaveAttribute('href', '/icon-180.png');
    await page.goto('/settings/sites');
    await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
    await expect(icon).toHaveAttribute('href', '/icon.svg');
  });
});

test('what takes the room is told by space and by post, and a large picture gets smaller', async ({ inside: page }) => {
  await page.goto('/settings/data');
  const pictures = page.locator('.set-row', { hasText: 'Large pictures' });
  await pictures.getByRole('button', { name: 'Compress' }).click();
  await sayYes(page, 'Compress');
  await expect(page.getByText(/^Freed /u)).toBeVisible();
  await expect(pictures).toHaveCount(0);
  const space = page.locator('.use-room').first();
  await space.getByRole('button').first().click();
  const post = space.getByRole('link').first();
  const title = await post.locator('b').innerText();
  await post.click();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue(title);
});

test('every list opens', async ({ inside: page }) => {
  for (const at of ['/waiting', '/drafts', '/deferred', '/published', '/archived', '/tags', '/templates', '/trash', '/s/demo-notes']) {
    await page.goto(at);
    await expect(page.getByRole('main')).not.toBeEmpty();
  }
});

test('a post is shared with somebody by name, and by link with a code', async ({ inside: page, browser }) => {
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Share' }).click();
  const panel = page.getByRole('dialog', { name: 'Share' });
  const who = panel.getByRole('textbox', { name: 'Name or email' });
  // The rest of the question comes with a name to ask it about.
  await expect(panel.getByRole('button', { name: 'Invite' })).toHaveCount(0);
  await who.fill('Lin');
  await panel.getByRole('button', { name: 'Permission' }).click();
  await page.getByRole('menuitemradio', { name: 'Comment' }).click();
  await panel.getByRole('button', { name: 'Invite' }).click();
  await expect(panel.getByText('Send this link to Lin')).toBeInViewport();
  await expect(panel.getByRole('button', { name: 'Lin Comment' })).toBeVisible();
  await expect(who).toHaveValue('');

  // The link is there before it opens to anybody, and stays the same whatever it is for.
  const copiedLink = async () => { await panel.getByRole('button', { name: 'Copy link', exact: true }).click(); return copied(page); };
  const link = panel.getByRole('button', { name: /^Anyone with the link/u });
  await expect(link).toHaveAccessibleName('Anyone with the link Needs approval');
  const code = panel.getByRole('switch', { name: 'Access code' });
  await expect(code).toHaveCount(0);
  await letCopy(page);
  // The button says so itself, as wide as before, and is what it was after a moment.
  const copies = panel.getByRole('button', { name: 'Copy link', exact: true });
  const seen = (words: string) => expect(copies.getByText(words, { exact: true }));
  const wide = (await copies.boundingBox())!.width;
  await seen('Copied').toHaveCSS('opacity', '0');
  const first = await copiedLink();
  expect(first).toContain('/n/');
  await seen('Copied').toHaveCSS('opacity', '1');
  await seen('Copy link').toHaveCSS('opacity', '0');
  await expect(panel.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  expect((await copies.boundingBox())!.width).toBe(wide);
  await seen('Copied').toHaveCSS('opacity', '0');
  await seen('Copy link').toHaveCSS('opacity', '1');
  for (const level of ['Read', 'Edit', 'Needs approval', 'Comment']) {
    await link.click();
    await page.getByRole('menuitemradio', { name: level }).click();
    await expect(link).toHaveAccessibleName(`Anyone with the link ${level}`);
    expect(await copiedLink()).toBe(first);
  }
  await code.click();
  await expect(code).toBeChecked();
  const copyCode = panel.getByRole('button', { name: 'Copy Access code' });
  const said = (await copyCode.locator('.copy-words > span').first().textContent())!;
  await page.evaluate(() => { Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: () => Promise.reject(new Error('Denied')) }); });
  await copyCode.click();
  await expect(panel.getByRole('status').filter({ hasText: 'Failed, try again' })).toHaveCount(1);
  await expect(copyCode.locator('.icon')).toBeVisible();
  await page.evaluate(() => { Reflect.deleteProperty(navigator.clipboard, 'writeText'); });

  // Somebody else types it, and the last letter opens the page.
  const guest = await (await browser.newContext({ locale: 'en-US' })).newPage();
  await guest.goto(first);
  const field = guest.getByRole('textbox', { name: 'Enter the access code' });
  await expect(field).toBeFocused();
  await guest.keyboard.type('22 2222');
  await expect(guest.getByRole('alert')).toHaveText('Wrong access code');
  await expect(field).toHaveValue('');
  await guest.keyboard.type(said.toUpperCase());
  await expect(guest.locator('.guest .title')).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Ask to edit' })).toBeVisible();

  await panel.getByRole('button', { name: 'Reset link' }).click();
  await page.getByRole('dialog', { name: 'Reset the link?' }).getByRole('button', { name: 'Reset link' }).click();
  await page.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect.poll(() => copied(page)).not.toBe(first);
  await guest.goto(first);
  await expect(guest.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await guest.context().close();
});

for (const [on, device] of [['a phone', { viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true }], ['a computer', {}]] as const) test.describe(`shared, on ${on}`, () => {
  test.skip(({ browserName }) => browserName === 'firefox' && 'isMobile' in device, 'Firefox does not pretend to be a phone');
  test.use(device);
  test('who asks to join stands under the owner, as everybody does, and stays there once let in', async ({ inside: page }) => {
    // The demo lets nobody ask, so what the server says of them is said here.
    const knock = (id: string, name: string, at: string) => ({ id, place: 'demo-start', name, avatar: '/face/7.svg', at });
    const [lou, long] = [knock('knock-1', 'lou', '2026-01-02T00:00:00Z'), knock('knock-2', 'Alexandria Montgomery-Featherstonehaugh', '2026-01-03T00:00:00Z')];
    let say = (_: unknown[]): void => undefined;
    await page.routeWebSocket(/\/sync/u, (line) => {
      const server = line.connectToServer();
      say = (knocks) => line.send(JSON.stringify({ type: 'knocks', knocks }));
      server.onMessage((message) => { if (typeof message !== 'string' || !message.startsWith('{"type":"knocks"')) line.send(message); });
    });
    const person = { id: 'p_3f0c2a7e-51d4-4b86-9e13-7a2b6c8d9e10', name: 'lou', email: '', may: 'read', without: [], spaces: [], places: { 'demo-start': { may: 'write' } }, agents: false, createdAt: new Date().toISOString(), seenAt: null, waits: Number.MAX_SAFE_INTEGER };
    let isIn = false;
    await page.route('**/api/people', async (route) => {
      const answer = await route.fetch(), said = await answer.json() as { people: unknown[] };
      await route.fulfill({ response: answer, json: { ...said, people: [...said.people, ...(isIn ? [person] : [])] } });
    });
    await page.route('**/api/knocks/knock-1/yes', async (route) => {
      isIn = true;
      // They no longer wait before the answer is here.
      say([long]);
      await page.waitForTimeout(300);
      await route.fulfill({ json: { person } });
    });
    await page.goto('/p/demo-start');
    await expect(textOf(page)).not.toBeEmpty();
    await page.locator('.head').getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Share' }).click();
    const panel = page.getByRole('dialog', { name: 'Share' }), rows = panel.locator('.lend-people > li');
    await expect(rows.first()).toContainText('Owner');
    say([lou, long]);
    await expect(rows.nth(1)).toContainText('lou');
    await expect(rows.nth(2)).toContainText('Alexandria');
    const looks = () => panel.evaluate((all) => {
      const boxOf = (one: Element) => one.getBoundingClientRect();
      const field = boxOf(all.querySelector('.lend-ask')!), list = [...all.querySelectorAll('.lend-people > li')];
      return {
        isUnderField: list.every((row) => boxOf(row).top >= field.bottom),
        // One size for all that is said in the rows, and one place where names begin.
        sizes: new Set([...all.querySelectorAll('.lend-one :is(.lend-name, .lend-name *, .lend-may, .lend-fixed, .button-plain)')].filter((one) => one.textContent).map((one) => getComputedStyle(one).fontSize)).size,
        names: new Set(list.map((row) => Math.round(boxOf(row.querySelector('.lend-name')!).left))).size,
        // No name is squeezed out by what can be done.
        isRead: list.every((row) => boxOf(row.querySelector('.lend-name')!).width >= 72),
        isWithin: all.scrollWidth <= all.clientWidth,
      };
    });
    const whole = { isUnderField: true, sizes: 1, names: 1, isRead: true, isWithin: true };
    expect(await looks()).toEqual(whole);

    await page.evaluate(() => {
      const seen = new Set<string>();
      Object.assign(window, { seen });
      const look = () => { const list = [...document.querySelectorAll('.lend-people > li')]; seen.add(`${list.findIndex((row) => row.textContent?.includes('lou'))} of ${list.length}`); requestAnimationFrame(look); };
      look();
    });
    const many = await rows.count();
    // Approval updates the list immediately, then refreshes it from the server.
    const refreshed = page.waitForResponse((response) => isIn && new URL(response.url()).pathname === '/api/people');
    await rows.nth(1).getByRole('button', { name: 'Approve' }).click();
    expect((await refreshed).ok()).toBe(true);
    await expect(panel.getByRole('button', { name: 'lou Edit' })).toBeInViewport();
    await expect(panel.getByRole('button', { name: 'Approve' })).toHaveCount(1);
    // Those who still wait come before those who are in.
    await expect(rows.nth(2)).toContainText('Not here yet');
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual([`1 of ${many}`, `2 of ${many}`]);
    expect(await looks()).toEqual(whole);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });
});

test('what stands beside a post opens', async ({ inside: page }) => {
  const head = page.locator('.head');
  // What is done with a text once is under More, and what stays beside it while it is written is in one panel.
  await page.goto('/p/demo-start');
  await expect(textOf(page)).not.toBeEmpty();
  await head.getByRole('button', { name: 'More' }).click();
  for (const name of ['Status', 'Defer', 'Move to', 'Speech', 'Comments']) await expect(page.getByRole('menuitem', { name })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Share' }).click();
  await expect(page.getByRole('dialog', { name: 'Share' })).toBeVisible();
  await page.keyboard.press('Escape');
  await head.getByRole('button', { name: 'Show side panel' }).click();
  const tabs = page.getByRole('group', { name: 'Side panel' });
  for (const name of ['Speech', 'Properties']) {
    await tabs.getByRole('button', { name }).click();
    await expect(page.getByRole('complementary', { name })).toBeVisible();
    await expect(tabs.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  }
  // It opens again where it was, and while a page is looked at it is out of the way.
  await tabs.getByRole('button', { name: 'Speech' }).click();
  await head.getByRole('button', { name: 'Hide side panel' }).click();
  await expect(tabs).toBeHidden();
  await head.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('iframe[data-state=shown]')).toBeVisible();
  await head.getByRole('button', { name: 'Show side panel' }).click();
  await expect(page.getByRole('complementary', { name: 'Speech' })).toBeVisible();
});

test('of its address only the last part of a post can be typed, and another site is asked for by itself', async ({ inside: page }) => {
  await page.goto('/p/demo-start');
  await page.locator('.head').getByRole('button', { name: 'Show side panel' }).click();
  const panel = page.getByRole('complementary', { name: 'Properties' });
  const address = panel.getByRole('textbox', { name: 'Address', exact: true });
  await expect(panel.locator('[data-field="slug"] .line-prefix')).toHaveText(/^\/read\/$/u);
  await panel.getByRole('button', { name: 'Search and sharing' }).click();
  const field = panel.locator('[data-field="canonical"]');
  const own = field.getByRole('textbox', { name: 'Canonical address' });
  await expect(field.locator('.line-prefix')).toHaveText(/^localhost:\d+\/read\/$/u);
  // However long that is, it does not make the panel wider than it is.
  expect(await panel.evaluate((element) => [element, ...element.querySelectorAll('.panel-in, .panel-in *')].filter(({ scrollWidth, clientWidth, tagName }) => tagName !== 'INPUT' && clientWidth > 0 && scrollWidth > clientWidth + 20).length)).toBe(0);
  // A whole address that is pasted gives its last part, and both places show the same one.
  await own.fill('https://example.com/some-rain/');
  await own.press('Enter');
  await expect(own).toHaveValue('some-rain');
  await expect(address).toHaveValue('some-rain');

  const elsewhere = field.getByRole('button', { name: 'First on another site' });
  const first = field.getByRole('textbox', { name: 'First published at' });
  await elsewhere.click();
  await expect(first).toBeFocused();
  // One on the same site is no other site.
  await first.fill(`${new URL(page.url()).origin}/some-rain`);
  await first.press('Enter');
  await expect(own).toHaveValue('some-rain');
  await elsewhere.click();
  await first.fill('https://other.example/rain');
  await first.press('Enter');
  await expect(first).toHaveValue('https://other.example/rain');
  await field.getByRole('button', { name: 'Remove' }).click();
  await expect(own).toHaveValue('some-rain');
});

/** In place of the service that draws share images, which no test asks. */
const drawCards = (page: Page) => page.context().route('https://og.tuuhub.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"/>' }));

test('the share card in the properties is the picture that goes out, drawn as the site and the post say', async ({ inside: page }) => {
  await drawCards(page);
  const picture = page.locator('.share-image img');
  const drawn = /og\.tuuhub\.com/u;
  const sent = async () => new URL((await picture.getAttribute('src'))!, page.url());
  const over = page.getByRole('switch', { name: 'Title on cover' });
  await page.goto('/p/demo-trip');
  await page.locator('.head').getByRole('button', { name: 'Show side panel' }).click();
  await page.getByRole('complementary', { name: 'Properties' }).getByRole('button', { name: 'Search and sharing' }).click();
  await expect(page.getByRole('button', { name: 'Change cover' })).toBeVisible();
  // The cover as it is, until this post asks for more.
  await expect(picture).not.toHaveAttribute('src', drawn);
  const cover = (await sent()).pathname;
  await over.click();
  await expect(picture).toHaveAttribute('src', drawn);
  expect(new URL((await sent()).searchParams.get('image')!).pathname).toBe(cover);
  expect((await sent()).searchParams.get('author')).toBeTruthy();
  await over.click();
  await expect(picture).not.toHaveAttribute('src', drawn);

  await page.goto('/settings/sites');
  // All looks are there, not only those that have room beside each other.
  const looks = page.getByRole('group', { name: 'Share image look' });
  const seen = 3;
  await expect(looks.locator('[aria-pressed]')).toHaveCount(seen);
  const rest = Number(await looks.getByRole('button', { name: 'All looks' }).locator('b').textContent());
  await looks.getByRole('button', { name: 'All looks' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share image look' });
  await expect(dialog.locator('.looks > button')).toHaveCount(CARD_THEMES.length);
  expect(seen + rest).toBe(CARD_THEMES.length);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await over.click();
  await page.getByRole('button', { name: 'On the image' }).click();
  await page.getByRole('switch', { name: 'Author', exact: true }).click();
  await page.goto('/p/demo-trip');
  // The post said nothing of its own any more, so it goes by its site.
  await expect(picture).toHaveAttribute('src', drawn);
  await expect(over).toBeChecked();
  expect((await sent()).searchParams.get('author')).toBe('');
});

test('the name of a text in the line above stands over the middle of the text, whatever is open beside it', async ({ inside: page }) => {
  const head = page.locator('.head');
  const name = head.locator('.head-now');
  await page.locator('.spread').evaluate((element) => element.scrollTo(0, 600));
  await expect(name).toHaveAttribute('data-shown');
  /** How far the letters are from the middle of the text, and from what stands on either side of them. */
  const lies = () => name.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const [letters, text, line] = [range.getBoundingClientRect(), document.querySelector('.column')!.getBoundingClientRect(), element.closest('.head')!];
    const beside = [...line.querySelectorAll('button')].map((button) => button.getBoundingClientRect()).filter(({ width }) => width > 0);
    return { off: Math.abs((letters.left + letters.right) / 2 - (text.left + text.right) / 2), clear: beside.every(({ left, right }) => right <= letters.left || left >= letters.right) };
  });
  const over = async () => { await expect.poll(async () => { const { off, clear } = await lies(); return clear && off <= 1; }).toBe(true); };
  await over();
  await head.getByRole('button', { name: 'Show side panel' }).click();
  await expect(page.locator('.desk')).toHaveAttribute('data-side', 'panel');
  await over();
  // As far as the panel can be drawn out, and with a name that has to be cut.
  await page.evaluate(() => document.documentElement.style.setProperty('--aside', '400px'));
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('A name that is far too long for the line above, whatever else there is in it, and goes on and on');
  await page.locator('.spread').evaluate((element) => element.scrollTo(0, 600));
  await expect(name).toHaveText(/…$/u);
  await over();
  await head.getByRole('button', { name: 'Hide side panel' }).click();
  await over();
});

test('whoever presses Enter to send is shown the keys that do, on the button itself', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  const said = page.locator('.margin .remark', { hasText: 'Say how the ports are given out' });
  const field = said.getByRole('textbox', { name: 'Reply' });
  const button = said.getByRole('button', { name: 'Reply' });
  const wide = async () => (await button.boundingBox())!.width;
  const keys = button.locator('.button-keys');
  await field.fill('One port for each part.');
  const before = await wide();
  await expect(keys).toHaveCSS('opacity', '0');
  // With Shift a new line is what was meant.
  await field.press('Shift+Enter');
  await expect(button).not.toHaveAttribute('data-as-keys');
  await field.press('Backspace');
  await field.press('Enter');
  await expect(keys).toHaveCSS('opacity', '1');
  await expect(button.locator('.button-words')).toHaveCSS('opacity', '0');
  expect(await wide()).toBe(before);
  // They stay as long as the first of them is held, and go by themselves.
  await page.keyboard.down('ControlOrMeta');
  await page.waitForTimeout(3000);
  await expect(button).toHaveAttribute('data-as-keys');
  await page.keyboard.up('ControlOrMeta');
  await expect(button).not.toHaveAttribute('data-as-keys');
  // Who goes on writing on the next line has found out what Enter does.
  await field.pressSequentially('And one to spare.');
  await field.press('Enter');
  await expect(button).not.toHaveAttribute('data-as-keys');
  await field.press('ControlOrMeta+Enter');
  await expect(said).toContainText('And one to spare.');
  await expect(field).toHaveValue('');
});

test('a reply grows when padding leaves less room for its words', async ({ inside: page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = ((...args: [string]) => args[0] !== 'field-sizing' && supports(...args)) as typeof CSS.supports;
  });
  await page.goto('/p/demo-build');
  const reply = page.locator('.margin .remark', { hasText: 'Say how the ports are given out' }).getByRole('textbox', { name: 'Reply' });
  await reply.fill('One port for each part. '.repeat(3));
  await expect.poll(() => reply.evaluate((box) => box.clientHeight)).toBeGreaterThan(30);
  const before = (await reply.boundingBox())!.height;
  await reply.evaluate((box) => { box.parentElement!.style.paddingInline = '25%'; });
  await expect.poll(async () => (await reply.boundingBox())!.height).toBeGreaterThan(before);
});

test('comments stay usable when the margin moves by a fraction of a pixel between measurements', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  const card = page.locator('.margin .remark', { hasText: 'Say how the ports are given out' });
  await expect(card).toBeVisible();
  await page.locator('.margin-in').evaluate((column) => {
    const measure = column.getBoundingClientRect.bind(column);
    let offset = 0;
    column.getBoundingClientRect = () => {
      const box = measure();
      offset = 1 / 64 - offset;
      box.y += offset;
      return box;
    };
  });
  await card.click();
  await expect(card).toHaveAttribute('data-active');
  const reply = card.getByRole('textbox', { name: 'Reply' });
  await reply.fill('One port for each part.');
  await expect(reply).toHaveValue('One port for each part.');
});

test('the margin still makes room for growing comments when the text cannot open', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  await expect(textOf(page)).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem('renewed', String(Date.now()));
    const newer = new BroadcastChannel('inkstone-blocks');
    newer.postMessage(Number.MAX_SAFE_INTEGER);
    newer.close();
  });
  await expect(page.getByText('This page is outdated. Go online and reload')).toBeVisible();
  const column = page.locator('.margin-in');
  const height = () => column.evaluate((element) => element.getBoundingClientRect().height);
  const before = await height();
  await column.locator('.remark').first().evaluate((card) => { card.style.minHeight = `${card.getBoundingClientRect().height + 100}px`; });
  await expect.poll(height).toBeGreaterThan(before);
});

test('what is said about a text stands beside it, and under its words where there is no room', async ({ inside: page }) => {
  const head = page.locator('.head');
  const words = textOf(page).locator('.ed-remark', { hasText: 'they shared a port' });
  const said = page.locator('.margin .remark', { hasText: 'Say how the ports are given out' });
  await page.goto('/p/demo-build');
  // Level with them, with a place to answer in before anybody presses it.
  await expect(said.getByRole('textbox', { name: 'Reply' })).toBeVisible();
  await expect.poll(async () => Math.abs((await said.boundingBox())!.y - (await words.boundingBox())!.y)).toBeLessThan(40);
  // The panel takes the room, and the words are pressed to see it.
  await head.getByRole('button', { name: 'Show side panel' }).click();
  await expect(said).toBeHidden();
  await words.click();
  await expect(said).toBeVisible();
  await expect.poll(async () => { const [card, line] = [(await said.boundingBox())!, (await words.boundingBox())!]; return card.y >= line.y + line.height && card.y < line.y + line.height + 20; }).toBe(true);
  await said.getByRole('textbox', { name: 'Reply' }).fill('One port for each part.');
  await said.getByRole('button', { name: 'Reply' }).click();
  await expect(said).toContainText('One port for each part.');
  await page.keyboard.press('Escape');
  await expect(said).toBeHidden();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeVisible();
  // All of them again, instead of the panel.
  await head.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Comments' }).click();
  await expect(said).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Properties' })).toBeHidden();
});

test('nothing of the text shows through what opens over it', async ({ inside: page }) => {
  /** What lies over an open part, when a sign as high as any may be stands on the whole text. */
  const through = (name: string) => page.locator(name).evaluate((part) => {
    const sign = document.querySelector('.ed')!.appendChild(Object.assign(document.createElement('i'), { className: 'high' }));
    sign.style.cssText = 'position: absolute; z-index: 9; inset: -100px';
    const { left, top, width, height } = part.getBoundingClientRect();
    const over = new Set<string>();
    for (let x = left + 6; x < left + width - 6; x += 8) for (let y = top + 6; y < Math.min(top + height, innerHeight) - 6; y += 8) {
      const on = document.elementFromPoint(x, y);
      if (!on || !part.contains(on)) over.add(on?.className.toString() || String(on?.tagName));
    }
    sign.remove();
    return [...over];
  });
  const signs = page.locator('.ed-insert');
  const text = (await textOf(page).boundingBox())!;
  // The text is there a moment before the editor listens to the pointer.
  await expect(async () => { await page.mouse.move(text.x + 80, text.y + 200, { steps: 2 }); await expect(signs).toBeVisible({ timeout: 1000 }); }).toPass();
  const marks = (await page.locator('.outline-marks').boundingBox())!;
  await page.mouse.move(marks.x + marks.width / 2, marks.y + marks.height / 2, { steps: 2 });
  await expect(page.locator('.outline ul')).toHaveCSS('opacity', '1');
  expect.soft(await through('.outline ul')).toEqual([]);
  // Nor does a line answer to whoever looks for a heading.
  await expect.soft(signs).toBeHidden();

  await page.mouse.move(text.x + 80, text.y + 200, { steps: 2 });
  await signs.getByRole('button', { name: 'Insert here' }).click();
  await expect(page.locator('.hang')).toBeVisible();
  expect.soft(await through('.hang')).toEqual([]);

  // A comment lies over the text where there is no room beside it.
  await page.goto('/p/demo-build');
  await page.locator('.head').getByRole('button', { name: 'Show side panel' }).click();
  await textOf(page).locator('.ed-remark', { hasText: 'they shared a port' }).click();
  await expect(page.locator('.remark[data-active]')).toBeVisible();
  expect(await through('.remark[data-active]')).toEqual([]);
});

test('a yes or a no to what is suggested, and a comment that is done with, go back in one step', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  const cards = page.locator('.margin .remark');
  const change = cards.filter({ hasText: 'worth saying once' });
  const comment = cards.filter({ hasText: 'Say how the ports are given out' });
  const come = textOf(page).locator('.ed-come', { hasText: 'took half of the time' });
  const words = textOf(page).getByText('It was the install', { exact: false });
  const note = page.locator('.said .note:not([data-leaving])');
  const all = async () => { await expect(cards).toHaveCount(3); await expect(come).toBeVisible(); await expect(words.first()).toBeVisible(); };
  const taken = async () => { await expect(change).toHaveCount(0); await expect(come).toHaveCount(0); await expect(words).toContainText('It was the install, which took half of the time.'); };
  const inText = () => textOf(page).locator('p').last().click();
  await all();

  // With the keys, wherever the caret is.
  for (const where of [async () => undefined, inText]) {
    await change.getByRole('button', { name: 'Accept' }).click();
    await taken();
    await where();
    await page.keyboard.press('ControlOrMeta+z');
    await all();
    await expect(note.filter({ hasText: 'Accepted' })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await taken();
    await page.keyboard.press('ControlOrMeta+z');
    await all();
    for (const [button, card] of [['Reject', change], ['Resolve', comment]] as const) {
      await card.getByRole('button', { name: button }).click();
      await expect(cards).toHaveCount(2);
      await where();
      await page.keyboard.press('ControlOrMeta+z');
      await all();
    }
    await page.locator('.margin-top').getByRole('button', { name: 'Accept all' }).click();
    await expect(cards).toHaveCount(1);
    await where();
    await page.keyboard.press('ControlOrMeta+z');
    await all();
  }

  // With the button, also after something else was written, which stays.
  await change.getByRole('button', { name: 'Accept' }).click();
  await taken();
  await inText();
  await page.keyboard.press('End');
  await page.keyboard.type(' Later words.');
  await note.filter({ hasText: 'Accepted' }).getByRole('button', { name: 'Undo' }).click();
  await all();
  await expect(textOf(page)).toContainText('Later words.');
  await page.locator('.margin-top').getByRole('button', { name: 'Reject all' }).click();
  await expect(cards).toHaveCount(1);
  await note.filter({ hasText: 'Rejected' }).getByRole('button', { name: 'Undo' }).click();
  await all();
  // The server has it like that too.
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await expect(page.locator('.note[data-bad]')).toHaveCount(0);
  await page.reload();
  await all();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 393, height: 852 }, hasTouch: true });

  test('what was said yes to goes back from over the sheet, which stays in reach', async ({ inside: page }) => {
    await page.goto('/p/demo-build');
    const come = textOf(page).locator('.ed-come', { hasText: 'took half of the time' });
    const sheet = page.locator('.dock');
    const note = page.locator('.said .note', { hasText: 'Accepted' });
    await come.tap();
    await sheet.getByRole('button', { name: 'Accept' }).tap();
    await expect(come).toHaveCount(0);
    await expect(async () => { const [over, under] = [(await note.boundingBox())!, (await sheet.boundingBox())!]; expect(over.y + over.height).toBeLessThanOrEqual(under.y); }).toPass({ timeout: 5000 });
    await note.getByRole('button', { name: 'Undo' }).tap();
    await expect(come).toBeVisible();
  });
});

test('what an agent did can be looked over again after it was kept', async ({ inside: page }) => {
  await page.goto('/p/demo-books');
  const bar = page.getByRole('region', { name: 'Agent changes' });
  const keep = bar.getByRole('button', { name: 'Keep', exact: true });
  await keep.click();
  await expect(bar).toHaveCount(0);
  await page.locator('.said').getByRole('button', { name: 'Undo' }).click();
  await keep.click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.said')).toContainText('Kept');
  await textOf(page).locator('p').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(keep).toBeVisible();
  await expect(page.locator('.note[data-bad]')).toHaveCount(0);
});

test('what somebody is reminded of is their choice, a demo reminds nobody, and a reminder leads to its comment', async ({ inside: page }) => {
  const { id, post } = await page.evaluate(async () => {
    const { records } = await (await fetch('/api/library?for=owner')).json() as { records: { model: string; record: { id: string; post: string; text: string; parent: string | null } }[] };
    return records.find(({ model, record }) => model === 'remark' && record.parent === null && record.text.startsWith('Say how the ports'))!.record;
  });
  await page.goto(`/p/${post}#comment-${id}`);
  await expect(page.locator('.margin .remark', { hasText: 'Say how the ports are given out' }).getByRole('textbox', { name: 'Reply' })).toBeInViewport();
  // The next one can lead to the same place again.
  await expect(page).toHaveURL(`/p/${post}`);

  await page.goto('/settings/remind');
  const comments = page.getByRole('switch', { name: 'New comments' });
  await expect(comments).toBeChecked();
  await comments.click();
  await expect(comments).not.toBeChecked();
  const joining = page.getByRole('switch', { name: 'Requests to join' });
  await expect(joining).toBeChecked();
  await joining.click();
  await expect(joining).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Drafts due' })).toBeChecked();
  await page.getByRole('button', { name: 'Add Webhook' }).click();
  await page.getByRole('textbox', { name: 'Address' }).fill('https://example.com/hook');
  await page.keyboard.press('Enter');
  await expect(page.getByText('The demo sends no reminders')).toBeVisible();
});

test('what is called so comes before the texts that only mention it', async ({ inside: page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Markdown mode');
  const found = page.getByRole('option');
  // The texts come in a moment later.
  await expect(found.filter({ hasText: 'Markdown works too' })).toBeVisible();
  await expect(found.first()).toHaveText('Turn on Markdown mode');
});

test('a post begins as a template, and a part of it is kept and put in again', async ({ inside: page }) => {
  await page.goto('/');
  await page.getByRole('main').waitFor();
  await page.keyboard.press('c');
  await page.getByRole('button', { name: 'Template', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Homework' }).click();
  // One more than the one that is there, and what was answered in that is not asked again.
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await expect(title).toHaveValue('Homework 2');
  await expect(page.getByRole('textbox', { name: 'Student number' })).toHaveValue('20260618');
  await expect(page.getByRole('textbox', { name: 'Due' })).toHaveValue('');
  // The questions count themselves: none of it is in the text, whatever is typed or moved.
  const heads = textOf(page).getByRole('heading');
  const counts = () => heads.evaluateAll((all) => all.map((one) => one.getAttribute('data-count')?.trim()));
  await expect(heads).toHaveText(['', '', '']);
  expect(await counts()).toEqual(['Question 1.', 'Question 2.', 'Question 3.']);
  await heads.nth(1).click();
  await page.keyboard.type('Question 2 The second');
  expect(await heads.nth(1).evaluate((one) => one.textContent)).toBe('The second');
  // The signs of Markdown mode do not stand in the number's place.
  await turnMarkdown(page, 'on');
  await page.keyboard.press('End');
  await expect.poll(() => heads.nth(1).evaluate((one) => [getComputedStyle(one, '::before').content.includes('Question 2.'), getComputedStyle(one, '::after').content])).toEqual([true, '"##"']);
  await turnMarkdown(page, 'off');
  await textOf(page).locator('p').first().click();
  await page.keyboard.type('Before @Question 2');
  await page.keyboard.press('Enter');
  const cited = textOf(page).locator('.ed-cite');
  await expect(cited).toHaveAttribute('data-said', 'Question 2');
  await heads.first().click();
  await page.keyboard.press('Backspace');
  await expect(cited).toHaveAttribute('data-said', 'Question 1');

  // Another template leaves the words, and one step back brings the first one again.
  await page.getByRole('button', { name: 'Homework', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Lab report' }).click();
  await expect.poll(counts).toEqual(['1', '2']);
  await expect(heads.first()).toHaveText('The second');
  await expect(page.getByRole('textbox', { name: 'Due' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(counts).toEqual(['Question 1.', 'Question 2.']);
  await expect(page.getByRole('textbox', { name: 'Due' })).toHaveCount(1);
  await expect(title).toHaveValue('Homework 2');
  // After it came back from the server it is still no blank post.
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Homework', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Meeting notes' }).click();
  await expect(textOf(page)).toContainText('The second');

  await heads.first().click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Save as snippet' }).click();
  await page.getByRole('textbox', { name: 'Name of the snippet' }).fill('Another question');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Snippet saved')).toBeVisible();
  await textOf(page).locator('p').last().click();
  await page.keyboard.type('/another');
  await page.getByRole('option', { name: 'Another question' }).click();
  await expect(textOf(page).getByRole('heading', { name: 'The second' })).toHaveCount(2);

  await page.goto('/templates');
  await expect(page.getByRole('main').getByRole('link')).toHaveText(['Weekly report', 'Another question', 'Reprinting', 'Sign-off']);
  await page.goto('/drafts');
  await expect(page.getByRole('main').getByRole('link', { name: 'Homework 2' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Another question' })).toHaveCount(0);
});

test('what is new in a space starts as the template chosen for it', async ({ inside: page }) => {
  await page.goto('/s/demo-notes');
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  const heads = textOf(page).getByRole('heading');
  const choose = async (name: string) => {
    await page.locator('.side-space', { hasText: 'Notes' }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Settings' }).click();
    await page.locator('.dialog-set [data-name="Start from template"]').getByRole('button').click();
    await page.getByRole('menuitemradio', { name }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.dialog-set')).toHaveCount(0);
  };
  await choose('Meeting notes');
  await page.getByRole('main').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('c');
  await expect(title).toHaveValue('Meeting notes');
  await expect(heads).toHaveText(['Agenda', 'Decisions', 'To do']);
  // Nothing is written yet, so without a template it is blank, and one step back has it all again.
  await page.getByRole('button', { name: 'Meeting notes', exact: true }).click();
  await page.getByRole('menuitem', { name: 'None', exact: true }).click();
  await expect(title).toHaveValue('');
  await expect(heads).toHaveCount(0);
  await page.locator('.said').getByRole('button', { name: 'Undo' }).click();
  await expect(title).toHaveValue('Meeting notes');
  await expect(heads).toHaveCount(3);
  // What was written stays.
  await heads.first().click();
  await page.keyboard.type('Rain');
  await page.getByRole('button', { name: 'Meeting notes', exact: true }).click();
  await page.getByRole('menuitem', { name: 'None', exact: true }).click();
  await expect(heads).toHaveCount(3);

  await choose('None');
  await page.getByRole('button', { name: 'New page', exact: true }).first().click();
  await expect(title).toHaveValue('');
});

test('all that a space is like is in one place', async ({ inside: page }) => {
  await page.goto('/s/demo-notes');
  const panel = page.locator('.dialog-set');
  const open = async (name: string) => {
    await page.locator('.side-space', { hasText: name }).first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Settings' }).click();
  };
  await open('Notes');
  // It stays open for the next one, and nothing in it moves.
  const status = panel.getByRole('switch', { name: 'Writing status' });
  await expect(status).toBeVisible();
  await panel.evaluate(async (of) => { await Promise.all(of.getAnimations().map(({ finished }) => finished)); });
  const at = await status.boundingBox();
  await expect(panel.getByRole('button', { name: 'Site settings' })).toHaveCount(0);
  await panel.getByText('Publish to site').click();
  await expect(panel.getByRole('button', { name: 'Site settings' })).toBeVisible();
  await status.click();
  await expect(status).toBeChecked();
  expect(await status.boundingBox()).toEqual(at);
  // Escape closes the list that is open in it, and then the panel.
  await panel.getByRole('button', { name: 'None' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Homework' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.reload();
  await open('Notes');
  await expect(panel.getByRole('switch', { name: 'Publish to site' })).toBeChecked();
  await expect(status).toBeChecked();
  await page.keyboard.press('Escape');
  // Whoever looks for one of them by name gets there too.
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('manual or');
  await page.getByRole('option', { name: 'Notes › Manual order' }).click();
  await expect(panel.getByRole('heading', { name: 'Notes' })).toBeVisible();
  await panel.getByRole('button', { name: 'Writing conventions' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Conventions for Notes');
});

test('a post is kept as a template to begin others as', async ({ inside: page }) => {
  await page.goto('/p/demo-books');
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Template', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Save as template' }).click();
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('are filled in when used')).toBeVisible();
  // It has all of the text, and can ask for something.
  await expect(textOf(page)).not.toHaveText('');
  await page.getByRole('button', { name: 'Details' }).click();
  await page.keyboard.type('Place');
  await page.keyboard.press('Enter');
  await page.keyboard.type('The roof');
  await expect(page.getByRole('textbox', { name: 'Place' })).toHaveValue('The roof');
  await expect(page.locator('.head').getByRole('button', { name: 'Publish' })).toHaveCount(0);
});

test('a post is kept as a template with its text, though that has yet to come', async ({ inside: page }) => {
  // Nothing of what is written in this one is in the browser, and the line takes its time over texts.
  await page.evaluate(async () => { for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name!); });
  await page.routeWebSocket(/\/sync/u, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((said) => { if (typeof said === 'string') socket.send(said); else setTimeout(() => socket.send(said), 4000); });
  });
  await page.goto('/p/demo-books');
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Template', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Save as template' }).click();
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('are filled in when used')).toBeVisible();
  await expect(textOf(page)).not.toHaveText('');
});

test.describe('on a tablet', () => {
  test.use({ viewport: { width: 834, height: 1112 }, hasTouch: true, isMobile: true });

  test('a menu hangs on its button, over the page and over the properties', async ({ inside: page }) => {
    const more = page.locator('.head').getByRole('button', { name: 'More' });
    await more.tap();
    const menu = page.locator('.hang');
    await expect(page.getByRole('menuitem', { name: 'Version history' })).toBeVisible();
    const [button, box] = [(await more.boundingBox())!, (await menu.boundingBox())!];
    expect(box.width).toBeLessThan(320);
    expect(Math.abs(box.y - button.y - button.height)).toBeLessThan(16);
    await expect(page.locator('.shade')).toBeHidden();
    await page.touchscreen.tap(200, 900);
    await expect(menu).toHaveCount(0);
    await more.tap();
    await page.getByRole('menuitem', { name: 'Properties' }).tap();
    const under = page.locator('.under .panel');
    // What it aims at has to stand still: a second try scrolls there first, and scrolling puts the sheet away. So it is up, and its last row has come.
    await expect(under.getByRole('button', { name: 'Linked from' })).toBeVisible();
    await page.locator('.under').evaluate(async (of) => { await Promise.all(of.getAnimations().map(({ finished }) => finished)); });
    await under.getByRole('button', { name: 'Ready' }).tap();
    await page.getByRole('menuitemradio', { name: 'Writing' }).tap();
    await expect(under.getByRole('button', { name: 'Writing' })).toBeVisible();
  });
});

/** Opens a post until this browser has its words, not only shows them. */
async function readBefore(page: Page, id: string): Promise<void> {
  await page.goto(`/p/${id}`);
  await expect(textOf(page).locator(':scope > *').nth(1)).toBeAttached();
  await expect.poll(() => page.evaluate((body) => new Promise<number>((done) => {
    const open = indexedDB.open('inkstone');
    open.onsuccess = () => {
      const asked = open.result.transaction('updates').objectStore('updates').index('body').count(body);
      asked.onsuccess = () => { open.result.close(); done(asked.result); };
    };
  }), id)).toBeGreaterThan(0);
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 393, height: 760 }, hasTouch: true, isMobile: true });
  test('a post opens and can be written in', async ({ inside: page }) => {
    await textOf(page).locator('p').first().tap();
    await page.keyboard.type('Hello. ');
    await expect(textOf(page)).toContainText('Hello.');
  });

  test('a finger drags a block by its handle, and a picture by staying on it', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium lends its finger');
    await readBefore(page, 'demo-trip');
    await page.goto('/p/demo-trip');
    const text = textOf(page);
    const finger = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const go = async (x: number, from: number, to: number) => { for (let step = 1; step <= 8; step++) await touch('touchMove', x, from + (to - from) * step / 8); };
    const place = (block: string) => text.evaluate((element, block) => [...element.children].indexOf(element.querySelector(block)!.closest('.ProseMirror > *')!), block);
    const lifted = page.locator('.ed-carried');

    // The handle stands beside what is written in, and not over it.
    const words = text.locator('> p').first();
    await words.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 200));
    await words.tap();
    const grip = page.locator('.ed-grip');
    await expect(grip).toBeVisible();
    const [box, handle] = [(await words.boundingBox())!, (await grip.boundingBox())!];
    expect(handle.x).toBeGreaterThanOrEqual(box.x + box.width);
    const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2];
    await touch('touchStart', x, y);
    await go(x, y, y + box.height + 60);
    expect((await lifted.locator('p').boundingBox())!.width).toBeCloseTo(box.width, 0);
    await touch('touchEnd');
    await expect(lifted).toHaveCount(0);
    expect(await text.locator('> *').first().evaluate((element) => element.tagName)).toBe('H2');

    // Safari lays its keyboard over the page: just above that the text goes on, and not only behind it.
    await words.tap();
    await expect(grip).toBeVisible();
    await page.evaluate(() => Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => 460 }));
    const again = (await grip.boundingBox())!;
    const [left, top, went] = [again.x + again.width / 2, again.y + again.height / 2, await page.evaluate(() => scrollY)];
    await touch('touchStart', left, top);
    await go(left, top, 440);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(went + 100);
    await page.keyboard.press('Escape');
    await touch('touchEnd');
    await expect(lifted).toHaveCount(0);
    await page.evaluate(() => Reflect.deleteProperty(window.visualViewport!, 'height'));

    const picture = text.locator('.ed-figure').first();
    const look = async () => { await picture.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 300)); return (await picture.boundingBox())!.y + 60; };
    const was = await place('.ed-figure');
    // Whoever only goes by takes nothing along.
    let at = await look();
    const before = await page.evaluate(() => scrollY);
    await touch('touchStart', 150, at);
    await go(150, at, at - 120);
    await expect(lifted).toHaveCount(0);
    await touch('touchEnd');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);
    // It runs on for a while after the finger is gone.
    await page.evaluate(() => new Promise<void>((done) => {
      let [last, since] = [scrollY, performance.now()];
      const rest = () => { if (scrollY !== last) [last, since] = [scrollY, performance.now()]; if (performance.now() - since > 200) done(); else requestAnimationFrame(rest); };
      rest();
    }));
    at = await look();
    const stood = await page.evaluate(() => scrollY);
    await touch('touchStart', 150, at);
    await expect(lifted).toHaveCount(1);
    await go(150, at, at - 130);
    expect(await page.evaluate(() => scrollY)).toBe(stood);
    await touch('touchEnd');
    await expect(lifted).toHaveCount(0);
    expect(await place('.ed-figure')).toBeLessThan(was);
  });

  test('a picture that is held says what can be done with it, and not with what holds it or has come in its place', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium lends its finger');
    await readBefore(page, 'demo-trip');
    await page.goto('/p/demo-trip');
    const text = textOf(page);
    await text.locator('.ed-figure').first().waitFor();
    const put = (within: string) => text.evaluate((element, within) => {
      const { editor } = element as HTMLElement & { editor: Editor };
      let picture: JSONContent = {};
      editor.state.doc.descendants((node) => { if (node.type.name === 'figure') picture = node.toJSON() as JSONContent; });
      editor.commands.insertContentAt(0, { type: within, content: [picture, { type: 'paragraph', content: [{ type: 'text', text: 'Under it' }] }] });
    }, within);
    const finger = await page.context().newCDPSession(page);
    const hold = async (picture: Locator, meanwhile?: () => Promise<void>) => {
      await picture.evaluate((element) => window.scrollBy(0, element.getBoundingClientRect().top - 300));
      const box = (await picture.boundingBox())!;
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + 60 }] });
      await expect(page.locator('.ed-carried')).toHaveCount(1);
      await meanwhile?.();
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(page.locator('.ed-carried')).toHaveCount(0);
      // There is one below it to trade places with, and none above.
      await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled();
      await expect(page.getByRole('menuitem', { name: 'Move down' })).toBeEnabled();
      await page.getByRole('menuitem', { name: 'Delete' }).tap();
      await expect(picture).toHaveCount(0);
    };
    await put('blockquote');
    await hold(text.locator('> blockquote').first().locator('.ed-figure'));
    await expect(text.locator('> blockquote').first()).toContainText('Under it');

    await put('toggle');
    const fold = text.locator('.ed-toggle').first();
    if (await fold.getAttribute('data-open') === null) await fold.getByRole('button').first().tap();
    // Somebody writes above it, and another picture is at the height of the finger.
    await hold(fold.locator('.ed-figure'), () => text.evaluate((element) => {
      const { editor } = element as HTMLElement & { editor: Editor };
      let picture: JSONContent = {};
      editor.state.doc.descendants((node) => { if (node.type.name === 'figure') picture = node.toJSON() as JSONContent; });
      editor.commands.insertContentAt(0, [picture, picture]);
    }));
    await expect(fold).toContainText('Under it');
    await expect(text.locator('> *').nth(1).locator('img')).toHaveCount(1);
  });

  test('the handle is there from the first letter in an empty line', async ({ inside: page }) => {
    const line = textOf(page).locator('p').last();
    await textOf(page).evaluate((element) => { const { editor } = element as HTMLElement & { editor: Editor }; editor.chain().insertContentAt(editor.state.doc.content.size, { type: 'paragraph' }).focus('end').run(); });
    await expect(line).toHaveText('');
    await expect(page.locator('.ed-insert').getByRole('button', { name: 'Insert here' })).toBeVisible();
    await expect(page.locator('.ed-grip')).toBeHidden();
    // Whatever else may draw it anew: that the text is saved comes later, and not with each letter.
    expect(await textOf(page).evaluate(async (element) => {
      const { editor } = element as HTMLElement & { editor: Editor };
      const seen: boolean[] = [];
      for (let turn = 0; turn < 6; turn++) {
        const end = editor.state.selection.from;
        editor.view.dispatch(turn % 2 ? editor.state.tr.delete(end - 1, end) : editor.state.tr.insertText('a'));
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        seen.push(document.querySelector('.ed-grip')!.checkVisibility());
      }
      return seen;
    })).toEqual([true, false, true, false, true, false]);
  });

  test('a name that is too long is cut so that what is left stands in the middle of the screen', async ({ inside: page }) => {
    await page.locator('textarea.title').fill('Somewhere to write that belongs to nobody but you');
    await page.evaluate(() => window.scrollTo(0, 600));
    const name = page.locator('.head-post[data-named] > span');
    await expect(name).toHaveText(/^Somewhere to .*\S…$/u);
    const off = await name.evaluate((span) => {
      const words = document.createRange();
      words.selectNodeContents(span);
      const { left, right } = words.getBoundingClientRect();
      return Math.abs((left + right) / 2 - window.innerWidth / 2);
    });
    expect(off).toBeLessThan(1);
  });

  // Two are drawn without the editor, the last has a widget in sight, which only the editor draws.
  for (const id of ['demo-books', 'demo-year', 'demo-build']) {
    test(`a post that moves in has all of itself on it from the first moment, and nothing goes elsewhere (${id})`, async ({ inside: page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // This browser has it by then.
      await readBefore(page, id);
      await page.goto('/all');
      const row = page.locator(`.entry-title > a[href="/p/${id}"]`);
      await expect(row).toBeVisible();
      await page.evaluate(() => {
        /** Where every line and every block in sight is. */
        const places = () => {
          const text = document.querySelector('.prose');
          if (!text) return undefined;
          const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
          const lines: string[] = [];
          while (walk.nextNode()) {
            if (walk.currentNode.parentElement!.closest('.ed-source, .ed-piece, .ed-block, label')) continue;
            const range = document.createRange();
            range.selectNodeContents(walk.currentNode);
            for (const { top, width } of range.getClientRects()) if (top < innerHeight) lines.push(`${Math.round(top)} ${Math.round(width)}`);
          }
          const blocks = [...text.children].map((block) => block.getBoundingClientRect()).filter(({ top, height }) => height && top < innerHeight).map(({ top }) => Math.round(top));
          return { lines, blocks, editor: text.matches('[contenteditable]'), coming: text.matches('.coming') };
        };
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = (how) => {
          const pass = start(how);
          void pass.ready.then(() => Object.assign(window, { seen: places(), places }));
          return pass;
        };
      });
      type Places = { lines: string[]; blocks: number[]; editor: boolean; coming: boolean };
      const seen = () => page.evaluate(() => (window as { seen?: Places }).seen);
      // On a machine that is busy the words may take longer to read than a finger waits. Then once more.
      await expect(async () => {
        if (new URL(page.url()).pathname !== '/all') await page.goBack();
        await page.evaluate(() => { delete (window as { seen?: object }).seen; });
        await row.tap();
        await expect(page).toHaveURL(new RegExp(`/p/${id}`, 'u'));
        await expect.poll(seen).toBeTruthy();
        expect((await seen())!.coming).toBe(false);
      }).toPass();
      const { editor, ...first } = (await seen())!;
      expect(editor).toBe(id === 'demo-build');
      expect(first.lines.length).toBeGreaterThan(1);
      expect(first.blocks.length).toBeGreaterThan(1);
      await expect(textOf(page)).toHaveAttribute('contenteditable', 'true');
      const { editor: _, ...then } = await page.evaluate(() => (window as unknown as { places: () => Places }).places());
      expect(then).toEqual(first);
    });
  }

  test('a button at the end of a row is as far from the side of its card as from the top', async ({ inside: page }) => {
    await page.goto('/settings/data');
    const row = page.locator('.set-row').filter({ hasText: 'Large pictures' });
    const [side, above, corners] = await row.getByRole('button', { name: 'Compress' }).evaluate((button) => {
      const [box, inner] = [button.closest('.set-box')!, button.getBoundingClientRect()];
      const outer = box.getBoundingClientRect();
      const round = (of: Element) => Number.parseFloat(getComputedStyle(of).borderTopRightRadius);
      return [outer.right - inner.right, outer.bottom - inner.bottom, round(box) - round(button)] as const;
    });
    expect(side).toBeCloseTo(8, 0);
    expect(above).toBeCloseTo(8, 0);
    expect(corners).toBeCloseTo(8, 0);
  });

  test('what just happened is told on one line with the button for a new post', async ({ inside: page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/p/demo-someday');
    await page.getByRole('button', { name: 'More', exact: true }).last().tap();
    // Wherever it was seen, picture by picture.
    await page.evaluate(() => {
      const seen = new Set<number>();
      Object.assign(window, { seen });
      const look = () => {
        const note = document.querySelector('.note')?.getBoundingClientRect();
        if (note?.width) seen.add(Math.round(note.left));
        requestAnimationFrame(look);
      };
      look();
    });
    await page.locator('.hang').getByText('Delete', { exact: true }).tap();
    await sayYes(page, 'Delete');
    const note = page.locator('.note', { hasText: 'Moved to the trash' });
    await expect(note).toBeVisible();
    await expect(page.locator('.write-new')).toBeVisible();
    await expect.poll(async () => {
      const [told, button] = [(await note.boundingBox())!, (await page.locator('.write-new').boundingBox())!];
      return [told.y - button.y, told.height - button.height, button.x - told.x - told.width, told.x].map(Math.round);
    }).toEqual([0, 0, 12, 20]);
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<number> }).seen])).toEqual([20]);
  });

  test('a row of the list says who waits with a face, and how far along a post is with a sign behind its title', async ({ inside: page }) => {
    await page.goto('/all');
    const row = page.locator('.entry').filter({ hasText: 'Four Books I Read Again This Year' });
    await expect(row.locator('.entry-need .entry-words')).toHaveText('Waiting for you');
    await expect(row.locator('.entry-need .whose > *')).toHaveCount(1);
    // Who it is, and all that waits, is there for whoever asks or listens.
    await expect(row.locator('.entry-need')).toHaveAccessibleName(/ waits for an answer/u);
    await expect(row.locator('.entry-mark')).toHaveAttribute('data-tip', 'Ready');
    // The title takes two lines here, and the sign is on the second.
    const [behind, lines] = await row.locator('.entry-title').evaluate((title) => {
      const words = [...title.querySelector('a')!.getClientRects()];
      const sign = title.querySelector('.entry-mark')!.getBoundingClientRect();
      return [sign.left - words.at(-1)!.right, words.length] as const;
    });
    expect(lines).toBe(2);
    expect(behind).toBeGreaterThan(0);
    expect(behind).toBeLessThan(16);
  });

  test.describe('nothing leads back to a post that was deleted', () => {
    const at = (page: Page) => page.evaluate(() => `${window.location.pathname} ${(window.history.state as { __TSR_index: number }).__TSR_index}`);
    const entry = (page: Page, id: string) => page.locator(`.entry a[href="/p/${id}"]`).first();
    const remove = async (page: Page) => {
      await page.getByRole('button', { name: 'More', exact: true }).tap();
      await page.getByRole('menuitem', { name: 'Delete' }).tap();
      await sayYes(page, 'Delete');
      await expect(page.getByText('Moved to the trash')).toBeVisible();
    };
    /** Every page that was there for a moment, too. */
    const watch = (page: Page) => page.evaluate(() => {
      const seen: string[] = [];
      new MutationObserver(() => { const said = document.querySelector('.blank')?.textContent; if (said) seen.push(said); }).observe(document.body, { childList: true, subtree: true });
      Object.assign(window, { seen });
    });
    const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen);

    test('from its own page', async ({ inside: page }) => {
      await page.goto('/drafts');
      await entry(page, 'demo-lake').tap();
      await expect(textOf(page)).toBeVisible();
      await watch(page);
      await remove(page);
      // Back where it was opened from, and not one step further.
      await expect.poll(() => at(page)).toBe('/drafts 0');
      await expect(entry(page, 'demo-lake')).toHaveCount(0);
      // Nor does a step forward lead there.
      await page.evaluate(() => window.history.forward());
      await page.waitForTimeout(300);
      expect(await at(page)).toBe('/drafts 0');
      await page.locator('.entry a').first().tap();
      await expect(textOf(page)).toBeVisible();
      await page.goBack();
      await expect.poll(() => at(page)).toBe('/drafts 0');
      expect(await seen(page)).toEqual([]);
    });

    test('and back with it, where that is taken back', async ({ inside: page }) => {
      await page.goto('/drafts');
      await entry(page, 'demo-lake').tap();
      await remove(page);
      await expect.poll(() => at(page)).toBe('/drafts 0');
      await page.getByRole('button', { name: 'Undo' }).tap();
      await expect.poll(() => at(page)).toBe('/p/demo-lake 1');
      await expect(textOf(page)).toBeVisible();
      await page.goBack();
      await expect.poll(() => at(page)).toBe('/drafts 0');
    });

    test('elsewhere, while it was open here', async ({ inside: page }) => {
      await page.goto('/drafts');
      await entry(page, 'demo-lake').tap();
      await expect(textOf(page)).toBeVisible();
      const other = await page.context().newPage();
      await other.goto('/p/demo-lake');
      await expect(textOf(other)).toBeVisible();
      await remove(other);
      // It is said where it was open, and can be had back there.
      await expect(page.getByText(/is in the trash|No such post/u)).toBeVisible();
      await other.close();
      await page.getByRole('button', { name: 'Open sidebar' }).tap();
      await page.locator('.side a[href="/drafts"], .side a[href="/"]').first().tap();
      await expect(page.locator('.entry').first()).toBeVisible();
      await page.goBack();
      await expect.poll(() => at(page)).toBe('/drafts 0');
    });

    test('elsewhere, after it was open here', async ({ inside: page }) => {
      await page.goto('/drafts');
      await entry(page, 'demo-lake').tap();
      await expect(textOf(page)).toBeVisible();
      await page.keyboard.press('g');
      await page.keyboard.press('a');
      await expect.poll(() => at(page)).toMatch(/ 2$/u);
      const other = await page.context().newPage();
      await other.goto('/p/demo-lake');
      await remove(other);
      // A tab that is shut before it has told the server leaves that to the next one that opens.
      await expect(entry(page, 'demo-lake')).toHaveCount(0);
      await other.close();
      await watch(page);
      await page.goBack();
      await expect.poll(() => at(page)).toBe('/drafts 0');
      expect(await seen(page)).toEqual([]);
    });

    test('where the app was opened with it', async ({ inside: page }) => {
      await page.goto('/p/demo-lake');
      await expect(textOf(page)).toBeVisible();
      await remove(page);
      await expect.poll(() => at(page)).toMatch(/^\/ 0$/u);
    });
  });

  test('in Safari a tap under a text goes on writing above the keyboard', async ({ inside: page }) => {
    await page.addInitScript(() => { const asked = CSS.supports.bind(CSS); CSS.supports = ((...of: [string]) => String(of[0]) === '-webkit-touch-callout' || asked(...of)) as typeof CSS.supports; });
    await page.goto('/p/demo-trip');
    // The text has come from the server, and is as long as it will be.
    await expect(textOf(page).locator(':scope > p').nth(3)).toBeVisible();
    // Only a little of the empty page is seen, where the keyboard will be.
    await textOf(page).evaluate((text) => { text.style.scrollMarginBottom = '100px'; text.scrollIntoView({ block: 'end' }); });
    const { x, y } = (await page.locator('.ed-rest').boundingBox())!;
    await page.touchscreen.tap(x + 60, y + 40);
    await expect(textOf(page)).toBeFocused();
    const last = textOf(page).locator(':scope > :last-child');
    await expect.poll(() => last.evaluate((line) => line.getBoundingClientRect().bottom / window.innerHeight)).toBeLessThan(0.6);
    // Safari loses the line at the top when a page gets longer as the keyboard comes.
    expect(await page.evaluate(() => document.documentElement.style.paddingBottom)).toBe('');
    await page.keyboard.type('And on it goes.');
    await expect(last).toHaveText('And on it goes.');
  });

  test('in Safari a finger that comes down before the editor is there writes where it was', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Chromium acts as Safari here: the others let nobody make a Touch on a computer');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => { const asked = CSS.supports.bind(CSS); CSS.supports = ((...of: [string]) => String(of[0]) === '-webkit-touch-callout' || asked(...of)) as typeof CSS.supports; });
    await readBefore(page, 'demo-year');
    await page.goto('/all');
    const row = page.locator('.entry-title > a[href="/p/demo-year"]');
    await expect(row).toBeVisible();
    await page.evaluate(() => {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (how) => {
        const pass = start(how);
        // The very moment the page stands, and for longer than the editor takes to come.
        void pass.finished.then(() => {
          const line = document.querySelector('.prose:not([contenteditable]) > p')!;
          const range = document.createRange();
          range.setStart(line.firstChild!, 10);
          range.setEnd(line.firstChild!, 11);
          const { left, top, height } = range.getBoundingClientRect();
          const finger = new Touch({ identifier: 1, target: line, clientX: left + 1, clientY: top + height / 2 });
          const tell = (kind: string, touches: Touch[]) => line.dispatchEvent(new TouchEvent(kind, { touches, changedTouches: [finger], bubbles: true, cancelable: true }));
          tell('touchstart', [finger]);
          window.setTimeout(() => { Object.assign(window, { gone: !line.isConnected }); tell('touchend', []); }, 250);
        });
        return pass;
      };
    });
    await row.tap();
    await expect(textOf(page)).toBeFocused();
    expect(await page.evaluate(() => (window as { gone?: boolean }).gone)).toBe(true);
    expect(await page.evaluate(() => getSelection()!.focusOffset)).toBe(10);
  });

  test('in Safari a tap in the very moment the editor is there writes where it was', async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Chromium acts as Safari here: the others let nobody make a Touch on a computer');
    await page.addInitScript(() => {
      const asked = CSS.supports.bind(CSS);
      CSS.supports = ((...of: [string]) => String(of[0]) === '-webkit-touch-callout' || asked(...of)) as typeof CSS.supports;
      // Told of it before anything else has its turn.
      const watch = new MutationObserver(() => {
        const line = document.querySelector('.prose[contenteditable="true"] > p');
        if (!line) return;
        watch.disconnect();
        const range = document.createRange();
        range.setStart(line.firstChild!, 10);
        range.setEnd(line.firstChild!, 11);
        const { left, top, height } = range.getBoundingClientRect();
        const finger = new Touch({ identifier: 1, target: line, clientX: left + 1, clientY: top + height / 2 });
        const tell = (kind: string, touches: Touch[]) => line.dispatchEvent(new TouchEvent(kind, { touches, changedTouches: [finger], bubbles: true, cancelable: true }));
        tell('touchstart', [finger]);
        window.setTimeout(() => tell('touchend', []), 60);
      });
      watch.observe(document, { childList: true, subtree: true });
    });
    await page.goto('/p/demo-year');
    await expect(textOf(page)).toBeFocused();
    expect(await page.evaluate(() => getSelection()!.focusOffset)).toBe(10);
  });

  test('in Safari a tap on a title puts the caret where the finger was', async ({ inside: page }) => {
    // Only Safari's own ways are asked for by this name.
    await page.addInitScript(() => { const asked = CSS.supports.bind(CSS); CSS.supports = ((...of: [string]) => String(of[0]) === '-webkit-touch-callout' || asked(...of)) as typeof CSS.supports; });
    await page.goto('/p/demo-trip');
    const title = page.locator('textarea.title');
    // Under a high cover it goes up to stay above the keyboard, so where it is by then is asked for each tap.
    const tap = async (along: number) => { const { x, y } = (await title.boundingBox())!; await page.touchscreen.tap(x + along, y + 10); };
    const caret = () => title.evaluate((field: HTMLTextAreaElement) => [document.activeElement === field, field.selectionStart, field.value.length]);
    await tap(1);
    await expect.poll(caret).toEqual([true, 0, expect.any(Number)]);
    await title.evaluate((field) => field.blur());
    await tap(60);
    await expect.poll(async () => { const [on, at, length] = await caret(); return on && Number(at) > 0 && Number(at) < Number(length); }).toBe(true);
  });

  test('in Safari the page scrolls on once a list with a field in it is closed', async ({ inside: page }) => {
    await page.goto('/settings/write');
    const button = page.getByRole('button', { name: 'Add translation' });
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
    for (const close of [() => page.getByRole('option', { name: 'Korean' }).tap(), () => page.touchscreen.tap(200, 30)]) {
      await button.evaluate((of) => of.scrollIntoView({ block: 'center' }));
      await button.tap();
      await expect(page.getByRole('combobox', { name: 'Search languages' })).toBeFocused();
      await page.locator('.hang-way').evaluate(async (of) => { await Promise.all(of.getAnimations().map(({ finished }) => finished)); });
      // It does not say there that a field was left when the field is gone.
      await page.evaluate(() => window.addEventListener('focusout', (event) => event.stopImmediatePropagation(), { capture: true }));
      await close();
      await expect(page.locator('.hang')).toHaveCount(0);
      await expect(page.locator('html')).not.toHaveAttribute('data-keys');
      const from = await scrolled();
      expect(from).toBeGreaterThan(200);
      await page.evaluate(() => window.scrollBy({ top: -150, behavior: 'instant' }));
      await page.waitForTimeout(200);
      expect(await scrolled()).toBe(from - 150);
    }
  });

  test('what was said is read without writing, and answered', async ({ inside: page }) => {
    await page.goto('/p/demo-build');
    const sheet = page.locator('.dock');
    const words = textOf(page).locator('.ed-remark', { hasText: 'they shared a port' });
    await words.tap();
    await expect(sheet.locator('.remark-quote')).toHaveText('they shared a port');
    await expect(textOf(page)).not.toBeFocused();
    await sheet.getByRole('button', { name: 'Next' }).tap();
    await expect(sheet).toContainText('Suggested change');
    await expect(sheet.getByRole('textbox')).not.toBeFocused();
    await sheet.getByRole('button', { name: 'Previous' }).tap();
    await sheet.getByRole('textbox', { name: 'Reply' }).tap();
    await page.keyboard.type('One port for each part.');
    await sheet.getByRole('button', { name: 'Reply' }).tap();
    await expect(sheet.locator('.dock-said')).toContainText('One port for each part.');
    await sheet.getByRole('button', { name: 'Collapse' }).tap();
    await expect(sheet).toHaveCount(0);
    // The words are still there to be written in, with a second tap.
    await words.tap();
    await words.tap();
    await expect(textOf(page)).toBeFocused();
  });

  test('what is written in the sheet does not go with it unasked', async ({ inside: page }) => {
    await page.goto('/p/demo-build');
    const [sheet, asked] = [page.locator('.dock'), page.locator('.dialog-sure')];
    const open = () => textOf(page).locator('.ed-remark', { hasText: 'they shared a port' }).tap();
    await open();
    await sheet.getByRole('textbox', { name: 'Reply' }).fill('One port for each part.');
    await sheet.getByRole('button', { name: 'Collapse' }).tap();
    await expect(asked.getByRole('heading')).toHaveText('Discard the comment?');
    await asked.getByRole('button', { name: 'Cancel' }).tap();
    await expect(sheet.getByRole('textbox', { name: 'Reply' })).toHaveValue('One port for each part.');
    await sheet.getByRole('button', { name: 'Reply' }).tap();
    // One that is there already and is being changed, and not before it is.
    const said = sheet.locator('.dock-said');
    await said.getByText('One port for each part.').tap();
    await said.getByRole('button', { name: 'More' }).last().tap();
    await page.getByRole('menuitem', { name: 'Edit' }).tap();
    const field = said.getByRole('textbox', { name: 'Comment' });
    await field.fill('Two ports.');
    for (const way of ['Resolve', 'Next', 'Collapse']) {
      await sheet.getByRole('button', { name: way }).tap();
      await asked.getByRole('button', { name: 'Cancel' }).tap();
      await expect(field).toHaveValue('Two ports.');
    }
    await field.fill('One port for each part.');
    await sheet.getByRole('button', { name: 'Collapse' }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(asked).toHaveCount(0);
  });

  test('with the last of what was said done, the sheet goes and the page stays', async ({ inside: page }) => {
    await page.goto('/p/demo-build');
    const sheet = page.locator('.dock');
    await textOf(page).locator('.ed-remark', { hasText: 'they shared a port' }).tap();
    await sheet.getByRole('button', { name: 'Resolve' }).tap();
    await expect(sheet).toContainText('Suggested change');
    for (const words of ['before and ten after', '']) {
      await sheet.getByRole('button', { name: 'Reject' }).tap();
      if (words) await expect(sheet.locator('.dock-said')).toContainText(words);
    }
    await expect(sheet).toHaveCount(0);
    await expect(textOf(page)).toContainText('they shared a port');
  });

  test('the text has a size of its own there', async ({ inside: page, browser, baseURL }) => {
    const size = (of: Page) => of.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text'));
    await page.goto('/settings/write');
    const slide = page.getByRole('slider', { name: 'Font size' });
    await slide.fill('18');
    await expect.poll(() => size(page)).toBe('18px');
    const desk = await browser.newContext({ baseURL, locale: 'en-US', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, storageState: await page.context().storageState() });
    const there = await desk.newPage();
    await there.goto('/settings/write');
    await expect(there.getByRole('slider', { name: 'Font size' })).toHaveValue('16');
    await there.getByRole('slider', { name: 'Font size' }).fill('20');
    await expect.poll(() => size(there)).toBe('20px');
    await desk.close();
    await page.reload();
    await expect(slide).toHaveValue('18');
  });

  test('what comes up from below goes down again with a finger', async ({ inside: page }) => {
    await page.goto('/p/demo-trip');
    const more = page.locator('.head').getByRole('button', { name: 'More' });
    const way = page.locator('.hang-way');
    await more.tap();
    await expect(page.getByRole('menuitem', { name: 'Version history' })).toBeVisible();
    // Not far enough, and it comes back.
    await way.evaluate((of) => of.scrollTo({ top: of.scrollTop - 40, behavior: 'instant' }));
    await page.waitForTimeout(600);
    await expect(page.getByRole('menuitem', { name: 'Version history' })).toBeVisible();
    await way.evaluate((of) => of.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(way).toHaveCount(0);
    await expect(page.locator('.shade')).toHaveCount(0);
    await more.tap();
    // Pressed on its way up, it is scrolled by Playwright to where the row will be, and that takes it down again.
    await way.evaluate(async (of) => { await Promise.all(of.getAnimations().map(({ finished }) => finished)); });
    await page.getByRole('menuitem', { name: 'Properties' }).tap();
    await expect(page.locator('.under .panel')).toBeVisible();
    await way.evaluate((of) => of.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.locator('.under')).toHaveCount(0);
  });

  test('the settings are a list, and back leads the way one came', async ({ inside: page }) => {
    await page.goto('/drafts');
    await page.goto('/settings');
    const main = page.getByRole('main');
    const back = page.locator('.head').getByRole('button').first();
    await main.getByRole('link', { name: 'Blocks' }).click();
    await expect(page).toHaveURL(/\/settings\/blocks$/u);
    await back.click();
    await expect(page).toHaveURL(/\/settings$/u);
    // Straight to a page inside, as from a link in the manual: back still goes to the list.
    await page.goto('/settings/blocks/book');
    await back.click();
    await expect(page).toHaveURL(/\/settings\/blocks$/u);
    await back.click();
    await expect(page).toHaveURL(/\/settings$/u);
  });
});

test('a formula is written in LaTeX or in Typst, and the keys lead in and out of it', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  const drawn = text.locator('annotation');
  const [tex, typst] = [page.getByRole('textbox', { name: 'Formula in LaTeX' }), page.getByRole('textbox', { name: 'Formula in Typst' })];
  await text.click();
  // Chinese has no blank before one, and money is none.
  await page.keyboard.type('面积是$\\pi r^2$，US$5$');
  await expect(drawn).toHaveText(['\\pi r^2']);
  await expect(text.locator('p').first()).toContainText('，US$5$');
  await page.keyboard.press('Enter');
  await page.keyboard.type('$$');
  await page.keyboard.press('Enter');
  await expect(tex).toBeFocused();
  // Brackets come in twos, Tab leads out of them, and what is half written does not take the drawing away.
  await page.keyboard.type('\\frac{a}{\\sqrt{b');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(tex).toHaveValue('\\frac{a}{\\sqrt{b}}');
  await page.keyboard.type(' + \\foo');
  await expect(page.getByRole('status').filter({ hasText: 'Unknown command: \\foo' })).toBeVisible();
  await expect(text.locator('.ed-equation math')).toHaveCount(1);
  for (let count = 0; count < 7; count += 1) await page.keyboard.press('Backspace');
  await page.getByRole('button', { name: 'TeX' }).click();
  await expect(typst).toHaveValue('a/sqrt(b)');
  await expect(typst).toBeFocused();
  await page.keyboard.type(' + x_(1$$');
  await expect(typst).toHaveValue('a/sqrt(b) + x_(1$$)');
  for (let count = 0; count < 2; count += 1) await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await page.keyboard.type('$$');
  await expect(typst).toHaveCount(0);
  await expect(drawn.last()).toHaveText('\\frac{a}{\\sqrt{b}} + x_1');
  // The next one is read the way the last was written.
  await page.keyboard.type('so $c/d$');
  await expect(drawn.last()).toHaveText('\\frac{c}{d}');
  // The key that deletes chooses it first, and any other keeps it.
  await page.keyboard.press('Backspace');
  await expect(typst).toHaveValue('c/d');
  await page.keyboard.type('+e');
  await page.keyboard.press('Enter');
  await expect(drawn.last()).toHaveText('\\frac{c}{d} + e');
  await page.keyboard.press('Backspace');
  await expect(typst).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(drawn).toHaveCount(2);
  // It is there again as it was written, for whoever opens the text later.
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.reload();
  await text.locator('.ed-equation').click();
  await expect(typst).toHaveValue('a/sqrt(b) + x_(1)');
  // One of several lines goes there too, and a copy is what it was copied from.
  await page.getByRole('button', { name: 'Typst', exact: true }).click();
  await tex.fill("\\begin{aligned}\nf''(x) &= a \\\\\n &= b\n\\end{aligned}");
  await page.getByRole('button', { name: 'TeX', exact: true }).click();
  await expect(typst).toHaveValue("f'' (x) &= a \\\n&= b");
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(text.locator('.ed-equation')).toHaveCount(2);
  await text.locator('.ed-equation').last().click();
  await expect(typst).toHaveValue("f'' (x) &= a \\\n&= b");
});

test('a new block of code begins in the language chosen last', async ({ inside: page }) => {
  const block = textOf(page).locator('.ed-code', { hasText: 'as it is' });
  const kind = block.locator('.ed-code-kind');
  const add = async (post: string) => {
    await page.goto(`/p/${post}`);
    await textOf(page).focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/code');
    await page.getByRole('option', { name: 'Code block' }).click();
    await page.keyboard.type('as it is');
  };
  await add('demo-build');
  await expect(kind).toHaveText('Plain text');
  await kind.click();
  await page.keyboard.type('pyth');
  await page.keyboard.press('Enter');
  await expect(kind).toHaveText('Python');
  // The shortcut that makes one unmakes one, whatever language that is in.
  const other = textOf(page).locator('.ed-code', { hasText: 'frozen-lockfile' });
  await expect(other.locator('.ed-code-kind')).toHaveText('Dockerfile');
  // It stays where it is while a hand comes for it.
  await page.mouse.move(2, 2);
  const at = (await other.locator('.ed-code-kind').boundingBox())!.x;
  await other.hover();
  await expect(other.getByRole('button', { name: 'Copy' })).toHaveCSS('opacity', '1');
  expect((await other.locator('.ed-code-kind').boundingBox())!.x).toBe(at);
  await other.locator('pre').click();
  await page.keyboard.press('ControlOrMeta+Shift+Backslash');
  await expect(other).toHaveCount(0);
  // It is known in every text.
  await add('demo-recipe');
  await expect(kind).toHaveText('Python');
});

test('the line under a cover is one text, whose picture it is included', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  const line = page.getByRole('textbox', { name: 'Cover caption' });
  await expect(line).toHaveText('Photo by Surya Krishna / Unsplash');
  await line.focus();
  await page.keyboard.press('Home');
  await page.keyboard.type('A quiet street · ');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.reload();
  await expect(line).toHaveText('A quiet street · Photo by Surya Krishna / Unsplash');
  await expect(line.getByRole('link')).toHaveCount(2);
  await line.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(line).toHaveText('');
  // Taken out, it stays out.
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  await page.reload();
  await expect(line).toHaveText('');
});

test.describe('with pictures that are answered here', () => {
  // In WebKit a page with a service worker asks for them past the test.
  test.use({ serviceWorkers: 'block' });

  test('a tag gets a background, another one, and none, and each can be taken back', async ({ inside: page }) => {
    const body = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#468"/></svg>');
    await page.route('https://pictures.example/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body }));
    const choose = async (name: string) => {
      const panel = page.getByRole('dialog', { name: 'Choose a background' });
      await panel.getByRole('searchbox').fill(`https://pictures.example/${name}.svg`);
      await panel.getByRole('button', { name: 'Use', exact: true }).click();
      await expect(panel).toBeHidden();
    };
    await page.goto('/tags');
    const rows = page.locator('.tag-list li');
    const row = rows.first();
    await expect(row).toBeVisible();
    // No column of empty places while no tag has one.
    await expect(page.locator('.tag-picture')).toHaveCount(0);
    await row.hover();
    await row.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Choose a background' }).click();
    await choose('sea');
    await expect(row.locator('img.tag-picture')).toHaveAttribute('src', /sea/u);
    await expect(page.locator('.tag-picture')).toHaveCount(await rows.count());

    await row.getByRole('link').click();
    const shown = page.locator('.tag-fields img.tag-picture');
    await expect(shown).toHaveAttribute('src', /sea/u);
    await page.getByRole('button', { name: 'Change background' }).click();
    await choose('hill');
    await expect(shown).toHaveAttribute('src', /hill/u);
    await page.getByRole('button', { name: 'Remove background' }).click();
    await expect(shown).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).last().click();
    await expect(shown).toHaveAttribute('src', /hill/u);
  });

  test('a cover is seen whole, whatever its shape, and nothing moves when it comes', async ({ inside: page }) => {
    /** Drawn here, so that it says how large it is and lies nowhere. */
    const drawn = (w: number, h: number) => page.evaluate(([w, h]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
      canvas.getContext('2d')!.fillRect(0, 0, w!, h!);
      return canvas.toDataURL('image/png').split(',')[1]!;
    }, [w, h]);
    const cover = page.locator('.cover img');
    const seen = () => cover.evaluate((image: HTMLImageElement) => {
      const { width, height } = image.getBoundingClientRect();
      return { off: Math.abs(width / height / (image.naturalWidth / image.naturalHeight) - 1), width, height, room: image.parentElement!.clientWidth };
    });
    for (const [name, w, h] of [['wide', 1600, 840], ['band', 1500, 400], ['tall', 600, 1500]] as const) {
      const body = Buffer.from(await drawn(w, h), 'base64');
      // It takes its time, as one does that comes from far away.
      await page.route(`https://pictures.example/${name}.png`, async (route) => { await new Promise((done) => { setTimeout(done, 250); }); await route.fulfill({ contentType: 'image/png', body }); });
      await page.goto('/p/demo-build');
      await cover.hover();
      await page.locator('.cover').getByRole('button', { name: 'Replace' }).click();
      const panel = page.getByRole('dialog', { name: 'Choose a cover' });
      await panel.getByRole('searchbox').fill(`https://pictures.example/${name}.png`);
      await panel.getByRole('button', { name: 'Use', exact: true }).click();
      await expect(cover).toHaveAttribute('src', new RegExp(name, 'u'));
      await expect.poll(async () => (await seen()).off).toBeLessThan(0.01);
      const { width, height, room } = await seen();
      if (name === 'tall') expect(height).toBeLessThanOrEqual(800 * 0.6 + 1);
      else expect(width).toBeCloseTo(room, 0);
      await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

      // Opened anew, by a browser that has never seen it.
      await page.addInitScript(() => {
        const tops: number[] = [];
        Object.assign(window, { tops });
        const look = () => {
          const title = document.querySelector('.column h1');
          if (title && getComputedStyle(title).opacity === '1') tops.push(Math.round(title.getBoundingClientRect().top));
          requestAnimationFrame(look);
        };
        look();
      });
      await page.reload();
      await expect(textOf(page)).toBeVisible();
      await expect.poll(async () => (await seen()).off).toBeLessThan(0.01);
      expect(await page.evaluate(() => [...new Set((window as unknown as { tops: number[] }).tops)])).toHaveLength(1);
    }
  });
});

test('the key for a link works at once on a word just chosen', async ({ inside: page }) => {
  await page.goto('/p/demo-trip');
  const line = textOf(page).locator('p').nth(1);
  await line.click();
  await expect(textOf(page)).toBeFocused();
  // In one breath, before anything is drawn anew: a slow browser hands over the two like this.
  await line.evaluate((el) => {
    const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
    getSelection()!.setBaseAndExtent(words, 4, words, 8);
    const mac = navigator.platform.startsWith('Mac');
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', keyCode: 75, metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toHaveAttribute('data-mode', 'link');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('what is not wanted goes, and stays gone', async ({ inside: page }) => {
  await page.goto('/settings/write');
  const asks = page.locator('.sets .ask');
  await expect(asks).toHaveCount(1);
  const shown = page.locator('[data-name="Show"]').getByRole('button');
  await expect(shown).toHaveText('All');
  await shown.click();
  await page.getByRole('menuitemcheckbox', { name: 'Floating tools' }).click();
  await expect(shown).toHaveText('Word count and agent changes');
  await page.keyboard.press('Escape');
  await page.goto('/settings/look');
  await page.getByRole('switch', { name: 'Help buttons' }).click();
  await page.getByRole('button', { name: 'Titles only' }).click();
  await page.goto('/settings/write');
  await expect(shown).toHaveText('Word count and agent changes');
  await expect(asks).toHaveCount(0);
  await page.goto('/s/default');
  await expect(page.locator('.entry-title').first()).toBeVisible();
  await expect(page.locator('.entry-opening:visible')).toHaveCount(0);

  await page.goto('/p/demo-trip');
  // On a word: the middle of these two lines lies between them, and the second ends before it.
  await textOf(page).locator('p').nth(1).dblclick({ position: { x: 40, y: 12 } });
  const bar = page.getByRole('toolbar', { name: 'Formatting' });
  // The shortcut for a link still has its field.
  await page.keyboard.press('ControlOrMeta+k');
  await expect(bar).toHaveAttribute('data-mode', 'link');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.ed-insert')).toHaveCount(0);
});

test('in focus mode the line that is written stays where it is', async ({ inside: page }) => {
  await page.goto('/settings/write');
  await page.locator('[data-name="Focus mode"]').getByRole('button').click();
  await page.getByRole('menuitemradio', { name: 'Sentence' }).click();
  await page.goto('/p/demo-trip');
  await textOf(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  // As when pictures further up are still on their way.
  await page.evaluate(() => { let grown = 0; setInterval(() => { document.querySelector<HTMLElement>('.meta')!.style.paddingBottom = `${grown += 3}px`; }, 40); });
  const line = async (words: string) => {
    await page.keyboard.press('Enter');
    await page.keyboard.type(words);
    // It glides there.
    await page.waitForTimeout(500);
    return (await textOf(page).getByText(words).boundingBox())!.y;
  };
  const first = await line('The first of them.');
  for (const words of ['Then the second.', 'And a third.']) expect(Math.abs(await line(words) - first)).toBeLessThan(4);
  // The others have stepped back.
  await expect(textOf(page).locator('.now').first()).toContainText('And a third.');
  await expect(textOf(page).locator('.now', { hasText: 'second' })).toHaveCount(0);

  // All around the text is out of sight while somebody types, and back when they reach for it.
  const around = page.locator('.side > nav, .head, .outline');
  const seen = (opacity: string) => Promise.all([0, 1, 2].map((n) => expect(around.nth(n)).toHaveCSS('opacity', opacity)));
  await seen('0');
  await page.mouse.move(400, 400);
  await page.mouse.move(460, 430, { steps: 4 });
  await seen('1');
  await page.keyboard.type('More.');
  await seen('0');
  // What opens by a key is there to be seen.
  await page.keyboard.press('ControlOrMeta+.');
  await seen('1');
});

test('a model is chosen under settings, by its maker or by its address, and no key is kept in the demo', async ({ inside: page }) => {
  await page.goto('/settings/ai');
  const row = (name: string) => page.locator(`.sets [data-name="${name}"]`);
  await expect(page.getByRole('button', { name: 'OpenAI' })).toHaveAttribute('aria-pressed', 'true');
  await expect(row('Base URL')).toHaveCount(0);
  await page.getByRole('button', { name: 'Claude' }).click();
  await expect(row('API Token').getByRole('link', { name: 'Get a key' })).toHaveAttribute('href', /claude/u);
  await page.getByRole('button', { name: 'Custom' }).click();
  // The page is drawn a moment after the press, and until then the row of the one before stands there.
  await expect(row('Base URL')).toBeVisible();
  // There is no list of what it has.
  await row('Model').getByRole('textbox').fill('small');
  await page.keyboard.press('Enter');
  await row('API Token').getByLabel('API Token').fill('made-up');
  await page.keyboard.press('Enter');
  await expect(page.getByText('The demo keeps no API tokens')).toBeVisible();
  await row('Base URL').getByRole('textbox').fill('https://example.com/v1');
  await page.keyboard.press('Enter');
  await expect(page.getByText('The demo asks no service of your own')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true');
  await expect(row('Model').getByRole('textbox')).toHaveValue('small');
  await expect(row('Connection')).toHaveCount(0);
});

test('what is read out is ticked in one menu', async ({ inside: page }) => {
  await page.goto('/settings/speech');
  const range = page.locator('[data-name="What is read"]').getByRole('button');
  const tick = (name: string) => page.getByRole('menuitemcheckbox', { name }).click();
  await expect(range).toHaveText('Text and title');
  await range.click();
  // The menu stays for the next one.
  await tick('Captions');
  await tick('Tables');
  await expect(range).toHaveText('Text and 3 more');
  await tick('Title');
  await page.keyboard.press('Escape');
  // Seen at once, and sent one after another: a page read again before the last has gone would not have it.
  await expect.poll(() => page.evaluate(() => fetch('/api/speech').then((answer) => answer.json()).then(({ choice }) => choice.reads.title))).toBe(false);
  await page.reload();
  await expect(range).toHaveText('Text and 2 more');
});

test('a shortcut gets other keys, and the usual ones back', async ({ inside: page }) => {
  page.setDefaultTimeout(4000);
  const own = (name: string) => page.locator(`.set-row[data-name="${name}"] .key-own`);
  const has = (name: string, keys: string) => expect(own(name)).toHaveAccessibleName(`${name} ${keys}`);
  const give = async (name: string, ...keys: string[]) => { await own(name).click(); for (const key of keys) await page.keyboard.press(key); };
  // The guide leads there.
  await page.keyboard.press('Escape');
  await page.keyboard.press('?');
  await page.getByRole('button', { name: 'Change shortcuts' }).click();
  await expect(page).toHaveURL(/\/settings\/keys$/u);
  await expect(page.getByRole('button', { name: 'Restore defaults' })).toHaveCount(0);

  await give('Bold', 'Control+Alt+b');
  await has('Bold', 'Ctrl Alt B');
  await give('Sidebar', 'Escape');
  await has('Sidebar', 'Ctrl \\');
  await expect(page).toHaveURL(/\/settings\/keys$/u);
  // A letter alone would be written, and what copies goes on copying.
  await give('Underline', 'u');
  await expect(page.getByText('Add Ctrl or Alt')).toBeVisible();
  await give('Underline', 'Control+c');
  await expect(page.getByText('Ctrl C cannot be used')).toBeVisible();
  await has('Underline', 'Ctrl U');
  // Whoever has them already can change places.
  await give('Italic', 'Control+Shift+h');
  await expect(page.getByText('Ctrl Shift H is for “Highlight”')).toBeVisible();
  await has('Italic', 'Ctrl I');
  await page.getByRole('button', { name: 'Swap' }).click();
  await has('Italic', 'Ctrl Shift H');
  await has('Highlight', 'Ctrl I');
  // One after the other.
  await give('All posts', 'q', 'a');
  await has('All posts', 'Q A');
  await give('New post or note', 'Control+Shift+o');
  await has('New post or note', 'Ctrl Shift O');
  // The server has it all, and a browser that forgot hears it from there.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('prefs-unsent'))).toBeNull();
  await page.evaluate(() => localStorage.removeItem('prefs'));

  await page.reload();
  await has('Bold', 'Ctrl Alt B');
  await page.keyboard.press('q');
  await page.keyboard.press('a');
  await expect(page).not.toHaveURL(/settings/u);
  await page.goto('/p/demo-start');
  const line = textOf(page).locator('p', { hasText: 'Written by hand' });
  await textOf(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Written by hand');
  await expect(line).toHaveCount(1);
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('Control+b');
  await expect(line.locator('strong')).toHaveCount(0);
  await page.keyboard.press('Control+Alt+b');
  await expect(line.locator('strong')).not.toHaveCount(0);
  await page.keyboard.press('Control+i');
  await expect(line.locator('mark')).not.toHaveCount(0);
  await expect(line.locator('em')).toHaveCount(0);

  await page.goto('/settings/keys');
  await page.locator('.set-row[data-name="Bold"]').getByRole('button', { name: 'Restore' }).click();
  await has('Bold', 'Ctrl B');
  await has('Italic', 'Ctrl Shift H');
  await page.getByRole('button', { name: 'Restore defaults' }).click();
  await has('Italic', 'Ctrl I');
  await has('All posts', 'G A');
  await expect(page.getByRole('button', { name: 'Restore defaults' })).toHaveCount(0);
});

test('what was changed goes back to how it was for everybody, and that can be undone', async ({ inside: page }) => {
  await page.goto('/settings/write');
  const leading = page.getByRole('slider', { name: 'Line height' });
  const back = page.getByRole('button', { name: 'Restore defaults' });
  await expect(leading).toHaveValue('1.75');
  await expect(back).toHaveCount(0);
  await leading.press('ArrowRight');
  await page.getByRole('switch', { name: 'First-line indent' }).click();
  await back.click();
  await expect(leading).toHaveValue('1.75');
  await expect(page.getByRole('switch', { name: 'First-line indent' })).not.toBeChecked();
  await expect(back).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(leading).toHaveValue('1.8');
  await expect(page.getByRole('switch', { name: 'First-line indent' })).toBeChecked();
  await back.click();
  await expect(leading).toHaveValue('1.75');
});

test('a space is dragged to where somebody wants it', async ({ inside: page }) => {
  await page.goto('/p/demo-build');
  const spaces = page.locator('.side-space > .side-row');
  const notes = page.locator('.side-space > a[href="/s/demo-notes"]');
  const order = () => spaces.evaluateAll((all) => all.map((row) => row.getAttribute('href')));
  await notes.waitFor();
  const before = await order();
  expect(before[0]).toBe('/');
  await notes.dragTo(spaces.first(), { targetPosition: { x: 60, y: 4 } });
  const after = ['/s/demo-notes', ...before.filter((href) => href !== '/s/demo-notes')];
  await expect.poll(order).toEqual(after);

  // Where it lies already, and in a text, nothing comes of it.
  const text = page.locator('.ed-host [contenteditable=true]').first();
  await expect(text).toContainText('Every push took nine minutes to build.');
  const words = await text.innerText();
  await notes.dragTo(text);
  expect(await text.innerText()).toBe(words);
  expect(await order()).toEqual(after);

  await page.reload();
  await notes.waitFor();
  await expect.poll(order).toEqual(after);
  // The first site goes both ways like any other.
  await spaces.nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move up' }).click();
  await expect.poll(order).toEqual(before);
});

test('all spaces lie side by side, are worked in there, and are the first page for who wants that', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'All spaces' }).click();
  await expect(page).toHaveURL(/\/spaces$/u);
  const room = (name: string) => page.getByRole('region', { name, exact: true });
  const titles = (name: string) => room(name).getByRole('heading', { level: 3 }).allTextContents();
  await expect(room('Notes').getByRole('heading', { level: 3 }).first()).toBeVisible();
  await expect(page.locator('.side')).toBeHidden();
  // The names of the spaces are where the sidebar has them, and nothing is wider than the window.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Each has its day.
  await expect(room('Diary').locator('.room-row time')).toHaveCount(await room('Diary').getByRole('listitem').count());
  // The cover of a post is there for the pointer, and in nobody's way.
  await expect(page.locator('.hover-cover.is-visible')).toHaveCount(0);
  await room('Posts').locator('[data-cover]').first().hover();
  await expect(page.locator('.hover-cover.is-visible')).toBeVisible();
  // A note goes into another space by hand, and it is shown where it will lie.
  const [moved] = await titles('Notes');
  await room('Notes').getByRole('listitem').first().hover();
  await expect(page.locator('.hover-cover.is-visible')).toHaveCount(0);
  await page.mouse.down();
  await room('Diary').getByRole('heading', { level: 2 }).hover();
  await room('Diary').getByRole('heading', { level: 2 }).hover();
  await expect(room('Diary').locator('.room-row[data-drop]')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => titles('Diary')).toContain(moved!);
  expect(await titles('Notes')).not.toContain(moved!);
  // Whether it is said how they begin is up to each space.
  const says = (name: string) => room(name).locator('.room-text p:not([data-unread])');
  const say = async (name: string, what = 'Show excerpts') => {
    await room(name).getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitemcheckbox', { name: what }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  await expect(says('Posts')).toHaveCount(0);
  await say('Posts');
  await expect(says('Posts').first()).toBeVisible();
  await expect(says('Notes').first()).toBeVisible();
  await say('Notes');
  await expect(says('Notes')).toHaveCount(0);
  await say('Notes', 'Show dates');
  await expect(room('Notes').locator('time')).toHaveCount(0);
  await expect(room('Posts').locator('time').first()).toBeVisible();
  // Escape folds it up, and the keys unfold it again.
  await page.keyboard.press('Escape');
  await expect(page.locator('.side')).toBeVisible();
  await expect(page).not.toHaveURL(/\/spaces$/u);
  await page.keyboard.press('g');
  await page.keyboard.press('h');
  await expect(page).toHaveURL(/\/spaces$/u);
  // A new one is named where it lies.
  await page.getByRole('main').getByRole('button', { name: 'New space' }).click();
  await page.getByRole('menuitem', { name: 'Notes' }).click();
  await page.keyboard.type('Recipes');
  await page.keyboard.press('Enter');
  await expect(room('Recipes')).toBeVisible();
  // A day is written as whoever is here likes it.
  await page.goto('/settings/look');
  await page.locator('[data-name="Date format"]').getByRole('button').click();
  await page.getByRole('menuitemradio', { name: /^\d{4}-\d\d-\d\d$/u }).click();
  await page.goto('/spaces');
  await expect(room('Posts').locator('time').first()).toHaveText(/^\d{4}-\d\d-\d\d$/u);
  // From now on it is what Inkstone opens with.
  await page.locator('.head').getByRole('button', { name: 'Ada' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Use as home' }).click();
  await page.goto('about:blank');
  await page.goto('/');
  await expect(page).toHaveURL(/\/spaces$/u);
  await expect(room('Recipes')).toBeVisible();
});

test.describe('the sidebar that was put away', () => {
  // Things move here as they do for most people: at the edge of the window it once came and went for as long as the pointer lay there.
  test.beforeEach(({ inside: page }) => page.emulateMedia({ reducedMotion: 'no-preference' }));
  // There is one, whatever is under it.
  const button = (page: Page) => page.getByRole('button', { name: /^(?:Open|Hide) sidebar$/u });
  const search = (page: Page) => page.locator('.side .side-search');
  const away = async (page: Page) => {
    await button(page).click();
    await page.mouse.move(700, 500);
    await expect(button(page)).toHaveAccessibleName('Open sidebar');
    await settled(page);
  };
  const settled = (page: Page) => page.evaluate(() => Promise.all(document.querySelector('.app')!.getAnimations({ subtree: true }).filter(({ timeline }) => timeline === document.timeline).map(({ finished }) => finished.catch(() => undefined))));
  /** How often it comes out or goes while something is done. */
  const turns = async (page: Page, run: () => Promise<unknown>) => {
    const seen = await page.evaluateHandle(() => {
      const watch = new MutationObserver((all) => { counted.turns += all.length; });
      const counted = { turns: 0 };
      watch.observe(document.querySelector('.app')!, { attributes: true, attributeFilter: ['data-peek'] });
      return counted;
    });
    await run();
    return seen.evaluate(({ turns: all }) => all);
  };

  test('comes out while the mouse is on its button, stays while it is used, and goes after that', async ({ inside: page }) => {
    await away(page);
    // The edge of the window does nothing, and neither does coming across the button.
    expect(await turns(page, async () => {
      for (const x of [1, 6]) { await page.mouse.move(x, 400); await page.waitForTimeout(600); }
      const { x, y } = (await button(page).boundingBox())!;
      await page.mouse.move(x + 10, y + 10);
      await page.mouse.move(700, 500);
      await page.waitForTimeout(400);
    })).toBe(0);
    expect(await turns(page, async () => {
      await button(page).hover();
      await expect(search(page)).toBeInViewport();
      await page.waitForTimeout(1200);
      // What the button does is seen, so no words lie over it.
      await expect(page.locator('.tip')).toHaveCount(0);
      // On the way into it, at the edge of the window beside it, and back.
      await page.locator('.side').getByRole('link', { name: 'Drafts' }).first().hover();
      await page.waitForTimeout(500);
      await page.mouse.move(2, 400);
      await page.waitForTimeout(500);
      await button(page).hover();
      await page.waitForTimeout(500);
    })).toBe(1);
    await page.mouse.move(700, 500);
    await expect(search(page)).not.toBeInViewport();
    // With the keys nothing comes out by itself.
    await button(page).focus();
    await page.waitForTimeout(400);
    await expect(search(page)).not.toBeInViewport();
  });

  test('stays while a menu hangs from it or something is written in it, and goes with Escape', async ({ inside: page }) => {
    await away(page);
    await button(page).hover();
    await page.locator('.side').getByRole('button', { name: 'Help' }).click();
    await page.mouse.move(700, 300);
    await page.waitForTimeout(600);
    await expect(search(page)).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('.hang')).toHaveCount(0);
    await expect(search(page)).toBeInViewport();
    await page.mouse.move(710, 310);
    await expect(search(page)).not.toBeInViewport();
    // Not again until the pointer comes anew.
    await button(page).hover();
    await expect(search(page)).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(search(page)).not.toBeInViewport();
    await button(page).hover({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(400);
    await expect(search(page)).not.toBeInViewport();

    await page.goto('/settings/look');
    await button(page).hover();
    await search(page).getByRole('textbox').click();
    await page.keyboard.type('date');
    await page.mouse.move(700, 500);
    await page.waitForTimeout(600);
    await expect(search(page)).toBeInViewport();
    // First what is written, then the sidebar, and the settings are still open.
    await page.keyboard.press('Escape');
    await expect(search(page).getByRole('textbox')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(search(page)).not.toBeInViewport();
    await expect(button(page)).toBeFocused();
    await expect(page).toHaveURL(/\/settings\/look$/u);
  });

  test('is opened for good from there without moving, and by a click that waits for nothing', async ({ inside: page }) => {
    await away(page);
    const row = page.locator('.side').getByRole('link', { name: 'Drafts' }).first();
    await button(page).hover();
    await expect(search(page)).toBeInViewport();
    await settled(page);
    const at = (await row.boundingBox())!;
    // Where the button is, though the sidebar lies there by now.
    const places = row.evaluate(async (element) => {
      const seen = new Set<string>();
      for (const until = performance.now() + 700; performance.now() < until; await new Promise(requestAnimationFrame)) { const { x, y } = element.getBoundingClientRect(); seen.add(`${x} ${y}`); }
      return [...seen];
    });
    await page.mouse.down();
    await page.mouse.up();
    expect(await places).toEqual([`${at.x} ${at.y}`]);
    await page.mouse.move(700, 500);
    await page.waitForTimeout(600);
    await expect(search(page)).toBeInViewport();
    await expect(button(page)).toHaveAccessibleName('Hide sidebar');
    expect((await page.getByRole('main').boundingBox())!.x).toBeGreaterThan(at.x + at.width);
    await away(page);
    await button(page).click();
    await page.mouse.move(700, 500);
    await page.waitForTimeout(600);
    await expect(search(page)).toBeInViewport();
  });

  test('has one button, which stays under the pointer whatever it does, and looks the same out for a look as open', async ({ inside: page }) => {
    // Every word and sign of it that is seen, and where.
    const looks = () => page.locator('.side').evaluate((side) => [...side.querySelectorAll('.icon, .logo, span, kbd')]
      .filter((one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((one) => { const { x, y, width, height } = one.getBoundingClientRect(); return [one.textContent, x, y, width, height].join(' '); }));
    const place = (await button(page).boundingBox())!;
    /** It is there, seen, on top and in use. */
    const under = async (name: string) => {
      await expect(button(page)).toHaveAccessibleName(name);
      expect(await button(page).boundingBox()).toEqual(place);
      await expect(button(page)).toBeFocused();
      // Not while the browser shows pictures of both pages, as it does where the sidebar unfolds.
      await expect.poll(() => button(page).evaluate((element) => element.matches(':hover') && element.checkVisibility({ opacityProperty: true }))).toBe(true);
    };
    const press = async () => { await page.mouse.down(); await page.mouse.up(); await settled(page); };
    for (const where of ['', '/settings']) {
      if (where) { await page.goto(where); await page.locator('.side').getByRole('button', { name: 'Settings' }).waitFor(); }
      await page.mouse.move(700, 500);
      await settled(page);
      const open = await looks();
      expect(open.length).toBeGreaterThan(5);
      await button(page).hover();
      await press();
      await under('Open sidebar');
      // Whoever has just put it away does not call it by staying there.
      await page.mouse.move(place.x + 20, place.y + 20);
      await page.waitForTimeout(400);
      await expect(page.locator('.app')).not.toHaveAttribute('data-peek');
      // What the page begins with is beside it, and not under it.
      const first = await page.locator('.sheet > .head > *').first().boundingBox();
      if (first) expect(first.x).toBeGreaterThanOrEqual(place.x + place.width);
      await page.mouse.move(700, 500);
      await button(page).hover();
      await expect(page.locator('.app')).toHaveAttribute('data-peek');
      await expect.poll(looks).toEqual(open);
      await under('Open sidebar');
      await press();
      await under('Hide sidebar');
      expect(await looks()).toEqual(open);
      await press();
      await under('Open sidebar');
      await press();
      await under('Hide sidebar');
    }
    // Over all the spaces it is the same one.
    await page.goto('/spaces');
    await expect(button(page)).toHaveCount(1);
    expect(await button(page).boundingBox()).toEqual(place);
    await button(page).click();
    await expect(search(page)).toBeInViewport();
    await under('Hide sidebar');
  });
});

test('what nobody needs is unticked in the settings: rows of the sidebar and of the insert menu', async ({ inside: page }) => {
  const side = page.locator('.side');
  const drafts = side.getByRole('link', { name: 'Drafts' });
  const notes = side.locator('a[href="/s/demo-notes"]');
  const offered = page.getByRole('listbox', { name: 'Insert' }).getByRole('option');
  const row = (name: string) => offered.filter({ has: page.getByText(name, { exact: true }) });
  const pick = async (of: string, names: string[], says: string) => {
    const button = page.locator(`[data-name="${of}"]`).getByRole('button');
    await button.click();
    // The menu stays for the next one.
    for (const name of names) await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(button).toHaveText(says);
  };
  const ask = async () => {
    await textOf(page).focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/');
  };
  await page.goto('/settings/look');
  await pick('Sidebar', ['Drafts', 'Tags'], '2 hidden');
  await pick('Insert menu', ['Gallery', 'Video'], '2 hidden');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('prefs-unsent'))).toBeNull();

  await page.goto('/p/demo-start');
  await notes.waitFor();
  await expect(drafts).toHaveCount(0);
  await expect(side.getByRole('link', { name: 'Tags' })).toHaveCount(0);
  await ask();
  await expect(offered.nth(1)).toHaveText(/Heading 1/u);
  await page.keyboard.type('gallery');
  await expect(row('Gallery')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await page.goto('/settings/look');
  await pick('Sidebar', ['Drafts', 'Tags'], 'All');
  await pick('Insert menu', ['Gallery', 'Video'], 'All');
  await page.goto('/p/demo-start');
  await expect(drafts.first()).toBeVisible();
  await ask();
  await expect(offered.nth(1)).toHaveText('Gallery');
});

test('a button over a text is under More instead, once it is unticked in the settings', async ({ inside: page }) => {
  const bar = page.locator('.head-end');
  const more = bar.getByRole('button', { name: 'More' });
  const pick = async (names: string[], says: string) => {
    await page.goto('/settings/look');
    const button = page.locator('[data-name="Top bar"]').getByRole('button');
    await button.click();
    for (const name of names) await page.getByRole('menuitemcheckbox', { name, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(button).toHaveText(says);
    await page.goto('/p/demo-start');
    await more.waitFor();
  };
  // Two of them are there from the start.
  await pick(['Preview', 'Side panel'], '4 hidden');
  await expect(bar.getByRole('button')).toHaveCount(2);
  await more.click();
  const items = page.getByRole('menuitem');
  await expect(items.first()).toHaveText(/Preview/u);
  for (const name of [/^Share/u, /^Side panel/u, /^Find/u]) await expect(items.filter({ hasText: name })).toHaveCount(1);
  await items.filter({ hasText: /^Side panel/u }).click();
  await expect(page.locator('.desk')).toHaveAttribute('data-side', 'panel');
  // The way back is over the preview itself.
  await more.click();
  await items.first().click();
  await page.locator('.views').getByRole('button', { name: 'Back to writing' }).click();
  await expect(page.locator('.views')).toHaveCount(0);
  // Its key does what it did.
  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.locator('.find input').first()).toBeFocused();

  await pick(['Preview', 'Side panel', 'Find and replace', 'Share'], 'All');
  for (const name of ['Preview', 'Find and replace', 'Share', 'Hide side panel']) await expect(bar.getByRole('button', { name })).toBeVisible();
  // What is in sight on the page is not in the menu a second time.
  await more.click();
  await expect(items.first()).toHaveText(/Copy link/u);
  for (const name of [/^Find/u, /^Publish/u, /^Rename/u, /^Defer/u]) await expect(items.filter({ hasText: name })).toHaveCount(0);
});

test('what was used last is near, and what was folded stays folded, in every browser', async ({ inside: page }) => {
  const offered = page.getByRole('listbox', { name: 'Insert' }).getByRole('option');
  const ask = async () => {
    await textOf(page).focus();
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/');
  };
  await page.goto('/p/demo-trip');
  await textOf(page).waitFor();
  await ask();
  await expect(offered.first()).toHaveText('Picture');
  for (const name of ['Divider', 'Callout']) {
    await offered.filter({ hasText: name }).click();
    await ask();
  }
  // In the order of the menu, and not of their use.
  await expect(offered.nth(0)).toHaveText('Callout');
  await expect(offered.nth(1)).toHaveText(/^Divider/u);
  await expect(offered.nth(2)).toHaveText('Picture');
  await expect(offered.nth(2)).toHaveAttribute('data-apart', 'true');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByRole('button', { name: 'Phone' }).click();
  await page.getByRole('button', { name: 'Back to writing' }).first().click();
  const notes = page.locator('.side-group', { has: page.locator('a[href="/s/demo-notes"]') });
  await notes.locator('.side-space').hover();
  await notes.locator('.side-space [aria-expanded]').click();
  await expect(notes.locator('.side-note')).toHaveCount(0);
  // Until the server has all of it.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('prefs-unsent'))).toBeNull();

  await page.evaluate(() => localStorage.clear());
  await page.goto('/p/demo-build');
  await textOf(page).waitFor();
  await expect(notes.locator('.side-space [aria-expanded]')).toHaveAttribute('aria-expanded', 'false');
  await ask();
  await expect(offered.first()).toHaveText('Callout');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('button', { name: 'Phone' })).toHaveAttribute('aria-pressed', 'true');
});

test('a browser that forgot begins as it was left', async ({ inside: page }) => {
  await page.goto('/settings/look');
  await page.getByRole('button', { name: 'Dark' }).click();
  await page.getByRole('button', { name: 'Large' }).click();
  const told = page.waitForResponse((answer) => answer.url().endsWith('/api/account/prefs') && answer.request().method() === 'PATCH');
  await page.getByRole('separator', { name: 'Width' }).focus();
  await page.keyboard.press('ArrowRight');
  await told;
  await page.waitForTimeout(600);
  // As Safari does after a week: all that was written by scripts is gone, and the sign-in is still there.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('.side').waitFor();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-scale', 'large');
  await expect(page.getByRole('separator', { name: 'Width' })).toHaveAttribute('aria-valuenow', '264');
});

test('a text is seen on pages while it is written, and saved as a PDF', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.locator('.views').getByRole('button', { name: 'PDF' }).click();
  const first = page.getByRole('img', { name: /^Page 1 of \d+$/u });
  await expect(first).toBeVisible({ timeout: 30_000 });
  // Drawn, and again with what is written now.
  const ink = () => first.evaluate((canvas: HTMLCanvasElement) => {
    const small = document.createElement('canvas');
    small.width = 80; small.height = 113;
    const pen = small.getContext('2d')!;
    pen.drawImage(canvas, 0, 0, 80, 113);
    return pen.getImageData(0, 0, 80, 113).data.reduce((sum, value) => sum + 255 - value, 0);
  });
  await expect.poll(ink).toBeGreaterThan(1000);
  const before = await ink();
  await textOf(page).click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.insertText('Many more words than there were, so that the page is another one. '.repeat(4));
  await expect.poll(ink).not.toBe(before);
  // Set up otherwise, the page has another shape.
  const shape = () => first.evaluate((canvas) => canvas.clientHeight / canvas.clientWidth);
  expect(await shape()).toBeCloseTo(297 / 210, 1);
  await page.getByRole('button', { name: 'Page setup' }).click();
  await page.getByRole('button', { name: 'A4' }).click();
  await page.getByRole('menuitemradio', { name: 'Letter' }).click();
  await expect.poll(shape).toBeCloseTo(279.4 / 215.9, 2);
  await page.getByRole('switch', { name: 'Two columns' }).click();
  await expect(page.getByRole('switch', { name: 'Two columns' })).toBeChecked();
  // A look brings its own measures, and leaves alone what somebody chose.
  const plain = await ink();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await expect.poll(ink).not.toBe(plain);
  await expect(page.getByRole('switch', { name: 'Two columns' })).toBeChecked();
  await page.keyboard.press('Escape');
  const saved = page.waitForEvent('download');
  await page.locator('.views').getByRole('button', { name: 'Download' }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.pdf$/u);

  // The next one begins as this one was set up, but for what was only about this text.
  const there = page.url();
  await page.locator('.side').getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(there);
  await textOf(page).fill('Another text.');
  await page.getByRole('button', { name: 'Preview', exact: true }).first().click();
  await page.locator('.views').getByRole('button', { name: 'PDF' }).click();
  await page.getByRole('button', { name: 'Page setup' }).click();
  await expect(page.getByRole('button', { name: 'Letter' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('switch', { name: 'Two columns' })).not.toBeChecked();
});

test('a paper from Typst comes in, and an SVG in it is drawn on its page', async ({ inside: page }) => {
  // Drawn by the page, since a worker can't draw an SVG.
  await page.route('**/img/none.png', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>' }));
  await page.route('**/api/pages/*/picture?*', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><path d="M0 0h800v600H0z"/></svg>' }));
  await page.goto('/settings/data');
  await page.getByRole('button', { name: 'Typst' }).waitFor();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'paper.typ', mimeType: 'text/plain', buffer: Buffer.from('#set document(title: "Brought along")\n= One\nIt rains $x^2$.\n#figure(image("img/none.png", width: 80%), caption: [Gone])\n') });
  await page.getByRole('button', { name: /^Import/u }).last().click();
  await expect(page.getByText('Imported 1 post')).toBeVisible();
  await page.goto('/drafts');
  await page.getByRole('main').getByRole('link', { name: 'Brought along' }).click();
  await expect(textOf(page)).toContainText('It rains');
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.locator('.views').getByRole('button', { name: 'PDF' }).click();
  // The picture is black, and as wide as most of the page.
  const dark = () => page.getByRole('img', { name: 'Page 1 of 1' }).evaluate((canvas: HTMLCanvasElement) => {
    const small = document.createElement('canvas');
    small.width = 80; small.height = 113;
    const pen = small.getContext('2d')!;
    pen.drawImage(canvas, 0, 0, 80, 113);
    return pen.getImageData(0, 0, 80, 113).data.reduce((sum, value, at) => sum + (at % 4 < 3 && value < 40 ? 1 : 0), 0);
  });
  await expect.poll(dark, { timeout: 30_000 }).toBeGreaterThan(3000);
});

test('over a text there is a way back, and under its title only who and how far', async ({ inside: page }) => {
  await page.locator('.side').getByRole('link', { name: 'Drafts' }).first().click();
  await expect(page).toHaveURL(/\/drafts$/u);
  await page.locator('.entry', { hasText: 'roof' }).first().click();
  await expect(textOf(page)).toBeVisible();
  // How long it is stands in the corner, and what adds a cover comes with the pointer.
  await expect(page.locator('.length')).toHaveText(/^[\d,]+ words$/u);
  // Whose it is, and how far along.
  await expect(page.locator('.meta > *')).toHaveText(['Ada', 'Revising']);
  // Several can have written it: the menu waits for the next one.
  await page.locator('.meta').getByRole('button', { name: 'Author: Ada' }).click();
  for (const name of ['Wren', 'Emma']) await page.getByRole('menuitemcheckbox', { name }).click();
  await expect(page.getByRole('menuitemcheckbox', { checked: true })).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(page.locator('.meta > *').first()).toHaveText('Ada, Wren, and Emma');
  const add = page.getByRole('button', { name: 'Add cover' });
  await page.mouse.move(5, 5);
  await expect(add).toHaveCSS('opacity', '0');
  await page.getByRole('textbox', { name: 'Title', exact: true }).hover();
  await expect(add).toHaveCSS('opacity', '1');
  await add.click();
  await expect(page.getByRole('dialog', { name: 'Choose a cover' })).toBeVisible();
  await page.keyboard.press('Escape');
  // To the list it was opened from, not to all of them.
  await page.locator('.head').getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/drafts$/u);
});

test('what has an edge that one sees stands with it at the edge of what is over and under it', async ({ inside: page }) => {
  const from = async (of: Locator, end = false) => { const box = (await of.boundingBox())!; return end ? box.x + box.width : box.x; };
  for (const width of [1280, 834, 393]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/p/demo-build');
    await expect(page.locator('.meta > button').first()).toBeVisible();
    expect(await from(page.locator('.meta > button').first())).toBeCloseTo(await from(textOf(page)), 0);
  }
  await page.goto('/spaces');
  await expect(page.locator('.room-sheet').first()).toBeVisible();
  expect(await from(page.locator('.room-sheet').first())).toBeCloseTo(await from(page.locator('.head').getByRole('button').first()), 0);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/p/demo-build');
  const head = page.locator('.head');
  await expect(page.locator('.margin-top')).toBeVisible();
  expect(await from(page.locator('.margin-top'), true)).toBeCloseTo(await from(head.locator('.publish-button'), true), 0);
  await head.getByRole('button', { name: 'Show side panel' }).click();
  await expect.poll(async () => await from(page.locator('.strip button').first()) - await from(page.locator('.panel .trait-is .icon, .panel .trait-is .dot').first())).toBeCloseTo(0, 0);
});

test('drafts can do without saying how far along they are, and say it again', async ({ inside: page }) => {
  await page.goto('/p/demo-letter');
  await page.locator('.meta-state').click();
  await page.getByRole('menuitem', { name: 'Turn off status' }).click();
  await expect(page.locator('.meta-state')).toHaveCount(0);
  await page.goto('/settings/write');
  await page.locator('[data-name="Writing status"]').getByRole('button').click();
  await page.getByRole('menuitemcheckbox', { name: 'Posts' }).click();
  await page.goto('/p/demo-letter');
  await expect(page.locator('.meta-state')).toBeVisible();
});

test('a change made in the moment of leaving is kept, on a slow machine and with no line', async ({ inside: page, browserName }) => {
  await page.routeWebSocket(/sync/u, () => undefined);
  await page.goto('/settings/write');
  const kinds = page.locator('[data-name="Writing status"]').getByRole('button');
  await kinds.waitFor();
  // Only Chromium can be made slow.
  if (browserName === 'chromium') await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await kinds.click();
  const posts = page.getByRole('menuitemcheckbox', { name: 'Posts' });
  await expect(posts).toHaveAttribute('aria-checked', 'true');
  await Promise.all([page.waitForEvent('load'), posts.evaluate((row: HTMLElement) => { row.click(); location.reload(); })]);
  await kinds.click();
  await expect(posts).toHaveAttribute('aria-checked', 'false');
});

test('a change made in the moment of leaving is kept while the page is still putting by what it got', async ({ inside: page }) => {
  await page.routeWebSocket(/sync/u, () => undefined);
  await page.goto('/settings/write');
  const kinds = page.locator('[data-name="Writing status"]').getByRole('button');
  await kinds.click();
  const posts = page.getByRole('menuitemcheckbox', { name: 'Posts' });
  await expect(posts).toHaveAttribute('aria-checked', 'true');
  // As with much to put by on a slow disk: what comes next has to wait until all of that is done.
  await page.evaluate(async () => {
    const [{ name }] = (await indexedDB.databases()).filter((one) => !/-(?:late|files)$/u.test(one.name!)) as [{ name: string }];
    const db = await new Promise<IDBDatabase>((resolve) => { const asked = indexedDB.open(name); asked.onsuccess = () => resolve(asked.result); });
    const store = db.transaction('pending', 'readwrite').objectStore('pending');
    await new Promise<void>((resolve) => { const on = () => { store.count().onsuccess = on; resolve(); }; on(); });
  });
  await Promise.all([page.waitForEvent('load'), posts.evaluate((row: HTMLElement) => { row.click(); location.reload(); })]);
  await kinds.click();
  await expect(posts).toHaveAttribute('aria-checked', 'false');
});

test('the last letters typed before leaving are kept, on a slow machine and with no line', async ({ inside: page, browserName }) => {
  await page.routeWebSocket(/sync/u, () => undefined);
  await page.goto('/p/demo-start');
  await textOf(page).click();
  if (browserName === 'chromium') await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.keyboard.type('Written in a hurry and then', { delay: 10 });
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => { document.execCommand('insertText', false, ' gone'); location.reload(); })]);
  await expect(textOf(page)).toContainText('Written in a hurry and then gone');
});

test('the cloud says how long ago the server got the text, and what is only here', async ({ inside: page, context, browserName }) => {
  const cloud = page.locator('.kept');
  await textOf(page).click();
  await page.keyboard.type('Some words.');
  await expect(cloud).toHaveAttribute('data-at', 'saved');
  await cloud.hover();
  // The Firefox that Playwright brings takes a pointer for gone that lies still for half a second after typing; the one people have does not. A hand is never that still.
  const { x, y, width, height } = (await cloud.boundingBox())!;
  let step = 0;
  await expect(async () => {
    await page.mouse.move(x + width / 2 + (step++ % 2), y + height / 2);
    await expect(page.getByRole('tooltip')).toHaveText(/^Saved (?:just now|\d+ sec ago)$/u, { timeout: 200 });
  }).toPass({ intervals: [100], timeout: 15_000 });
  await cloud.click();
  const told = page.getByRole('dialog', { name: 'Save status' });
  await expect(told).toContainText('Saved to the server');
  // It goes on counting while it is open.
  const when = await told.locator('time').innerText();
  await expect(told.locator('time')).not.toHaveText(when);
  await expect(told.locator('time')).toHaveText(/^\d+ sec ago$/u);
  await page.keyboard.press('Escape');
  test.skip(browserName !== 'chromium', 'In the others Playwright does not cut a WebSocket that is open');
  await context.setOffline(true);
  await textOf(page).click();
  await page.keyboard.type('And more.');
  await expect(cloud).toHaveAttribute('data-at', 'here');
  await cloud.click();
  await expect(told).toContainText('Saved in this browser, synced once online');
  await expect(told.locator('.kept-last')).toHaveText(/^Last synced\d+ (?:sec|min) ago$/u);
});

test('a pointer on its way to the menu beside a row does not lose it', async ({ inside: page }) => {
  await page.goto('/all');
  const entry = page.locator('.entry').nth(1);
  await entry.click({ button: 'right', position: { x: 300, y: 30 } });
  // It is seen what the menu is about, though the pointer is in there.
  await expect(entry).toHaveAttribute('data-opened', '');
  const row = page.getByRole('menuitem', { name: 'Status' });
  await row.hover();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  const [from, over] = [(await row.boundingBox())!, (await page.locator('.menu-beside .row').last().boundingBox())!];
  const [x, y, toX, toY] = [from.x + 40, from.y + 16, over.x + 30, over.y + 16];
  await page.mouse.move(x, y);
  for (let step = 1; step <= 20; step += 1) await page.mouse.move(x + ((toX - x) * step) / 20, y + ((toY - y) * step) / 20);
  await expect(page.locator('.menu-beside .row').last()).toBeFocused();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  // Up or down the list it is let go at once.
  await page.mouse.move(x, y);
  await page.getByRole('menuitem', { name: 'Rename' }).hover();
  await expect(page.locator('.menu-beside')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(entry).not.toHaveAttribute('data-opened');
});

test('a menu beside a row that a key opened waits for the pointer', async ({ inside: page }) => {
  await page.goto('/p/demo-trip');
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  await page.keyboard.press('Shift+E');
  const pdf = page.getByRole('menuitem', { name: 'PDF', exact: true });
  await expect(page.locator('.menu-beside[data-placed]')).toBeVisible();
  // From the button that opened it, over the rows that lie between.
  const [from, to] = [(await more.boundingBox())!, (await pdf.boundingBox())!];
  const [x, y, toX, toY] = [from.x + from.width / 2, from.y + from.height / 2, to.x + 30, to.y + to.height / 2];
  for (let step = 1; step <= 20; step += 1) await page.mouse.move(x + ((toX - x) * step) / 20, y + ((toY - y) * step) / 20);
  await expect(pdf).toBeFocused();
  const saved = page.waitForEvent('download');
  await page.mouse.click(toX, toY);
  expect((await saved).suggestedFilename()).toMatch(/\.pdf$/u);
});

test('whoever clicks anywhere under a text and types writes, and presses no shortcut', async ({ inside: page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('c');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toBeFocused();
  await page.keyboard.type('A day out');
  await page.keyboard.press('Enter');
  await page.keyboard.type('We left early.');
  const { pathname } = new URL(page.url());
  const text = (await textOf(page).boundingBox())!;
  const desk = (await page.locator('.desk').boundingBox())!;
  const low = desk.y + desk.height - 60;
  // Far under the last line, and beside where the lines are.
  for (const [x, words] of [[text.x + 200, 'A good day.'], [desk.x + 12, 'Home by dark.']] as const) {
    await page.keyboard.press('Escape');
    await expect(textOf(page)).not.toBeFocused();
    await page.mouse.click(x, low);
    await expect(textOf(page)).toBeFocused();
    await page.keyboard.type(words);
    await expect(textOf(page).locator(':scope > :last-child')).toHaveText(words);
  }
  expect(new URL(page.url()).pathname).toBe(pathname);
  // In its Markdown too.
  await page.keyboard.press("ControlOrMeta+'");
  await expect(sourceOf(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await page.mouse.click(text.x + 200, low);
  await expect(sourceOf(page)).toBeFocused();
  await page.keyboard.type(' At last.');
  await expect(sourceOf(page)).toContainText('Home by dark. At last.');
});

test('what a sign means is said beside it, and the next one at once', async ({ inside: page }) => {
  await page.goto('/all');
  const tip = page.getByRole('tooltip');
  // The link to the post lies over the whole row, and over its signs.
  const mark = (await page.locator('.entry-mark').first().boundingBox())!;
  await page.mouse.move(mark.x + mark.width / 2, mark.y + mark.height / 2);
  await expect(tip).not.toBeEmpty();
  await page.locator('.entry-opening').first().hover({ force: true });
  await expect(tip).toHaveCount(0);
  await page.getByRole('button', { name: 'Help' }).first().hover();
  await expect(tip).toContainText('Help');
  await page.getByRole('button', { name: 'Settings' }).hover();
  await expect(tip).toHaveText('Settings');
  await page.keyboard.press('Shift');
  await expect(tip).toHaveCount(0);
});

test('a link in a text says where it leads, and what it says leads there', async ({ inside: page }) => {
  const lead = page.locator('.lead');
  // A page that still scrolls to its place takes it away again, until the pointer comes back.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await textOf(page).locator('a[href*="/p/demo-case"]').first().hover();
    await expect(lead).toContainText('The Case Against Neil', { timeout: 2000 });
  }).toPass();
  await lead.hover();
  await lead.click();
  await expect(page).toHaveURL(/\/p\/demo-case/u);
  await expect(lead).toHaveCount(0);
});

test('a day is chosen from a calendar of our own, by hand and by keys', async ({ inside: page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 15, 0));
  await page.goto('/drafts');
  await page.getByRole('link', { name: 'Four Books I Read Again This Year' }).first().click();
  await expect(textOf(page)).toBeVisible();

  // A time to go out: the days that are over cannot be chosen, and the arrows go on into the next month.
  await page.locator('.head').getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  const day = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(day('Friday, December 25, 2026')).toBeFocused();
  await expect(day('Wednesday, December 23, 2026')).toBeDisabled();
  await page.keyboard.press('ArrowDown');
  await expect(day('Friday, January 1, 2027')).toBeFocused();
  await expect(page.getByRole('grid', { name: 'January 2027' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('gridcell', { selected: true })).toHaveText('1');
  await page.getByRole('spinbutton', { name: 'Hour' }).click();
  // Also where the click itself takes back what was selected, as in Safari.
  await page.getByRole('spinbutton', { name: 'Hour' }).evaluate((field: HTMLInputElement) => field.setSelectionRange(1, 1));
  await page.getByRole('spinbutton', { name: 'Hour' }).dispatchEvent('click');
  await page.keyboard.type('1845');
  await page.getByRole('spinbutton', { name: 'Minute' }).press('ArrowUp');
  await expect(page.getByRole('spinbutton', { name: 'Hour' })).toHaveValue('18');
  await expect(page.getByRole('spinbutton', { name: 'Minute' })).toHaveValue('46');
  // A time today that is over is none to go out at.
  await page.getByRole('button', { name: 'Earlier' }).click();
  await day('Thursday, December 24, 2026').click();
  const schedule = page.getByRole('button', { name: 'Schedule', exact: true });
  await expect(schedule).toBeEnabled();
  await page.getByRole('spinbutton', { name: 'Hour' }).fill('09');
  await expect(schedule).toBeDisabled();
  // What is far away is found by its month.
  await page.getByRole('button', { name: 'December 2026', exact: true }).click();
  await page.getByRole('button', { name: 'Later' }).click();
  await page.getByRole('button', { name: 'Mar', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'March 2027' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Put off: two months lie side by side, and the day that is pressed is the answer.
  await page.locator('.meta').getByRole('button', { name: /Ready/u }).click();
  await page.getByRole('menuitem', { name: 'Defer' }).click();
  await page.getByRole('menuitemradio', { name: 'Pick a day…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Defer until' });
  await expect(dialog.getByRole('grid', { name: 'January 2027' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Later' }).click();
  await dialog.getByRole('button', { name: 'Later' }).click();
  await day('Tuesday, March 9, 2027').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.meta')).toContainText('March 9');
});

test('the menu of a column stays at the column until it is used', async ({ inside: page }) => {
  // Wide enough for what is said to stand beside the text, too narrow for the count to have the corner.
  await page.setViewportSize({ width: 1470, height: 1000 });
  await page.goto('/p/demo-case');
  const table = textOf(page).locator('table').first();
  const cells = table.locator('tr').first().locator('th, td');
  // With room for the menu below.
  await table.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await cells.first().hover();
  const handle = page.locator('.ed-table-col');
  await expect(handle).toBeVisible();
  // On the edge of the first row, and not over the caption.
  const middle = async () => { const at = (await handle.boundingBox())!; return at.y + at.height / 2; };
  await expect.poll(async () => Math.abs(await middle() - (await cells.first().boundingBox())!.y)).toBeLessThan(2);

  // Not with `click`: when the others write a line above it meanwhile, that tries again and scrolls the page to do so.
  await handle.evaluate((button: HTMLElement) => button.click());
  const last = page.getByRole('menuitem', { name: 'Delete column' });
  await last.hover();
  const near = () => page.evaluate(() => { const [menu, on] = ['.hang', '.ed-table-col'].map((name) => document.querySelector(name)!.getBoundingClientRect()); return [Math.round(menu!.x - on!.x), Math.round(menu!.y - on!.bottom)].join(' '); });
  await expect.poll(near).toBe('0 6');
  // Longer than the handles wait for a pointer that has left, then over a cell of another column.
  await page.waitForTimeout(400);
  await expect.poll(near).toBe('0 6');
  // Not with `hover`: that scrolls when the cell has gone on under it, and the others write lines above it.
  const at = (await cells.last().boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 4 });
  await page.waitForTimeout(400);
  await expect.poll(near).toBe('0 6');

  const names = await cells.allInnerTexts();
  await last.click();
  await expect(cells).toHaveText(names.slice(1));
  await expect(page.locator('.hang')).toHaveCount(0);

  // Pressed elsewhere, it is gone, and does not come back with the pointer.
  await cells.first().hover();
  await page.locator('.ed-table-row').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.getByRole('textbox', { name: 'Title', exact: true }).click();
  await cells.last().hover();
  await expect(handle).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('the count of the words is one line in its corner, over neither the text nor what is said about it', async ({ inside: page }) => {
  await page.goto('/p/demo-case');
  const count = page.locator('.length');
  await expect(page.locator('.desk')).toHaveAttribute('data-notes', 'beside');
  for (const width of [1280, 1470, 1700, 2200]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => {
      const [at, text, notes, desk] = [(await count.boundingBox())!, (await textOf(page).boundingBox())!, (await page.locator('.margin-in > .remark').first().boundingBox())!, (await page.locator('.desk').boundingBox())!];
      // What is said is out of sight by there, or stands to the left of it.
      const fades = await page.locator('.desk').evaluate((element) => parseFloat(getComputedStyle(element, '::after').width));
      const covered = fades === 0 ? at.x >= notes.x + notes.width : desk.x + desk.width - 16 - fades <= notes.x && fades >= notes.width;
      return at.height < 30 && at.x >= text.x + text.width && covered;
    }, `at ${width}`).toBe(true);
  }
});

test.describe('in Japanese', () => {
  test.use({ locale: 'ja-JP' });

  test('the first page is in it, and so is the text that somebody goes on with', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/思うまま書く\s+そのまま届く/u);
    await page.locator('.top').getByRole('button', { name: '言語' }).click();
    for (const [name, to] of [['English', '/en'], ['中文', '/zh']]) await expect(page.locator('.top').getByRole('link', { name, exact: true })).toHaveAttribute('href', to!);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '試してみる' }).first().click();
    await expect(page.getByRole('textbox', { name: '本文', exact: true })).toContainText('日野山の奥に庵をむすぶ', FRONT);
    await expect(page).toHaveURL(/\/p\/demo-lake$/u);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  });

  test('the app speaks it from the door on, and the manual stays in English', async ({ page, baseURL }) => {
    const { origin } = new URL(baseURL!);
    const made = await page.request.post('/api/demo', { headers: { origin, 'x-test-from': `test-${crypto.randomUUID()}` }, data: { site: 'Inkstone', name: '葵', avatar: '', lang: 'ja' } });
    expect(made.status(), await made.text()).toBe(200);
    await page.goto('/settings/look');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    await expect(page.getByRole('heading', { name: '外観' })).toBeVisible();
    // All but the first of the posts are the English ones.
    await page.goto('/p/demo-start');
    await expect(page.getByRole('textbox', { name: '本文', exact: true })).toContainText('Inkstone is where you write');
    await page.goto('/settings/keys');
    await page.getByRole('button', { name: 'ヘルプ' }).first().click();
    const manual = page.locator('.doc-beside article');
    await expect(manual).toHaveAttribute('lang', 'en');
    // At the heading that is asked about, and not at the top.
    await expect(manual.getByRole('heading', { name: 'Shortcuts', exact: true })).toBeInViewport();
  });

  test('the privacy policy is there in it', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page).toHaveTitle('プライバシーポリシー - Inkstone');
    await expect(page.getByRole('link', { name: '日本語' })).toHaveAttribute('aria-current', 'page');
  });
});

test('what happened here lately can be copied, without a word that was written', async ({ inside: page }) => {
  const kept = () => page.evaluate(() => localStorage.getItem('log'));
  // A visitor to a demo has none.
  await page.goto('/settings/data');
  await expect(page.getByRole('heading', { name: 'Export' })).toBeVisible();
  await expect(page.locator('[data-name=Log]')).toHaveCount(0);
  expect(await kept()).toBeNull();
  // Everybody else does.
  await page.addInitScript(() => {
    const ask = window.fetch;
    window.fetch = Object.assign(async (...of: Parameters<typeof ask>) => {
      const answer = await ask(...of);
      if (new URL(of[0] instanceof Request ? of[0].url : of[0], location.href).pathname !== '/api/me') return answer;
      const { demo: _, ...rest } = await answer.json() as Record<string, unknown>;
      return Response.json(rest);
    }, ask);
  });
  await page.evaluate(() => localStorage.removeItem('library'));
  await page.goto('/drafts');
  await page.locator('.entry a[href="/p/demo-lake"]').first().click();
  await expect(textOf(page)).toBeVisible();
  await page.goBack();
  await expect(page.locator('.entry').first()).toBeVisible();
  await page.evaluate(() => { window.dispatchEvent(new ErrorEvent('error', { error: new TypeError('No "secret words" here') })); });
  await letCopy(page);
  await page.goto('/settings/data');
  await expect(page.locator('[data-name=Log]')).toBeVisible();
  const copies = page.locator('[data-name=Log]').getByRole('button', { name: 'Copy' });
  // As far from the side of the card as any button at the end of a row.
  expect(await copies.evaluate((button) => button.closest('.set-row')!.getBoundingClientRect().right - button.getBoundingClientRect().right)).toBe(10);
  await copies.click();
  await expect(page.getByRole('status').filter({ hasText: 'Copied' })).toHaveCount(1);
  const log = await copied(page);
  for (const line of [/ push 1 \/p\/demo-lake$/mu, / at \/p\/demo-lake$/mu, / step to 0 \/drafts$/mu, / back 0 \/drafts$/mu]) expect(log).toMatch(line);
  expect(log).toMatch(/ error TypeError No … here/u);
  expect(log).not.toMatch(/Walden|secret/u);
});

test('the insert menu begins with what most texts need, and the rest is one step away', async ({ inside: page }) => {
  const offered = page.getByRole('listbox', { name: 'Insert' }).getByRole('option');
  const row = (name: string) => offered.filter({ has: page.getByText(name, { exact: true }) });
  await page.goto('/p/demo-start');
  await textOf(page).waitFor();
  await textOf(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(row('Table')).toHaveCount(1);
  await expect(row('Formula')).toHaveCount(0);
  const few = await offered.count();
  // All of it is in sight, and so is the way to the others.
  await expect(row('More')).toBeInViewport({ ratio: 1 });
  // The help is last, and over it the row for the others.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(row('More')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(row('More')).toHaveCount(0);
  await expect(offered.nth(few - 2)).toHaveAttribute('aria-selected', 'true');
  expect(await offered.count()).toBeGreaterThan(few + 5);
  await row('Formula').click();
  await expect(textOf(page).locator('p', { hasText: /^\/$/u })).toHaveCount(0);

  // By name each is found at once, and what was used is near from then on.
  await page.goto('/p/demo-trip');
  await textOf(page).waitFor();
  await textOf(page).focus();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/');
  await expect(offered.first()).toHaveText(/^Formula/u);
  await page.keyboard.type('audio');
  await expect(row('Audio')).toHaveCount(1);
});

test('addresses that follow from that of the posts, and a key few need, wait until they are asked for', async ({ inside: page }) => {
  await page.goto('/settings/site');
  const pages = page.locator('[data-name="Page address"]');
  await expect(page.locator('[data-name="Post address"]')).toBeVisible();
  await expect(pages).toHaveCount(0);
  await page.getByRole('button', { name: 'Other addresses' }).click();
  await expect(pages).toBeVisible();
  await pages.getByRole('textbox').fill('https://example.com/{slug}');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Other addresses' })).toContainText('1 set');
  await page.goto('/settings/data');
  const key = page.locator('[data-name="Access Key"]');
  await expect(key.getByRole('textbox')).toHaveCount(0);
  // What the files take is counted first, and stands above it.
  await expect(page.getByRole('button', { name: 'Compress' })).toBeVisible();
  await key.getByRole('button', { name: 'Add' }).click();
  await expect(key.getByLabel('Access Key')).toBeFocused();
  await key.getByRole('button', { name: 'Cancel' }).click();
  // Looked for by name, it is opened.
  await page.getByPlaceholder('Search settings').fill('draft preview');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-name="Draft preview"]')).toHaveAttribute('data-found', '');
});

test('a switch that asks for an address is turned off by one press, and says on until the address is there', async ({ inside: page }) => {
  await page.goto('/settings/site');
  const turn = page.getByRole('switch', { name: 'Deploy after publishing' });
  const field = page.getByRole('textbox', { name: 'Deploy hook' });
  await turn.click();
  await expect(field).toBeFocused();
  // Pressed and not let go yet, nothing has happened.
  await turn.hover();
  await page.mouse.down();
  await expect(field).toBeFocused();
  await expect(turn).toBeChecked();
  await page.mouse.up();
  await expect(turn).not.toBeChecked();
  await expect(field).toHaveCount(0);
  // Turned off, it does not send what was typed before.
  const sent: string[] = [];
  page.on('request', (request) => { if (request.method() === 'PATCH') sent.push(request.url()); });
  await turn.click();
  await field.fill('https://example.com/first');
  await turn.click();
  await expect(field).toHaveCount(0);
  await expect(turn).not.toBeChecked();
  expect(sent).toEqual([]);
  // Whoever fetches the address in another window finds the field as it was, though it hears that it was left.
  await turn.click();
  await field.evaluate((element) => element.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
  await expect(field).toBeFocused();
  // Left without an address, it is off.
  await page.getByRole('heading', { name: 'Share images' }).click();
  await expect(turn).not.toBeChecked();
  await expect(field).toHaveCount(0);
  await turn.click();
  await field.fill('https://example.com/hook');
  await turn.evaluate((element) => {
    const said: (string | null)[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => said.push(element.getAttribute('aria-checked'))).observe(element, { attributes: true, attributeFilter: ['aria-checked'] });
  });
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-name="Deploy after publishing"]')).toContainText('example.com');
  await expect(turn).toBeChecked();
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([]);
  expect(sent).toHaveLength(1);
});

test('what a switch in the settings opens comes and goes little by little', async ({ inside: page }) => {
  await drawCards(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  /** How far what is under it moves at most from one frame to the next, of the whole way. */
  const leap = (name: string, below: string) => page.evaluate(async ([name, below]) => {
    const turn = document.querySelector<HTMLElement>(`[role="switch"][aria-label="${name}"]`)!;
    const under = document.querySelector(below!)!;
    const at = () => under.getBoundingClientRect().top - turn.getBoundingClientRect().top;
    const tops = [at()];
    turn.click();
    for (const until = performance.now() + 600; performance.now() < until;) { await new Promise(requestAnimationFrame); tops.push(at()); }
    const way = Math.abs(tops.at(-1)! - tops[0]!);
    const moves = tops.slice(1).map((top, n) => Math.abs(top - tops[n]!)).filter(Boolean);
    // It slows down, so the last step is a small one.
    return { way, last: moves.at(-1)!, leap: Math.max(...tops.slice(1).map((top, n) => Math.abs(top - tops[n]!))) / way };
  }, [name, below]);
  await page.goto('/settings/site');
  for (const [name, below] of [['Deploy after publishing', '[data-name="Share images"]'], ['Share images', '[data-name="Share images"] + *']] as const) {
    await expect(page.getByRole('switch', { name })).toBeVisible();
    for (const _ of ['one way', 'and back']) {
      const seen = await leap(name, below);
      expect(seen.way, name).toBeGreaterThan(40);
      expect(seen.leap, name).toBeLessThan(0.7);
      expect(seen.last, name).toBeLessThan(4);
    }
  }
});

/** As if the owner had set one up. The demo keeps nobody's key. */
const withModel = async (page: Page) => {
  await page.route('**/api/me', async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: { ...await answer.json() as object, asks: true } }); });
  await page.routeWebSocket(/\/sync$/u, (line) => {
    const server = line.connectToServer();
    server.onMessage((said) => line.send(typeof said === 'string' ? said.replace('"asks":false', '"asks":true') : said));
  });
};

/** In the menu that is open: the languages it could come in are one step further. */
const addIn = async (page: Page, name: string) => {
  await page.getByRole('menuitem', { name: 'Add translation' }).click();
  await page.locator('.menu-beside').getByRole('menuitem', { name }).click();
};

/** The library comes in these too. A page opened anew before that was saved would not know. */
const comesIn = async (page: Page, languages: Record<string, string>) => {
  await page.goto('/settings/write');
  for (const [code, name] of Object.entries(languages)) {
    await page.getByRole('button', { name: 'Add translation' }).click();
    await page.getByRole('combobox', { name: 'Search languages' }).fill(name);
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate((lang) => new Promise<boolean>((done) => {
      const open = indexedDB.open('inkstone');
      open.onsuccess = () => {
        const asked = open.result.transaction('records').objectStore('records').getAll();
        asked.onsuccess = () => { open.result.close(); done(new RegExp(`"languages":\\[[^\\]]*"${lang}"`, 'u').test(JSON.stringify(asked.result))); };
      };
    }), code)).toBe(true);
  }
};

/** What `/` offers first in a translation nobody has begun. */
const startWith = async (page: Page, name: string) => {
  await textOf(page).click();
  await page.keyboard.type('/');
  await page.getByRole('option', { name }).click();
};
/** What it says there while there is nothing in it. */
const saysThere = (page: Page) => textOf(page).locator('p').first();

test('the languages of a post are behind the one in sight, and one more is begun there', async ({ inside: page }) => {
  // One is to choose from only once the library has another.
  await comesIn(page, { ja: 'Japanese' });
  await page.goto('/p/demo-start');
  const now = page.locator('.head').getByRole('button', { name: /^Language / });
  await expect(now).toHaveText('English');
  await expect(page.locator('.head').getByText('中文')).toHaveCount(0);
  await now.click();
  const rows = page.getByRole('menuitemradio').or(page.getByRole('menuitemcheckbox')).or(page.getByRole('menuitem'));
  await expect(rows).toHaveText(['English', '中文', 'Add translation']);
  await addIn(page, '日本語');
  await expect(page).toHaveURL(/\/p\/demo-start\/ja$/u);
  await expect(now).toHaveText('日本語');
  await now.click();
  await expect(rows).toHaveText(['English', '中文', /^日本語\s*Not written yet$/u, /^Have .+ translate it$/u, 'Add translation']);
  await page.getByText('中文', { exact: true }).click();
  await expect(page).toHaveURL(/\/p\/demo-start\/zh$/u);
  await expect(textOf(page)).toContainText('Inkstone 是写笔记和博客的工具');
});

test('a translation that is still being read from the disk does not count as one that nobody has begun', async ({ inside: page }) => {
  await comesIn(page, { ja: 'Japanese' });
  // A disk that does not get to it.
  await page.addInitScript(() => {
    const all = IDBIndex.prototype.getAll;
    IDBIndex.prototype.getAll = function (this: IDBIndex, ...of: Parameters<typeof all>) {
      const asked = all.apply(this, of);
      return of[0] === 'demo-start:zh' ? {} as typeof asked : asked;
    };
  });
  await page.goto('/p/demo-start');
  await textOf(page).click();
  // Whatever is written has all its languages looked at again, a quarter of a second later.
  await page.keyboard.type('Rain. ');
  await page.waitForTimeout(600);
  await page.locator('.head').getByRole('button', { name: /^Language / }).click();
  await expect(page.locator('[role^=menuitem]')).toHaveText(['English', '中文', 'Add translation']);
});

test('what is copied from the original does not take the place of what was written meanwhile', async ({ inside: page }) => {
  await comesIn(page, { ja: 'Japanese' });
  await page.goto('/p/demo-start');
  await page.locator('.head').getByRole('button', { name: /^Language / }).click();
  await addIn(page, '日本語');
  await textOf(page).click();
  await page.keyboard.type('/');
  await expect(page.getByRole('option', { name: 'Copy from English' })).toBeVisible();
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLElement>('[role=option]')].find((one) => one.textContent.startsWith('Copy from'))!.click();
    document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!.editor.commands.insertContent('私の言葉');
  });
  // The title comes after the text would have.
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).not.toHaveValue('');
  await expect(textOf(page)).toHaveText('私の言葉');
});

test.describe('with a model', () => {
  // In WebKit what a page asks for while a service worker is there never comes by the `route` of a test.
  test.use({ serviceWorkers: 'block' });

  test('with no agent, the model of the server translates, and says so when it cannot', async ({ inside: page }) => {
    await withModel(page);
    await page.evaluate(async () => {
      const { agents } = await (await fetch('/api/agents')).json() as { agents: { id: string }[] };
      for (const { id } of agents) await fetch(`/api/agents/${id}`, { method: 'DELETE' });
    });
    let answers: (status: number) => void = () => {};
    await page.route('**/api/posts/*/translate', async (route) => {
      expect(route.request().postDataJSON()).toEqual({ lang: 'ja' });
      const status = await new Promise<number>((resolve) => { answers = resolve; });
      await route.fulfill({ status, json: status === 200 ? { done: 'written' } : { error: 'answer' } });
    });
    await comesIn(page, { ja: 'Japanese' });
    await page.goto('/p/demo-start');
    await page.locator('.head').getByRole('button', { name: /^Language / }).click();
    await addIn(page, '日本語');
    const busy = page.getByText('AI is translating');
    const offers = saysThere(page);
    await expect(offers).toHaveAttribute('data-placeholder', 'Write, or press / to have AI translate it');
    // Nothing stands between the title and the text but the text.
    await expect(page.locator('article').getByRole('button', { name: /translate|Copy from/u })).toHaveCount(0);
    await startWith(page, 'Have AI translate it');
    await expect(busy).toBeVisible();
    await expect.poll(() => { answers(502); return busy.count(); }).toBe(0);
    await expect(page.getByText('No answer, try again')).toBeVisible();
    // What opened the menu is gone, also on the server, or it would not take the text for an empty one.
    await expect(textOf(page)).toHaveText('');
    await startWith(page, 'Have AI translate it');
    await expect(busy).toBeVisible();
    await expect.poll(() => { answers(200); return busy.count(); }).toBe(0);
    await expect(offers).toHaveAttribute('data-placeholder', 'Write, or press / to have AI translate it');
    // Whoever was writing goes on: the caret is where it was before the text was out of sight.
    await expect(textOf(page)).toBeFocused();
    // In a text that has something in it, `/` is for what goes into it.
    await page.keyboard.type('私 /');
    await expect(page.getByRole('option', { name: 'Picture' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Have AI translate it' })).toHaveCount(0);
  });

  test('several languages are translated at once, each says how far it is, and any other can be added by its name', async ({ inside: page }) => {
    await withModel(page);
    await page.evaluate(async () => {
      const { agents } = await (await fetch('/api/agents')).json() as { agents: { id: string }[] };
      for (const { id } of agents) await fetch(`/api/agents/${id}`, { method: 'DELETE' });
    });
    const waiting = new Map<string, (status: number) => void>();
    await page.route('**/api/posts/*/translate', async (route) => {
      const { lang } = route.request().postDataJSON() as { lang: string };
      const status = await new Promise<number>((resolve) => { waiting.set(lang, resolve); });
      waiting.delete(lang);
      await route.fulfill({ status, json: status === 200 ? { done: 'written' } : { error: 'answer' } });
    });
    await comesIn(page, { ja: 'Japanese', fr: 'French' });
    await page.goto('/p/demo-start');
    await expect(textOf(page)).toContainText('Inkstone is where you write');
    const now = page.locator('.head').getByRole('button', { name: /^Language / });
    const row = (name: string) => page.getByRole('menuitemradio', { name });
    await now.click();
    await addIn(page, 'Have AI translate into all 2');
    await expect.poll(() => [...waiting.keys()].sort()).toEqual(['fr', 'ja']);
    // It goes on while something else is looked at.
    await now.click();
    await expect(row('日本語')).toContainText('Translating');
    await expect(row('Français')).toContainText('Translating');
    await expect(page.getByRole('menuitem', { name: /^Have AI/u })).toHaveCount(0);
    await row('日本語').click();
    await expect(page.getByText('AI is translating')).toBeVisible();
    waiting.get('ja')!(200);
    await expect(page.getByText('AI is translating')).toHaveCount(0);
    waiting.get('fr')!(502);
    await expect(page.getByText('Translated: Japanese')).toBeVisible();
    await expect(page.getByText('No answer: French')).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => [...waiting.keys()]).toEqual(['fr']);
    waiting.get('fr')!(200);

    // Korean is none of those the library comes in.
    await now.click();
    await addIn(page, 'Other languages…');
    await page.getByRole('combobox', { name: 'Search languages' }).fill('Korean');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/p\/demo-start\/ko$/u);
    await now.click();
    await page.getByRole('menuitem', { name: 'Have AI translate 3 languages' }).click();
    await expect.poll(() => [...waiting.keys()].sort()).toEqual(['fr', 'ja', 'ko']);
    for (const answer of waiting.values()) answer(200);
  });

  test('once each suggestion of the model has a yes, the translation is up to date', async ({ inside: page }) => {
    await withModel(page);
    await page.evaluate(async () => {
      const { agents } = await (await fetch('/api/agents')).json() as { agents: { id: string }[] };
      for (const { id } of agents) await fetch(`/api/agents/${id}`, { method: 'DELETE' });
    });
    // The page comes with what it knew last, and learns of the model after that.
    const told = page.waitForResponse('**/api/me');
    await page.goto('/p/demo-start');
    await told;
    await expect(textOf(page)).toContainText('Inkstone is where you write');
    await page.goto('/p/demo-start/zh');
    await expect(textOf(page)).toContainText('Inkstone 是写笔记和博客的工具');
    const now = page.locator('.head').getByRole('button', { name: /^Language / });
    await now.click();
    await page.getByText('Tell me when the original changes').click();
    await now.click();
    await page.getByText('English', { exact: true }).click();
    await expect(textOf(page)).toContainText('Inkstone is where you write');
    await textOf(page).locator('p').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' And more.');
    await expect(now).toHaveAttribute('data-behind', 'true');
    // What the model would lay beside it, by one who goes by its name and is gone again once its answer is there.
    const seen = Promise.withResolvers<void>();
    await page.route('**/api/posts/*/translate', async (route) => {
      const id = await page.evaluate(async () => {
        const post = async (path: string, body: object, headers = {}) => (await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) })).json() as Promise<any>;
        const { agent, key } = await post('/api/agents', { name: 'AI', may: 'publish', spaces: null });
        const call = async (name: string, args: object) => JSON.parse((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { 'Authorization': `Bearer ${key}` })).result.content[0].text);
        const { markdown } = await call('read_post', { post: 'demo-start', lang: 'zh' });
        const [first] = markdown.split('\n\n');
        await call('suggest_edits', { post: 'demo-start', lang: 'zh', edits: [{ find: first, replace: `${first}还有。` }] });
        return agent.id as string;
      });
      await seen.promise;
      await page.evaluate((agent) => fetch(`/api/agents/${agent}`, { method: 'DELETE' }), id);
      await route.fulfill({ json: { done: 'suggested', places: 1, marks: 'made.from.this' } });
    });
    await now.click();
    await page.getByText('中文', { exact: true }).click();
    const line = page.getByRole('region', { name: 'Translation' });
    await line.getByRole('button', { name: 'Have AI update it' }).click();
    await expect(line).toContainText('AI suggests 1 change');
    // Nobody can say yes before it is known what they were made from, whoever else has come meanwhile.
    await expect.poll(() => page.evaluate(async () => (await (await fetch('/api/agents')).json() as { agents: unknown[] }).agents.length)).toBe(1);
    await expect(line.getByRole('button', { name: 'Accept all' })).toBeDisabled();
    seen.resolve();
    await line.getByRole('button', { name: 'Accept all' }).click();
    await expect(textOf(page)).toContainText('还有。');
    // From now on it is held against what the answer said it was made from, which here is nothing the original has.
    const all = line.getByText(/has changed in \d{2,} places$/u);
    await expect(all).toBeVisible();
    await page.reload();
    await expect(all).toBeVisible();
  });
});

test('what is wrong in another language is shown where it is', async ({ inside: page }) => {
  await page.goto('/p/demo-start/zh');
  await expect(textOf(page)).toContainText('Inkstone 是写笔记和博客的工具');
  // A page that is left in the same moment takes what was just put in with it.
  await page.evaluate(async () => {
    const until = async (there: () => boolean) => { while (!there()) await new Promise(requestAnimationFrame); };
    const isSaved = () => document.querySelector('.kept')?.getAttribute('data-at') === 'saved';
    await until(isSaved);
    const { editor } = document.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!;
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'button', content: [{ type: 'text', text: '按这里' }] });
    await until(() => !isSaved());
    await until(isSaved);
  });
  await page.goto('/p/demo-start');
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  await page.locator('.head').getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('button', { name: 'Chinese: A button has no link' }).click();
  await expect(page).toHaveURL(/\/p\/demo-start\/zh$/u);
  await expect(textOf(page).locator('.ed-found')).toContainText('按这里');
  await expect(textOf(page).getByText('按这里')).toBeInViewport();
});

test('a note is in one language', async ({ inside: page }) => {
  await page.goto('/p/demo-day-snow');
  await expect(textOf(page)).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('fanyi');
  await expect(page.getByRole('option', { name: /^Add / })).toHaveCount(0);
  // Where there may be several it is offered.
  await page.goto('/p/demo-start');
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('fanyi');
  await expect(page.getByRole('option', { name: /^(?:Add|Switch to) / }).first()).toBeVisible();
});

test('the first translation is found under more, and by its name in Chinese', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const languages = page.locator('.head').getByRole('button', { name: /^Language / });
  await expect(textOf(page)).toBeVisible();
  await expect(languages).toHaveCount(0);
  for (const words of ['翻译', '译文', 'Chinese', '中文']) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.insertText(words);
    await expect(page.getByRole('option', { name: 'Add Chinese' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await addIn(page, '中文');
  await expect(page).toHaveURL(/\/zh$/u);
  await expect(languages).toBeVisible();
  // From there on it is behind that button.
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('dialog', { name: 'More' })).toBeVisible();
  await expect(page.getByText('Add translation')).toHaveCount(0);
});

test('a translation says when its original has changed, and stops once it has caught up', async ({ inside: page }) => {
  await comesIn(page, { ja: 'Japanese' });
  await page.goto('/p/demo-start');
  const now = page.locator('.head').getByRole('button', { name: /^Language / });
  await now.click();
  await addIn(page, '日本語');
  await textOf(page).click();
  await page.keyboard.type('インクストーン');
  const line = page.getByRole('region', { name: 'Translation' });
  await expect(line).toHaveCount(0);
  // It is noted a moment after the first word.
  await page.waitForFunction(() => document.querySelector('.kept')?.getAttribute('data-at') === 'saved');

  await now.click();
  await page.getByText('English', { exact: true }).click();
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  await textOf(page).locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' And one thing more.');
  await expect(now).toHaveAttribute('data-behind', 'true');
  await now.click();
  await expect(page.getByText(/日本語\s*Original changed/u).first()).toBeVisible();
  await page.getByText('日本語').click();
  // What it is that has changed is behind that.
  await expect(line).toContainText('The original has changed in 1 place');
  await expect(line).not.toContainText('And one thing more.');
  await line.getByRole('button', { name: 'Show changes' }).click();
  await expect(line.getByRole('listitem')).toContainText('And one thing more.');
  await line.getByRole('button', { name: 'Collapse' }).click();
  await expect(line.getByRole('listitem')).toHaveCount(0);

  // An agent can be asked, once.
  await line.getByRole('button', { name: /^Have .+ update it$/u }).click();
  await expect(line.getByRole('button', { name: /^Have / })).toHaveCount(0);
  await expect(line).toContainText(/Waiting for \S+/u);
  await expect(page.getByText('Bring this translation up to date with the original')).toBeVisible();

  await line.getByRole('button', { name: 'Mark as up to date' }).click();
  await expect(line).toHaveCount(0);
  await expect(textOf(page)).toHaveText('インクストーン');

  // One that was there before is watched once somebody wants it to be.
  await now.click();
  await page.getByText('中文', { exact: true }).click();
  await expect(textOf(page)).toContainText('Inkstone 是写笔记和博客的工具');
  await now.click();
  await page.getByText('Tell me when the original changes').click();
  await now.click();
  await expect(page.getByText('日本語', { exact: true })).toBeVisible();
  await expect(page.getByText('Tell me when the original changes')).toHaveCount(0);
});

test('a translation can stay in while the original goes out', async ({ inside: page }) => {
  await page.goto('/p/demo-start');
  await expect(textOf(page)).toContainText('Inkstone is where you write');
  await page.locator('.publish-button').click();
  const box = page.getByRole('dialog', { name: 'Publish' });
  const chinese = box.getByRole('switch', { name: 'Publish Chinese as well' });
  await expect(chinese).toBeChecked();
  await expect(box.locator('.publish-what')).toContainText('English and Chinese');
  await box.getByText('Publish Chinese as well').click();
  await expect(chinese).not.toBeChecked();
  await expect(box.locator('.publish-what')).not.toContainText('Chinese');
  // Nobody has it yet, so there is nothing they keep.
  await expect(box.locator('.publish-held')).toHaveCount(0);
  await box.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.locator('.publish-button')).toHaveAttribute('data-standing', 'live');
  await page.keyboard.press('Escape');
  await page.locator('.head').getByRole('button', { name: /^Language / }).click();
  await expect(page.getByText(/中文\s*Kept back/u).first()).toBeVisible();
  await page.keyboard.press('Escape');

  // It is written on, and that is nobody's news until it is let out.
  await page.locator('.publish-button').click();
  await chinese.click();
  await expect(box.getByRole('button', { name: 'Update', exact: true })).toBeVisible();
  await box.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('.publish-button')).toHaveAttribute('data-standing', 'live');
  await chinese.click();
  await expect(box.locator('.publish-held')).toHaveText('Readers keep the Chinese they have');
});

test('a button with an icon looks alike at both ends, and one beside the name of a card ends where the card does', async ({ inside: page }) => {
  /** How far what is drawn or written is from either end. */
  const ends = (button: Locator) => button.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const drawn = [...element.querySelectorAll('svg path')].map((path) => {
      const [at, to] = [(path as SVGPathElement).getBBox(), (path as SVGPathElement).getScreenCTM()!];
      return [at.x * to.a + to.e, (at.x + at.width) * to.a + to.e] as const;
    });
    const words = document.createRange();
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (text.nextNode()) { words.selectNodeContents(text.currentNode); const { left, right } = words.getBoundingClientRect(); drawn.push([left, right]); }
    return { before: Math.min(...drawn.map(([left]) => left)) - box.left, after: box.right - Math.max(...drawn.map(([, right]) => right)), right: Math.max(...drawn.map(([, right]) => right)) };
  });
  const alike = async (button: Locator) => { const { before, after } = await ends(button); expect(Math.abs(before - after)).toBeLessThan(2); };
  await page.goto('/templates');
  await alike(page.locator('.head-end').getByRole('button', { name: 'New' }));
  await page.goto('/settings/look');
  await alike(page.getByRole('button', { name: 'System' }).last());
  await page.goto('/settings/team');
  const invite = page.getByRole('button', { name: 'Invite' });
  await alike(invite);
  const card = (await page.locator('.set[data-name="Members"] .set-box').boundingBox())!;
  expect(Math.abs((await ends(invite)).right - card.x - card.width)).toBeLessThan(1);
});

test('a sentence can be said in several ways, and readers get the one that is shown', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('It rained. Nobody was out.');
  const line = text.locator('p').first();
  const number = line.locator('.ed-nth');
  // Right after a letter the editor takes no notice of a key that only moves the caret, and then hears of it a moment later.
  const still = () => page.waitForTimeout(100);
  // Home has been heard of once the caret is at the start for the editor too: on a busy machine the next key can be there first.
  const home = async () => {
    await page.keyboard.press('Home');
    await expect.poll(() => text.evaluate((element) => (element as unknown as { editor: Editor }).editor.state.selection.$head.parentOffset)).toBe(0);
  };
  const said = () => line.evaluate((element) => { const copy = element.cloneNode(true) as Element; for (const one of copy.querySelectorAll('.ed-nth')) one.remove(); return copy.textContent; });
  await still();
  await home();
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  await expect(number).toContainText('2/2');
  await page.keyboard.type('Water fell.');
  // After its full stop another sentence begins.
  await page.keyboard.type(' Cold water.');
  expect(await said()).toBe('Water fell. Cold water. Nobody was out.');
  await number.click();
  await expect(number).toContainText('1/2');
  expect(await said()).toBe('It rained. Cold water. Nobody was out.');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await said()).toBe('Water fell. Cold water. Nobody was out.');

  await still();
  await home();
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  await page.keyboard.type('The sky leaked.');
  await expect(number).toContainText('3/3');
  await still();
  await page.keyboard.press('Shift+Home');
  await expect.poll(() => text.evaluate((element) => { const { $from, empty } = (element as unknown as { editor: Editor }).editor.state.selection; return [$from.parentOffset, empty]; })).toEqual([0, false]);
  // Deleted, by whichever key, it is only this one that goes.
  await page.keyboard.press('Alt+Backspace');
  await expect(number).toContainText('2/2');
  expect(await said()).toBe('Water fell. Cold water. Nobody was out.');

  // Side by side, while the pointer rests on the number.
  await page.mouse.move(5, 5);
  await number.hover();
  const list = page.getByRole('menu', { name: 'Alternatives' });
  await expect(list.getByRole('menuitemradio')).toHaveText(['It rained.', 'Water fell.']);
  await list.getByRole('menuitemradio', { name: 'It rained.' }).click();
  expect(await said()).toBe('It rained. Cold water. Nobody was out.');
  await page.mouse.move(5, 5);
  await number.hover();
  await list.getByRole('menuitem', { name: 'Keep only this one' }).click();
  await expect(number).toHaveCount(0);
  expect(await said()).toBe('It rained. Cold water. Nobody was out.');
});

test('a sentence that is written over by an input method keeps its others', async ({ inside: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can be told to compose.');
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.insertText('下雨了。');
  await page.keyboard.press('ControlOrMeta+Shift+Enter');
  const keyboard = await page.context().newCDPSession(page);
  for (const word of ['天', '漏了']) {
    await keyboard.send('Input.imeSetComposition', { text: 'tian', selectionStart: 4, selectionEnd: 4 });
    await keyboard.send('Input.insertText', { text: word });
  }
  const line = text.locator('p').first();
  await page.keyboard.insertText('。');
  await page.keyboard.insertText('街上没有人。');
  await expect(line).toHaveText(/^天漏了。\u2060?2\/2街上没有人。$/u);
  await line.locator('.ed-nth').click();
  await expect(line).toHaveText(/^下雨了。\u2060?1\/2街上没有人。$/u);
});

for (const [what, written] of [['a picture', '![](https://example.com/a.png)'], ['a gallery', ':::gallery\n![](https://example.com/a.png)\n![](https://example.com/b.png)\n:::']] as const) {
  const openCaption = async (page: Page) => {
    await page.getByRole('button', { name: 'New post' }).first().click();
    await expect(page).not.toHaveURL(/demo-start/u);
    const text = textOf(page);
    await text.click();
    await text.evaluate((field, words) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', words);
      field.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: clipboardData }));
    }, `Before.\n\n${written}\n\nAfter.`);
    // The failed image changes the height of the card. Measure only after it has settled.
    await expect(text.locator('.ed-broken, .ed-cell-bad')).toHaveCount(what === 'a picture' ? 1 : 2);
    const caption = text.locator('.ed-caption');
    await caption.click();
    return caption;
  };

  test(`dragging across the caption of ${what} includes the letter under the mouse at the start`, async ({ inside: page }) => {
    const caption = await openCaption(page);
    await page.keyboard.insertText('摄于 point ormand');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const { left, right, y } = await caption.evaluate((el) => {
      const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
      const range = document.createRange();
      range.setStart(words, '摄于 '.length);
      range.setEnd(words, words.textContent!.length);
      const box = range.getBoundingClientRect();
      return { left: box.left, right: box.right, y: box.top + box.height / 2 };
    });
    const drag = async (from: number, to: number) => {
      await page.mouse.move(from, y);
      await page.mouse.down();
      await page.mouse.move(to, y, { steps: 20 });
      await page.mouse.up();
      expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('point ormand');
    };
    await drag(left, right);
    await page.keyboard.press('ArrowLeft');
    await drag(right, left);
    // Backspace at the start of the caption selects the whole card.
    await page.keyboard.press('ArrowLeft');
    for (const _ of '摄于 ') await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Backspace');
    await expect(textOf(page).locator('.ed-card[data-selected]')).toHaveCount(1);
    await drag(left, right);
  });

  test(`all of what is composed under ${what} is kept, not its first letter alone`, async ({ inside: page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium can be told to compose.');
    const caption = await openCaption(page);
    const keyboard = await page.context().newCDPSession(page);
    const compose = (words: string) => keyboard.send('Input.imeSetComposition', { text: words, selectionStart: words.length, selectionEnd: words.length });
    await compose('x');
    await expect(caption).not.toHaveAttribute('data-empty');
    // Now and then Chrome takes out all that is composed, and puts it in again.
    for (const words of ['', 'xu', '', 'xue']) await compose(words);
    await keyboard.send('Input.insertText', { text: '雪山太美了' });
    await expect(caption).toHaveText('雪山太美了');
    // In the text itself, and not only on the screen.
    await page.keyboard.press("ControlOrMeta+'");
    await expect(sourceOf(page)).toContainText('雪山太美了');
  });
}

test('words that are hidden stay in the text, and nobody else gets them', async ({ inside: page }) => {
  await letCopy(page);
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('It rained. Was it Tuesday? Nobody was out.');
  const line = text.locator('p').first();
  await page.waitForTimeout(100);
  await page.keyboard.press('Home');
  for (let times = 0; times < 11; times += 1) await page.keyboard.press('ArrowRight');
  for (let times = 0; times < 16; times += 1) await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(100);
  const bar = page.getByRole('toolbar', { name: 'Formatting' });
  await bar.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitem', { name: 'Hide from readers' }).click();
  await expect(line.locator('[data-hidden]')).toHaveText('Was it Tuesday? ');
  await page.keyboard.press('ControlOrMeta+a');
  await page.waitForTimeout(100);
  await page.keyboard.press('ControlOrMeta+c');
  expect(await copied(page)).toBe('It rained. Nobody was out.');

  await line.locator('[data-hidden]').dblclick();
  await bar.getByRole('button', { name: 'Text style' }).click();
  await page.getByRole('menuitem', { name: 'Show to readers' }).click();
  await expect(line.locator('[data-hidden]')).toHaveCount(2);

  // What deletes a word elsewhere deletes here too.
  await line.locator('[data-hidden]').first().dblclick();
  await page.waitForTimeout(100);
  await page.keyboard.press('ControlOrMeta+Backspace');
  await expect(line).toHaveText('It rained. it Tuesday? Nobody was out.');
});

/** To what is asked before something goes. */
const sayYes = (page: Page, what: string) => page.locator('.dialog-sure').getByRole('button', { name: what, exact: true }).click();

test('a letter that was meant for a text takes nothing away', async ({ inside: page }) => {
  await page.goto('/p/demo-lake');
  await expect(textOf(page)).toBeVisible();
  const asked = page.locator('.dialog-sure');
  const notes = page.locator('.note');
  const undo = () => notes.last().getByRole('button', { name: 'Undo' }).click();
  // Written with the caret nowhere: the first letter asks, and the blank after it says no.
  for (const [key, title] of [['a', 'Archive “Walden”?'], ['ControlOrMeta+Backspace', 'Delete “Walden”?']] as const) {
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press(key);
    await expect(asked.getByRole('heading')).toHaveText(title);
    await expect(asked.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press(' ');
    await expect(asked).toHaveCount(0);
    await expect(notes).toHaveCount(0);
    await expect(page).toHaveURL(/demo-lake$/u);
  }
  // What is little seen says what it was, and can be had back.
  for (const [key, first, second] of [['p', 'Pinned', 'Unpinned'], ['u', 'Now unlisted', 'Now public']] as const) {
    await page.keyboard.press(key);
    await expect(notes.last()).toContainText(first);
    await undo();
    await page.keyboard.press(key);
    await expect(notes.last()).toContainText(first);
    await page.keyboard.press(key);
    await expect(notes.last()).toContainText(second);
  }
  // Meant, it is done, and its page is left.
  await page.keyboard.press('a');
  await sayYes(page, 'Archive');
  await expect(notes.last()).toContainText('Archived');
  await expect(page).not.toHaveURL(/demo-lake/u);
  await undo();
  await expect(page.locator('.entry a[href="/p/demo-lake"]').first()).toBeVisible();
});

/** With the caret in a text, by the keys. */
async function turnMarkdown(page: Page, how: 'on' | 'off'): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Markdown mode');
  await expect(page.getByRole('option').first()).toHaveText(`Turn ${how} Markdown mode`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(textOf(page)).toBeFocused();
}

test('in Markdown mode the signs come back where the caret is, and are letters again', async ({ inside: page }) => {
  const text = textOf(page);
  const seen = () => text.evaluate((element) => { const { anchorNode } = getSelection()!; const block = (anchorNode instanceof Element ? anchorNode : anchorNode!.parentElement)!.closest('.prose > *') ?? element.lastElementChild!; return `${block.getAttribute('data-signs') ?? ''}${block.textContent}`; });
  await text.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('今天**很冷**');
  // Without the mode it is as it always was.
  await expect(text.locator('strong')).toHaveText('很冷');
  await expect.poll(seen).toBe('今天很冷');
  await page.keyboard.press('Shift+Home');
  const bar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(bar).toBeVisible();
  await page.keyboard.press('End');
  await turnMarkdown(page, 'on');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(seen).toBe('今天**很冷**');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+Home');
  await expect(page.locator('.ed-insert')).toHaveCount(0);
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(text.locator('strong')).toHaveCount(0);
  await page.keyboard.type('*');
  await expect(text.locator('strong')).toHaveText('很冷');
  // Behind it the words are plain, and it goes when the caret does.
  await page.keyboard.type('，明天');
  await expect.poll(seen).toBe('今天很冷，明天');
  // One press for each side of the sign.
  for (let count = 0; count < 4; count += 1) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('啊');
  await expect.poll(seen).toBe('今天**很冷啊**，明天');
  await expect(text.locator('strong')).toHaveText('很冷啊');

  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('见[这里](https://example.com)');
  await text.locator('span.md-address').click();
  await page.keyboard.type('example.org/a');
  await page.keyboard.press('Enter');
  await page.keyboard.type('。');
  await expect(text.locator('a')).toHaveAttribute('href', 'https://example.org/a');
  await expect(text.locator('a')).toHaveText('这里');

  await page.keyboard.press('Enter');
  await page.keyboard.type('## ');
  // What an empty one says is still said, beside its sign.
  const around = () => text.locator('[data-signs]').evaluate((one) => [getComputedStyle(one, '::before').content, getComputedStyle(one, '::after').content]);
  await expect.poll(around).toEqual(['"Title"', '"##"']);
  await page.keyboard.type('标题');
  await expect.poll(seen).toBe('##标题');
  await page.keyboard.press('Home');
  await page.keyboard.type('#');
  await expect(text.getByRole('heading', { level: 3 })).toHaveText('标题');
  await expect.poll(seen).toBe('###标题');

  // In passing a link only says that it leads somewhere, and what stands beside a sign glides.
  await text.locator('p').nth(1).click();
  await page.keyboard.press('End');
  await expect.poll(seen).toBe('见这里。');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    const glides: string[] = [];
    Object.assign(window, { glides });
    const { animate } = Element.prototype;
    Element.prototype.animate = function (this: Element, frames, how) { if (this.matches('.md-signs')) glides.push(`${this.textContent} ${(frames as Keyframe[]).at(-1)!.opacity === 1 ? 'in' : 'out'}`); return animate.call(this, frames, how); };
  });
  await page.keyboard.press('ArrowLeft');
  await expect.poll(seen).toBe('见[这里](…)。');
  await page.keyboard.press('End');
  await expect.poll(seen).toBe('见这里。');
  expect(await page.evaluate(() => (window as unknown as { glides: string[] }).glides.toSorted())).toEqual(['[ in', '[ out', '](…) in', '](…) out']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await text.getByRole('heading', { level: 3 }).click();

  // Off again, and they are gone from under the caret.
  await turnMarkdown(page, 'off');
  await page.keyboard.press('End');
  await expect(text.locator('[data-signs]')).toHaveCount(0);
  await turnMarkdown(page, 'on');
  await page.keyboard.press('End');
  await expect(text.locator('[data-signs]')).toHaveCount(1);
  // Nobody writes here any more.
  await page.getByRole('textbox', { name: 'Title' }).first().click();
  await expect(text.locator('.md-signs')).toHaveCount(0);
  await expect(text.locator('[data-signs]')).toHaveCount(0);
});

test('a paywall is one line in the text, and on it is said who may read on', async ({ inside: page }) => {
  const text = textOf(page);
  await page.goto('/p/demo-trip');
  await expect(text).toBeVisible();
  const walls = text.locator('.ed-paywall');
  await text.locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/paywall');
  await page.getByRole('option', { name: 'Paywall' }).click();
  await expect(walls).toHaveCount(1);
  // The caret goes on below it.
  await page.keyboard.type('Only for some.');
  await expect(text.locator('h2').first()).toHaveText('Only for some.The plan');
  await walls.getByRole('button', { name: 'Paid readers' }).click();
  await page.getByRole('menuitemradio', { name: 'Signed-up readers' }).click();
  await expect(walls.getByRole('button', { name: 'Signed-up readers' })).toBeVisible();

  // Put in again further down, it has moved there.
  await text.locator('p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/paywall');
  await page.getByRole('option', { name: 'Paywall' }).click();
  await expect(walls).toHaveCount(1);
  await expect(walls.getByRole('button', { name: 'Signed-up readers' })).toBeVisible();
  await page.reload();
  await expect(walls.getByRole('button', { name: 'Signed-up readers' })).toBeVisible();
});

/** The text as Markdown. */
const sourceOf = (page: Page) => page.getByRole('textbox', { name: 'Markdown source' });
const linesIn = (page: Page) => sourceOf(page).evaluate((text) => [...text.children].map((line) => line.textContent));

test('one key shows the text as Markdown, and brings it back with what was done there', async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  for (const line of ['## Rain', 'It rained **all** day.', '- one', 'two']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  await expect(text.locator('li')).toHaveCount(3);
  await page.keyboard.press('Backspace');
  await text.getByText('It rained').click({ position: { x: 4, y: 8 } });
  await page.keyboard.press('Home');
  for (let times = 0; times < 5; times += 1) await page.keyboard.press('ArrowRight');
  // The caret stays at its letter, and nothing jumps.
  const high = (of: import('@playwright/test').Locator) => of.evaluate(() => getSelection()!.getRangeAt(0).getBoundingClientRect().top);
  await page.waitForTimeout(700);
  await page.keyboard.press("ControlOrMeta+'");
  const source = sourceOf(page);
  await expect(source).toBeFocused();
  await expect(text).toBeHidden();
  expect(await linesIn(page)).toEqual(['## Rain', '', 'It rained **all** day.', '', '- one', '- two']);
  await page.keyboard.type('has ');
  await expect.poll(() => linesIn(page)).toContain('It rahas ined **all** day.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => linesIn(page)).toContain('It rained **all** day.');
  // A list goes on by itself, and ends where nothing is said.
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('three');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('It stopped.');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+b');
  expect((await linesIn(page)).slice(-3)).toEqual(['- two', '- three', '**It stopped.**']);
  const stood = await high(source);
  await page.getByRole('button', { name: 'Back to writing' }).click();
  await expect(source).toHaveCount(0);
  await expect(text).toBeFocused();
  await expect(text.locator('li')).toHaveCount(3);
  await expect(text.locator('strong').last()).toHaveText('It stopped.');
  expect(await page.evaluate(() => getSelection()!.toString())).toBe('It stopped.');
  expect(Math.abs(await high(text) - stood)).toBeLessThan(40);
  // What was done there is taken back here.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text.getByText('It stopped.')).toHaveCount(0);
});

test('what nothing brings back takes one more step, and a comment that is being written is not lost by a key', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  await page.goto('/p/demo-lake');
  await expect(textOf(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('ControlOrMeta+Backspace');
  // It is kept in the trash, so one press is enough.
  await expect(asked.getByRole('switch')).toHaveCount(0);
  await sayYes(page, 'Delete');
  await expect(page.locator('.note').last()).toContainText('trash');
  await page.goto('/trash');
  await page.getByRole('button', { name: 'Empty', exact: true }).click();
  const empty = asked.getByRole('button', { name: 'Empty', exact: true });
  await expect(asked.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(empty).toBeDisabled();
  await asked.getByText('I know this cannot be undone').click();
  await empty.click();
  await expect(page.getByText('Trash is empty')).toBeVisible();

  // What an agent asks for is one press from done, so what it would take away asks as well.
  await page.goto('/waiting');
  const want = page.locator('.want', { hasText: 'Delete “' });
  await want.getByRole('button', { name: 'Delete' }).click();
  await expect(asked).toContainText('Kept in the trash');
  await page.keyboard.press(' ');
  await expect(asked).toHaveCount(0);
  await want.getByRole('button', { name: 'Delete' }).click();
  await sayYes(page, 'Delete');
  await expect(want).toHaveCount(0);

  await page.goto('/p/demo-start');
  const text = textOf(page);
  await text.locator('p').first().click({ clickCount: 3 });
  await page.keyboard.press('ControlOrMeta+Alt+m');
  const field = page.getByRole('textbox', { name: 'Comment', exact: true });
  await field.fill('Say what the weather was.');
  await field.press('Escape');
  await expect(asked.getByRole('heading')).toHaveText('Discard the comment?');
  await page.keyboard.press('Escape');
  await expect(asked).toHaveCount(0);
  await expect(field).toHaveValue('Say what the weather was.');
  await expect(field).toBeFocused();
  await field.press('Escape');
  await sayYes(page, 'Discard');
  await expect(field).toHaveCount(0);
});

test('what an agent asks for is asked of the owner by what it would do, and as hard', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  await page.goto('/waiting');
  await expect(page.locator('.want').first()).toBeVisible();
  const heard = await page.evaluate(async () => {
    const ask = async (to: string, body: object, headers = {}, method = 'POST') => (await fetch(to, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
    const { agent, key } = await ask('/api/agents', { name: 'AI', may: 'write', spaces: null });
    await fetch(`/api/agents/${agent.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ asks: ['manage'] }) });
    const said = [];
    for (const [name, given] of [['connect_site', { drop_key: true }], ['set_preferences', { accent: 'blue' }]] as const) said.push(JSON.stringify(await ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: given } }, { Authorization: `Bearer ${key}` })));
    return said;
  });
  for (const said of heard) expect(said).toContain('waits_for_the_owner');
  const site = page.locator('.want', { hasText: 'Change the connection of' });
  await site.getByRole('button', { name: 'Allow' }).click();
  await expect(asked).toContainText('The site can no longer read its posts here');
  await asked.getByRole('button', { name: 'Cancel' }).click();
  await expect(site).toBeVisible();
  // What is set again as easily is done with one press.
  const likes = page.locator('.want', { hasText: 'Change your preferences' });
  await likes.getByRole('button', { name: 'Allow' }).click();
  await expect(likes).toHaveCount(0);
  await expect(asked).toHaveCount(0);
});

test('fewer backups for an agent cost what they cost on their own page', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  const copies = (n: number) => page.route('**/api/backups', (route) => route.fulfill({ json: { every: 'day', keep: 14, copies: Array.from({ length: n }, (_, at) => ({ name: `${at}.db`, bytes: 1, at: new Date(Date.UTC(2026, 0, 1 + at)).toISOString() })), since: 1, restores: false, drive: null } }));
  let yes = 0;
  await page.route('**/api/wants/*/yes', (route) => { yes += 1; return route.fulfill({ json: { done: true } }); });
  await page.routeWebSocket(/\/sync/u, (line) => {
    const server = line.connectToServer();
    server.onMessage((message) => {
      const said = typeof message === 'string' ? JSON.parse(message) as { type: string } : null;
      line.send(said?.type === 'wants' ? JSON.stringify({ ...said, wants: [{ id: 'fewer', agent: 'AI', what: 'set_backups', given: { keep: 3 }, post: null, at: new Date().toISOString() }] }) : message);
    });
  });
  await copies(5);
  await page.goto('/waiting');
  const allow = page.locator('.want', { hasText: 'Change the backups' }).getByRole('button', { name: 'Allow' });
  await allow.click();
  await expect(asked).toContainText('Older backups are deleted');
  await expect(asked.getByRole('button', { name: 'Allow' })).toBeDisabled();
  await asked.getByRole('button', { name: 'Cancel' }).click();
  expect(yes).toBe(0);
  // There are no more than may stay, so nothing goes.
  await page.unroute('**/api/backups');
  await copies(2);
  await allow.click();
  await expect.poll(() => yes).toBe(1);
  await expect(asked).toHaveCount(0);
});

test('backups that a drive would let go are asked about', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  const at = (day: number) => new Date(Date.UTC(2026, 0, 5 + day, 3)).toISOString();
  const plan = { every: 'day', keep: 14, copies: [], since: 1, restores: false, drive: { kinds: ['webdav'], drive: { kind: 'webdav', folder: 'Inkstone', at: 'dav.example' }, busy: null, last: at(4), trouble: null, copies: [4, 3, 2, 1, 0].map((day) => ({ id: String(day), at: at(day) })), keySafe: false } };
  const set: unknown[] = [];
  await page.route('**/api/backups', (route) => {
    if (route.request().method() === 'PATCH') set.push(route.request().postDataJSON());
    return route.fulfill({ json: { ...plan, ...Object.assign({}, ...set) } });
  });
  await page.goto('/settings/data');
  const often = page.getByRole('group', { name: 'Back up' }).or(page.getByRole('tablist', { name: 'Back up' })).or(page.getByRole('radiogroup', { name: 'Back up' })).first();
  await often.getByText('Weekly').click();
  // A drive keeps one of each week from then on.
  await expect(asked).toContainText('Older backups are deleted');
  await asked.getByRole('button', { name: 'Cancel' }).click();
  expect(set).toEqual([]);
  await often.getByText('Off').click();
  await expect.poll(() => set).toEqual([{ every: 'off' }]);
});

test('what has not reached the server yet is asked about before somebody signs out, and is still there when they do not', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  let cut = false;
  await page.routeWebSocket(/\/sync/u, (line) => {
    if (cut) return void line.close();
    const server = line.connectToServer();
    line.onMessage((message) => { if (!cut) server.send(message); });
  });
  await page.goto('/p/demo-lake');
  await textOf(page).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  cut = true;
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' Nobody has this yet.');
  await expect(textOf(page)).toContainText('Nobody has this yet.');
  // It is written down here before the page goes.
  await page.waitForTimeout(1000);
  await page.goto('/settings/account');
  await page.locator('.set-row', { hasText: 'This device' }).getByRole('button', { name: 'Sign out' }).click();
  await expect(asked).toContainText('Unsynced changes will be lost');
  await expect(asked.getByRole('button', { name: 'Sign out' })).toBeDisabled();
  await asked.getByRole('button', { name: 'Cancel' }).click();
  cut = false;
  await page.goto('/p/demo-lake');
  await expect(textOf(page)).toContainText('Nobody has this yet.');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
});

test('all posts go where the question said, and a reading that did not go out is not said to have', async ({ inside: page }) => {
  const asked = page.locator('.dialog-sure');
  let there = 'https://github.com/ada/first';
  let sent = 0;
  await page.route('**/api/sites', async (route) => {
    const { sites } = await (await route.fetch()).json() as { sites: object[] };
    await route.fulfill({ json: { sites: sites.map((site) => ({ ...site, outlet: { address: there, branch: 'main', generator: 'hugo', place: 'content/{slug}.md', front: '' } })) } });
  });
  await page.route('**/api/sites/*/outlet', (route) => { sent += 1; return route.fulfill({ json: { sent: 3, error: null } }); });
  await page.goto('/settings/sites');
  await page.getByRole('button', { name: 'Send all posts' }).first().click();
  await expect(asked).toContainText('written to ada/first');
  there = 'https://github.com/ada/second';
  await sayYes(page, 'Send');
  await expect(asked).toContainText('written to ada/second');
  expect(sent).toBe(0);
  await sayYes(page, 'Send');
  await expect(page.locator('.note').last()).toContainText('3 posts sent');
  expect(sent).toBe(1);

  await page.route('**/api/speech/of/*', async (route) => {
    const one = await (await route.fetch()).json() as { parts: object[] };
    await route.fulfill({ json: { ...one, parts: one.parts.map((part) => ({ ...part, stand: 'made', url: '/none.mp3', seconds: 1 })), left: { ...(one as { left?: object }).left, parts: 0 }, making: null, whole: true, readers: 'other', trouble: null } });
  });
  await page.route('**/api/speech/out/*', (route) => route.fulfill({ json: { ok: false } }));
  await page.goto('/p/demo-start');
  await page.locator('.head').getByRole('button', { name: 'Show side panel' }).click();
  await page.getByRole('group', { name: 'Side panel' }).getByRole('button', { name: 'Speech' }).click();
  await page.getByRole('button', { name: 'Update post' }).click();
  await sayYes(page, 'Update');
  await expect(page.locator('.note').last()).toContainText('Failed');
  await expect(page.getByText('Readers have it now')).toHaveCount(0);
  // The panel asks for the reading again when it shows the notice.
  await page.unrouteAll({ behavior: 'wait' });
});

test('what happened while it was asked counts, and not how it was before', async ({ inside: page, context }) => {
  const origin = new URL(page.url()).origin;
  const asked = page.locator('.dialog-sure');
  // It goes out while the question stands there: what readers have is not put away.
  await page.goto('/p/demo-lake');
  await expect(textOf(page)).toBeVisible();
  await page.keyboard.press('a');
  await expect(asked).toBeVisible();
  expect((await page.request.post('/api/posts/demo-lake/publish', { headers: { origin }, data: {} })).status()).toBeLessThan(300);
  await expect(page.getByRole('button', { name: 'Update', exact: true, includeHidden: true })).toBeAttached();
  await sayYes(page, 'Archive');
  await expect(page.locator('.note').last()).toContainText('Unpublish it first');
  await expect(page).toHaveURL(/demo-lake$/u);
  // Another author comes in from another page: they stay.
  await page.goto('/settings/sites');
  const listed = (of: Page) => of.locator('.writer');
  const add = async (of: Page, there: number) => {
    await expect(listed(of)).toHaveCount(there);
    await of.getByRole('button', { name: 'Add author' }).click();
    const else_ = of.getByRole('menuitem', { name: 'Someone else' });
    if (await else_.isVisible()) await else_.click();
    await expect(listed(of)).toHaveCount(there + 1);
  };
  await expect(page.getByRole('button', { name: 'Add author' })).toBeVisible();
  const had = await listed(page).count();
  await add(page, had);
  const other = await context.newPage();
  await other.goto('/settings/sites');
  await listed(page).last().getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(asked).toBeVisible();
  await add(other, had + 1);
  await expect(listed(page)).toHaveCount(had + 2);
  await sayYes(page, 'Remove');
  await expect(listed(page)).toHaveCount(had + 1);
  await expect(listed(other)).toHaveCount(had + 1);
  await other.close();
  // Only what those did who were named is taken back.
  await page.goto('/p/demo-books');
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Revert' }).click();
  const named = (await asked.getByRole('heading').textContent())!;
  const sent = page.waitForRequest(/\/take-back$/u);
  await sayYes(page, 'Revert');
  const { by } = (await sent).postDataJSON() as { by: string[] };
  expect(by.length).toBeGreaterThan(0);
  for (const one of by) expect(named).toContain(one);
});

test('others write on while somebody has it as Markdown, and neither loses a word', async ({ inside: page, context }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).toHaveURL(/\/p\/(?!demo-start)/u);
  const text = textOf(page);
  await text.click();
  for (const line of ['First here.', 'Then there.', 'Last of all.']) { await page.keyboard.type(line); await page.keyboard.press('Enter'); }
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(textOf(other)).toContainText('Last of all.');
  await page.keyboard.press("ControlOrMeta+'");
  await expect(sourceOf(page)).toBeFocused();
  // Nothing changes for them because of that.
  await textOf(other).getByText('First here.').click();
  await other.keyboard.press('End');
  await sourceOf(page).getByText('Last of all.').click();
  await page.keyboard.press('End');
  await Promise.all([other.keyboard.type(' And more of it.', { delay: 40 }), page.keyboard.type(' **Really.**', { delay: 50 })]);
  await expect(sourceOf(page)).toContainText('First here. And more of it.');
  await expect(sourceOf(page)).toContainText('Last of all. **Really.**');
  await expect(textOf(other)).toContainText('First here. And more of it.');
  await expect(textOf(other).locator('strong')).toHaveText('Really.');
  // Code that somebody has only begun takes nothing away from the others.
  await sourceOf(page).getByText('Then there.').click();
  await page.keyboard.press('Home');
  await page.keyboard.type('```js\nlet rain = 1;\n\n');
  await expect(textOf(other).locator('pre')).toContainText('let rain = 1;');
  await expect(textOf(other).locator('p', { hasText: 'Then there.' })).toBeVisible();
  await expect(textOf(other).locator('p', { hasText: 'Last of all.' })).toBeVisible();
  // Gone from here as it is, all of it is kept.
  await page.goto('/s/default');
  await expect(textOf(other).locator('pre')).toHaveCount(1);
  await expect(textOf(other)).toContainText('Then there.');
  await other.close();
});

test('a word is composed in it too', async ({ inside: page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test compose');
  await page.getByRole('button', { name: 'New post' }).first().click();
  await textOf(page).click();
  await page.keyboard.type('- a');
  await page.keyboard.press("ControlOrMeta+'");
  await expect(sourceOf(page)).toBeFocused();
  const keyboard = await page.context().newCDPSession(page);
  for (const word of ['y', 'yu', 'yu t', 'yu ti', 'yu tian']) await keyboard.send('Input.imeSetComposition', { text: word, selectionStart: word.length, selectionEnd: word.length });
  // Longer than it takes for what is typed to go over.
  await page.waitForTimeout(600);
  await keyboard.send('Input.insertText', { text: '雨天' });
  await expect.poll(() => linesIn(page)).toEqual(['- a雨天']);
  await page.keyboard.press("ControlOrMeta+'");
  await expect(textOf(page).locator('li')).toHaveText('a雨天');
});

test('keeping published status can be tried again just for the posts that were refused', async ({ inside: page }) => {
  const asked: string[] = [];
  await page.route('**/api/posts/*/adopt', async (route) => {
    asked.push(route.request().url());
    if (asked.length === 2) await route.fulfill({ json: { ok: false } });
    else await route.continue();
  });
  const posts = ['birch', 'white-willow'].map((name) => ({
    id: name, slug: name, title: name, type: 'post', html: '<p>By the river.</p>', status: 'published', visibility: 'public', published_at: '2020-02-02T00:00:00.000Z',
  }));
  await page.goto('/settings/data');
  await page.getByRole('button', { name: 'Ghost' }).waitFor();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'posts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ db: [{ data: { posts } }] })) });
  await page.getByRole('button', { name: /^Import/u }).last().click();
  await expect(page.getByText('Could not keep published status')).toBeVisible();
  await expect(page.getByText('Imported 2 posts')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Imported 2 posts')).toBeVisible();
  expect(asked).toHaveLength(3);
  expect(asked[2]).toBe(asked[1]);
  expect(asked[2]).not.toBe(asked[0]);
  expect(asked.some((url) => url.endsWith('/birch/adopt'))).toBe(false);
  expect(asked.some((url) => url.endsWith('/white-willow/adopt'))).toBe(true);
});

test('a Chinese selection counts characters, including zero for punctuation alone', async ({ inside: page }) => {
  await page.goto('/p/demo-start/zh');
  const text = textOf(page);
  await expect(text).toContainText('Inkstone 是写笔记和博客的工具');
  await text.click();
  await text.evaluate((el) => {
    const { editor } = el as unknown as { editor: Editor };
    editor.commands.setContent('<p>你好，世界！</p>');
    editor.commands.setTextSelection({ from: 1, to: 3 });
  });
  await expect(page.locator('.length')).toHaveText('2 characters');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(page.locator('.length')).toHaveText('0 characters');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.length')).toHaveText('4 characters');
});

test('an address opens the form for a problem, once', async ({ inside: page }) => {
  await page.goto('/report');
  const form = page.getByRole('dialog', { name: 'Report a problem' });
  await expect(form.getByRole('textbox')).toBeFocused();
  await expect(page.locator('.sheet .entry').first()).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/u);
  await page.reload();
  await expect(page.locator('.side')).toBeVisible();
  await expect(form).toHaveCount(0);
});

test('a long report can be copied inside its dialog without the clipboard API', async ({ inside: page }) => {
  await page.addInitScript(() => { Reflect.deleteProperty(Navigator.prototype, 'clipboard'); });
  await page.goto('/report');
  const form = page.getByRole('dialog', { name: 'Report a problem' });
  const what = '长'.repeat(1000);
  await form.getByRole('textbox').fill(what);
  await page.evaluate(() => {
    document.execCommand = () => {
      const text = document.querySelector<HTMLTextAreaElement>('dialog textarea[readonly]');
      document.title = text?.value === '长'.repeat(1000) ? 'Copied inside' : 'Outside';
      return Boolean(text);
    };
    window.open = () => null;
  });
  await form.getByRole('button', { name: 'Continue on GitHub' }).click();
  await expect(page).toHaveTitle('Copied inside');
  await expect(form.getByRole('textbox')).toHaveValue(what);
});

test('it opens for whoever is not let into the first site too', async ({ inside: page }) => {
  await page.route('**/api/library?*', async (route) => {
    const answer = await route.fetch(), all = await answer.json() as { records: { model: string; record: { id: string } }[] };
    await route.fulfill({ response: answer, json: { ...all, records: all.records.filter(({ model, record }) => model !== 'space' || record.id !== 'default') } });
  });
  await page.goto('/robots.txt');
  await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) await new Promise((done) => { indexedDB.deleteDatabase(name!).onsuccess = done; });
  });
  await page.goto('/report');
  await expect(page.locator('.side')).toBeVisible();
  const form = page.getByRole('dialog', { name: 'Report a problem' });
  await quiet(page);
  await expect(form.getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/s\/[\w-]+$/u);
  await expect(form).toHaveCount(0);
});

test('a problem is reported without an account, and nothing goes that was not shown', async ({ inside: page }) => {
  const sent: object[] = [];
  let status = 502;
  await page.route('**/api/me', async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: { ...await answer.json() as object, reports: true, runsOn: 'Docker, files on disk' } }); });
  const pending = Promise.withResolvers<void>();
  await page.route('**/api/report', async (route) => {
    sent.push(route.request().postDataJSON() as object);
    await pending.promise;
    await route.fulfill({ status, json: {} });
  });
  // What the browser knows of this library it was told the time before.
  for (let n = 0; n < 2; n += 1) { await page.goto('/tags'); await expect(page.getByRole('heading', { name: 'Tags' }).first()).toBeVisible(); await quiet(page); }
  await page.locator('.side').getByRole('button', { name: 'Help' }).click();
  await page.getByRole('menuitem', { name: 'Report a problem' }).click();
  const form = page.getByRole('dialog', { name: 'Report a problem' });
  const send = form.getByRole('button', { name: 'Send' });
  await expect(send).toBeDisabled();
  await form.getByRole('textbox').fill('It turns and turns');
  await expect(form.getByText('We receive your report and publish it on GitHub. Leave out names and secrets.')).toBeVisible();
  await expect(form.getByRole('link', { name: 'Privacy policy' })).toBeVisible();
  await expect(form.getByText('Docker, files on disk')).toBeVisible();
  const device = await form.getByText(/, \d+x\d+ at 1, /u).textContent();
  expect(device).toMatch(/^(?:Chrome|Firefox|Safari) \d+, .+, \d+x\d+ at 1, pointer, en$/u);
  // There is no log in a demo.
  await expect(form.getByRole('button', { name: 'Log' })).toHaveCount(0);
  await send.click();
  await expect(form.getByRole('textbox')).not.toBeEditable();
  await expect(form.getByRole('button', { name: 'Continue on GitHub' })).toBeDisabled();
  pending.resolve();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.getByRole('textbox')).toBeEditable();
  await expect(form.getByRole('textbox')).toHaveValue('It turns and turns');
  await form.getByRole('button', { name: 'Device' }).click();
  await expect(form.getByText(device!)).toHaveCount(0);
  status = 200;
  await send.click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('Sent. It will be public on GitHub soon')).toBeVisible();
  const where = (...more: string[]) => expect.stringMatching(new RegExp(`^${['Inkstone \\S+', ...more].join('\n')}$`, 'u'));
  expect(sent).toEqual([where('Device: .+', 'Server: Docker, files on disk'), where('Server: Docker, files on disk')].map((one) => ({ what: 'It turns and turns', where: one, log: '' })));
});

test('the owner can copy the release for this installation without requesting an update', async ({ inside: page }) => {
  await letCopy(page);
  const newer = { version: '1.2.3', url: 'https://github.com/TuuHub/inkstone/releases/tag/v1.2.3' };
  let posts = 0;
  let manual = 'docker';
  await page.route('**/api/version', (route) => {
    if (route.request().method() === 'POST') posts++;
    return route.fulfill({ json: { now: '1.2.2', newer, asked: true, manual, update: null } });
  });
  for (const [kind, button, value] of [
    ['docker', 'Copy image name', 'ghcr.io/tuuhub/inkstone:1.2.3'],
    ['cloudflare', 'Copy version', '1.2.3'],
    ['source', 'Copy release tag', 'v1.2.3'],
  ] as const) {
    manual = kind;
    await page.goto('/settings/data');
    await page.getByRole('button', { name: 'How to update' }).click();
    await page.getByRole('button', { name: button }).click();
    expect(await copied(page)).toBe(value);
  }
  await page.getByRole('button', { name: 'Set up updates' }).click();
  await expect(page.locator('.doc-beside').getByText('From the settings', { exact: true }).first()).toBeInViewport();
  expect(posts).toBe(0);
});

test('a connected updater waits for confirmation and then shows progress', async ({ inside: page }) => {
  let posts = 0;
  const newer = { version: '1.2.3', url: 'https://github.com/TuuHub/inkstone/releases/tag/v1.2.3' };
  await page.route('**/api/version', (route) => {
    if (route.request().method() === 'POST') posts++;
    return route.fulfill({ json: { now: '1.2.2', newer, asked: true, update: posts ? 'under way' : 'ready' } });
  });
  await page.goto('/settings/data');
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.locator('.dialog-sure')).toContainText('Update to 1.2.3?');
  expect(posts).toBe(0);
  await sayYes(page, 'Update');
  await expect(page.getByRole('button', { name: 'Updating', exact: true })).toBeDisabled();
  expect(posts).toBe(1);
});
