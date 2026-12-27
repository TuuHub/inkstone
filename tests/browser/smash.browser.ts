// The mode in which every key lands like a blow. All it may do is be seen and heard.

import { expect, test, textOf, type Page } from './page.ts';

/** Without the word for it, which would stand in the text. */
const turnOn = async (page: Page) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('duang');
  await page.getByRole('option', { name: 'Turn on smash mode' }).click();
  await expect(page.locator('.smash[data-on]')).toBeAttached();
  await textOf(page).click();
};
const begin = async (page: Page) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  await textOf(page).click();
};
/** How many letters still glow. Not every browser can show it. */
const hot = (page: Page) => page.evaluate(() => ('highlights' in CSS ? [...CSS.highlights].filter(([name]) => name.startsWith('smash-')).reduce((all, [, those]) => all + those.size, 0) : null));
/** What the page was moved by. */
const moved = (page: Page) => page.locator('.app').evaluate(({ style }: HTMLElement) => style.translate + style.rotate + style.scale);

test('nothing of it is there until somebody finds it, and it leaves nothing behind', async ({ inside: page }) => {
  await begin(page);
  await page.keyboard.type('Quiet');
  await expect(textOf(page).locator('p').first()).toHaveText('Quiet');
  // It stirs. Whoever goes on writing something else has seen a ghost.
  await page.keyboard.type(' duang duang');
  await expect(page.locator('.smash')).toBeAttached();
  await page.keyboard.type(', so');
  await expect(page.locator('.smash')).toHaveCount(0);
  await expect(textOf(page).locator('p').first()).toHaveText('Quiet duang duang, so');
  for (let n = 0; n < 4; n++) await page.keyboard.press('Backspace');
  // Whoever goes on before the next picture is drawn is left with nothing of it either.
  await page.keyboard.type(' duang');
  await expect(page.locator('.smash')).toBeAttached();
  await page.waitForTimeout(400);
  await textOf(page).evaluate(async (text) => {
    const press = (key: string) => text.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    for (const letter of ' duang') press(letter);
    for (let n = 0; n < 20; n++) await Promise.resolve();
    press('s');
  });
  await page.waitForTimeout(600);
  await expect(page.locator('.smash')).toHaveCount(0);
  expect(await hot(page) || 0).toBe(0);
  for (let n = 0; n < 6; n++) await page.keyboard.press('Backspace');
  await page.keyboard.type(' duang duang duang');
  await expect(page.locator('.smash[data-on]')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(page.locator('.smash')).toHaveCount(0);
  // The key has left the text too, as it always does.
  await textOf(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('!');
  await expect(textOf(page).locator('p').first()).toHaveText('Quiet duang duang duang duang duang!');
  await page.reload();
  await expect(textOf(page).locator('p').first()).toHaveText('Quiet duang duang duang duang duang!');
  await expect(page.locator('.smash')).toHaveCount(0);
});

test('every key is counted, and the text and the way back are what they are without it', async ({ inside: page, browserName }) => {
  await begin(page);
  await turnOn(page);
  const lines = textOf(page).locator('p');
  const count = page.locator('.smash b');
  // On a slow machine what comes of a key comes long after it, and is one blow with it all the same.
  await page.evaluate(() => { window.addEventListener('keydown', () => { const from = performance.now(); while (performance.now() - from < 60); }); });
  await page.keyboard.type('Read the rain');
  // The letters glow where they stand and cool down, and nothing is put into the text for it.
  await expect.poll(() => hot(page)).not.toBe(0);
  await expect(lines).toHaveText(['Read the rain']);
  await expect(count).toHaveText('×13');
  expect(await lines.first().innerHTML()).toBe('Read the rain');
  await expect.poll(() => hot(page).then((many) => many || 0)).toBe(0);
  // It lies over all of the page, and a press goes through it.
  expect(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.smash') ?? null)).toBeNull();
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.keyboard.type('And go!');
  await page.keyboard.press('Backspace');
  await expect(lines).toHaveText(['Read the rain', 'And go']);
  if (browserName === 'chromium') {
    // An input method: each key of it, and then what was chosen.
    const keyboard = await page.context().newCDPSession(page);
    for (const text of ['w', 'wo', 'woq', 'woqu']) await keyboard.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await keyboard.send('Input.insertText', { text: '我去' });
    await expect(lines).toHaveText(['Read the rain', 'And go我去']);
    // By then the last one is down.
    await page.waitForTimeout(500);
    await expect(count).toHaveText('×27');
  }
  // The slower the machine, the more steps there are.
  for (let n = 0; n < 40 && (await lines.allTextContents()).join('') !== ''; n++) await page.keyboard.press('ControlOrMeta+z');
  await expect(lines).toHaveText(['']);
  const all = ['Read the rain', browserName === 'chromium' ? 'And go我去' : 'And go'];
  for (let n = 0; n < 40 && (await lines.allTextContents()).join('\n') !== all.join('\n'); n++) await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(lines).toHaveText(all);
  // Whoever stops begins from nothing.
  await expect(count).not.toHaveAttribute('data-on');

  // The title too.
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.click();
  await page.keyboard.type('Thunder');
  await expect(title).toHaveValue('Thunder');
  await expect(count).toHaveText('×7');
  await expect(page.locator('.smash')).toHaveCSS('pointer-events', 'none');
});

test.describe('for whom things may move', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' }, viewport: { width: 900, height: 560 } });
  test('the page is shaken, stands as it did, and is left alone once it is off', async ({ inside: page }) => {
    test.setTimeout(120_000);
    await begin(page);
    // At the foot of the page there is nothing, until what was thrown up has come down there and lies.
    const foot = () => page.screenshot({ clip: { x: 420, y: 536, width: 180, height: 24 } });
    const bare = await foot();
    // The word itself comes down over all of it, and goes. It is looked for on every frame, for it does not stay long.
    const word = page.waitForFunction(() => document.querySelector('.smash')?.shadowRoot?.querySelector('strong')?.textContent);
    await turnOn(page);
    expect(await (await word).jsonValue()).toBe('DUANG!');
    await expect(page.locator('.smash strong')).toHaveCount(0);
    // Every move is noted as it is made: on a slow machine all of them may fall between two looks at the page.
    const moves = await page.evaluateHandle(() => {
      const app = document.querySelector<HTMLElement>('.app')!;
      const seen: string[] = [];
      new MutationObserver(() => { if (app.style.translate) seen.push(app.style.translate); }).observe(app, { attributeFilter: ['style'] });
      return seen;
    });
    await page.keyboard.type('Boom');
    await expect.poll(() => moves.evaluate((seen) => seen.length)).toBeGreaterThan(0);
    await expect.poll(() => moved(page)).toBe('');
    // Where a browser has nothing to draw with, as Firefox without a graphics card, nothing is thrown up, and all else is as it is elsewhere.
    const draws = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
    expect((await foot()).equals(bare)).toBe(!draws);
    // What flies takes longer on a slow machine, and is meant to (smash/stage.ts): it only has to come to an end.
    await expect(page.locator('.smash:not([data-on])')).toBeAttached({ timeout: 60_000 });
    expect((await foot()).equals(bare)).toBe(true);
    await expect(textOf(page).locator('p')).toHaveText(['Boom']);
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('smash');
    await page.getByRole('option', { name: 'Turn off smash mode' }).click();
    await expect(page.locator('.smash')).toHaveCount(0);
    expect(await moved(page)).toBe('');
    expect(await page.evaluate(() => ('highlights' in CSS ? [...CSS.highlights.keys()].filter((name) => name.startsWith('smash-')) : []))).toEqual([]);
  });  test('on a slow machine the page is still soon enough', async ({ inside: page }) => {
    await begin(page);
    await turnOn(page);
    await expect(page.locator('.smash strong')).toHaveCount(0);
    await expect.poll(() => moved(page)).toBe('');
    // Five pictures a second, and after each a look at whether the page is still.
    const shaken = await page.evaluateHandle(() => {
      const { style } = document.querySelector<HTMLElement>('.app')!;
      let moves = 0;
      const real = window.requestAnimationFrame.bind(window);
      return { real, pictures: new Promise<number>((done) => {
        window.requestAnimationFrame = (draw) => window.setTimeout(() => {
          draw(performance.now());
          if (style.translate) moves += 1; else if (moves) done(moves);
        }, 200);
      }) };
    });
    // One that was asked for before is not among them, and is let go by: the page could be shaken in it, and be still in the next.
    await shaken.evaluate(({ real }) => new Promise<void>((done) => { real(() => real(() => done())); }));
    await page.keyboard.type('B');
    // Counted and not timed: how long each takes is up to the machine this runs on. At this pace it is a second and a half.
    expect(await shaken.evaluate(({ pictures }) => pictures)).toBeLessThan(8);
  });
});
