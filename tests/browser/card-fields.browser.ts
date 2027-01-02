import type { Editor } from '@tiptap/core';
import type { Locator } from '@playwright/test';

import { LINED } from '../../packages/text/src/cards.ts';
import { expect, test, textOf, type Page } from './page.ts';

const paste = (field: Locator, words: string) => field.evaluate((el, given) => {
  const data = new DataTransfer();
  data.setData('text/plain', given);
  el.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
}, words);

async function start(page: Page) {
  await page.getByRole('button', { name: 'New post' }).first().click();
  await expect(page).not.toHaveURL(/demo-start/u);
  const text = textOf(page);
  await text.click();
  return text;
}

test.describe('delayed paste responses', () => {
  // The requests must reach the controlled routes even in a browser with an active worker.
  test.use({ serviceWorkers: 'block' });

  for (const undo of [false, true]) {
    test(`a late player leaves an identical caption alone, undo ${undo}`, async ({ inside: page }) => {
      const url = 'https://163cn.tv/Rain01';
      const hold = Promise.withResolvers<void>();
      await page.route('**/api/player?*', async (route) => {
        await hold.promise;
        await route.fulfill({ json: { player: { type: 'embed', attrs: { src: 'https://example.org/embed', w: null, h: 86 } } } });
      });
      const text = await start(page);
      await paste(text, `![](https://example.org/a.jpg "${url}")\n\nBetween`);
      await expect(text.locator('.ed-caption')).toHaveText(url);
      await text.locator('p', { hasText: 'Between' }).click();
      await page.keyboard.press('ControlOrMeta+End');
      await page.keyboard.press('Enter');
      const requested = page.waitForRequest('**/api/player?*');
      await paste(text, url);
      await requested;
      if (undo) await page.keyboard.press('ControlOrMeta+z');
      const response = page.waitForResponse('**/api/player?*');
      hold.resolve();
      await (await response).finished();
      await expect(text.locator('.ed-embed')).toHaveCount(undo ? 0 : 1);
      await expect(text.locator('.ed-caption').first()).toHaveText(url);
      if (undo) {
        await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
        await page.reload();
        await expect(text.locator('.ed-figure .ed-caption')).toHaveText(url);
      }
    });

    test(`a page title belongs only to its own quotation, undo ${undo}`, async ({ inside: page }) => {
      const url = 'https://example.com/rain#:~:text=Rain';
      const hold = Promise.withResolvers<void>();
      await page.route('**/api/face?*', async (route) => {
        await hold.promise;
        await route.fulfill({ json: { face: { title: 'Weather' } } });
      });
      const text = await start(page);
      await paste(text, `[example.com](${url})\n\nBetween`);
      await expect(text.locator('a').first()).toHaveText('example.com');
      await page.keyboard.press('ControlOrMeta+End');
      await page.keyboard.press('Enter');
      const requested = page.waitForRequest('**/api/face?*');
      await paste(text, url);
      await requested;
      if (undo) await page.keyboard.press('ControlOrMeta+z');
      const response = page.waitForResponse('**/api/face?*');
      hold.resolve();
      await (await response).finished();
      if (!undo) await expect(text.locator('blockquote a')).toHaveText('Weather');
      await expect(text.locator('a').first()).toHaveText('example.com');
    });
  }
});

for (const kind of ['figure', 'gallery']) {
  test(`formatting and pasting inside a ${kind} cannot replace or split it`, async ({ inside: page }) => {
    await page.goto('/p/demo-trip');
    const text = textOf(page);
    const cards = text.locator('.ed-' + kind);
    const caption = cards.first().locator('.ed-caption');
    await caption.click();
    const images = () => cards.locator('img').evaluateAll((all) => all.map((img) => img.getAttribute('src')));
    const select = async () => {
      await caption.evaluate((el) => {
        const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode()!;
        window.getSelection()!.setBaseAndExtent(words, 0, words, words.textContent!.length);
      });
      await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(await caption.textContent());
    };
    const before = await images();
    const original = await caption.textContent();
    for (const key of ['ControlOrMeta+Alt+2', 'ControlOrMeta+Shift+8', 'ControlOrMeta+Shift+9', 'ControlOrMeta+Shift+Backslash']) {
      await page.keyboard.press(key);
      expect(await images()).toEqual(before);
      await expect(caption).toHaveText(original!);
    }
    await paste(text, '## Head');
    expect(await images()).toEqual(before);
    await expect(caption).toContainText('Head');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(caption).toHaveText(original!);
    await caption.click();
    await select();
    await paste(text, '- one\n- two');
    expect(await images()).toEqual(before);
    await expect(caption).toContainText('two');
    await select();
    await page.keyboard.press('Backspace');
    await expect(caption).toHaveText('');
    await page.keyboard.type('## ');
    expect(await images()).toEqual(before);
    await expect(caption).toHaveText('##');
    await select();
    await page.keyboard.press('Enter');
    await page.keyboard.type('Next line');
    await expect(caption).toHaveText('##');
    await expect(text.locator('p', { hasText: /^Next line$/u })).toHaveCount(1);
  });

  test(`typing, direct insertion and composition leave a selected ${kind} intact`, async ({ inside: page, browserName }) => {
    await page.goto('/p/demo-trip');
    const text = textOf(page);
    const card = text.locator('.ed-' + kind).first();
    const caption = card.locator('.ed-caption');
    const original = await caption.textContent();
    for (const words of ['Typed', '🥳', '雪', '雨', '']) {
      if (words === '雪' && browserName !== 'chromium') break;
      await card.locator('img').first().click();
      await expect(card).toHaveAttribute('data-selected');
      if (words === 'Typed') await page.keyboard.type(words);
      else if (words === '🥳') await page.keyboard.insertText(words);
      else {
        const keyboard = await page.context().newCDPSession(page);
        for (const typed of (words === '雨' ? ['y', 'yu'] : ['xue'])) {
          await keyboard.send('Input.imeSetComposition', { text: typed, selectionStart: typed.length, selectionEnd: typed.length });
        }
        if (words) await keyboard.send('Input.insertText', { text: words });
        else await keyboard.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
        await keyboard.detach();
      }
      await expect(caption).toHaveText(original!);
      await expect.poll(() => text.evaluate((el) => {
        const { $from } = (el as HTMLElement & { editor: Editor }).editor.state.selection;
        return [$from.parent.type.name, $from.parent.textContent];
      })).toEqual(['paragraph', words]);
    }
  });
}

test('block commands inside every card field preserve its owner and neighbours', async ({ inside: page }) => {
  await page.goto('/p/demo-trip');
  const text = textOf(page);
  await text.locator('.ed-gallery').first().waitFor();
  const failures = await text.evaluate((el, kinds) => {
    const { editor } = el as HTMLElement & { editor: Editor };
    const { schema, doc } = editor.state;
    const paragraph = (words: string) => schema.node('paragraph', null, schema.text(words));
    const wrong: string[] = [];
    for (const type of kinds) {
      const attrs = doc.children.find((node) => node.type.name === type)?.attrs ?? { url: 'https://example.org', href: 'https://example.org', src: 'https://example.org/embed', title: 'Test' };
      for (const [from, to] of [[0, 0], [2, 2], [0, 4]] as const) {
        const owner = schema.node(type, attrs, to ? schema.text('ABCD') : undefined);
        const before = schema.node('doc', null, [paragraph('L'), owner, paragraph('R')]);
        editor.commands.setContent(before);
        editor.commands.setTextSelection({ from: 4 + from, to: 4 + to });
        for (const command of [
          () => editor.commands.toggleHeading({ level: 2 }),
          () => editor.commands.toggleBulletList(),
          () => editor.commands.toggleCodeBlock(),
          () => editor.commands.insertContent([{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Head' }] }]),
        ]) {
          command();
          if (!editor.state.doc.eq(before)) { wrong.push(`${type} ${from}..${to} ${editor.state.doc.toString()}`); break; }
        }
      }
    }
    return wrong;
  }, [...LINED]);
  expect(failures).toEqual([]);
});

test('Escape discards changes to a picture even when the address is invalid', async ({ inside: page }) => {
  await page.goto('/p/demo-trip');
  const box = textOf(page).locator('.ed-figure').first();
  await box.locator('img').click();
  for (const [field, draft] of [['Alt text', 'Discard this'], ['Link', 'https://example.org/discard'], ['Link', 'invalid']] as const) {
    const button = box.getByRole('button', { name: field, exact: true });
    await button.click();
    const input = page.locator('.ed-ask input');
    const old = await input.inputValue();
    await input.fill(draft);
    await input.press('Escape');
    await expect(input).toHaveCount(0);
    await button.click();
    await expect(input).toHaveValue(old);
    await input.press('Escape');
  }
});

test('Escape cancels a file name and Enter keeps it', async ({ inside: page }) => {
  const text = await start(page);
  await paste(text, '```js title="old.js"\nlet a = 1\n```');
  const name = text.locator('.ed-code-name input');
  await name.fill('discard.js');
  await name.press('Escape');
  await expect(text).toBeFocused();
  await expect(name).toHaveValue('old.js');
  await name.fill('new.js');
  await name.press('Enter');
  await expect(text).toBeFocused();
  await expect(name).toHaveValue('new.js');
});

test('Shift and arrows keep the focus in the title and in a toggle', async ({ inside: page }) => {
  await page.goto('/p/demo-trip');
  const title = page.locator('textarea.title');
  await title.focus();
  await title.press('ControlOrMeta+End');
  await title.press('Shift+ArrowDown');
  await expect(title).toBeFocused();
  const toggle = textOf(page).locator('.ed-toggle input').first();
  await toggle.click();
  await toggle.press('Shift+ArrowUp');
  await expect(toggle).toBeFocused();
  await toggle.press('Shift+ArrowDown');
  await expect(toggle).toBeFocused();
});

test('Enter in the title puts a paragraph before the first picture', async ({ inside: page }) => {
  const text = await start(page);
  await paste(text, '![](https://example.org/a.jpg "Forest")\n\nAfter.');
  await expect(text.locator('.ed-caption')).toHaveText('Forest');
  const title = page.locator('textarea.title');
  await title.fill('Rain');
  await title.press('Enter');
  await page.keyboard.type('Before.');
  await expect(text.locator('> :first-child')).toHaveText('Before.');
  await expect(text.locator('.ed-caption')).toHaveText('Forest');
});

test('one paste into an empty title is one undo and redo, separate from later typing', async ({ inside: page }) => {
  const text = await start(page);
  const title = page.locator('textarea.title');
  await title.click();
  await paste(title, 'A title\n\nBody');
  await expect(title).toHaveValue('A title');
  await page.keyboard.type('!');
  await expect(text).toHaveText('Body!');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(text).toHaveText('Body');
  await expect(title).toHaveValue('A title');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveValue('');
  await expect(text).toHaveText('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(title).toHaveValue('A title');
  await expect(text).toHaveText('Body');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(text).toHaveText('Body!');
});

test('a card can still be moved by its handle while writing its caption', async ({ inside: page }) => {
  const text = await start(page);
  await paste(text, 'Before.\n\n![](https://example.org/a.jpg "Forest")\n\nAfter.');
  const caption = text.locator('.ed-caption');
  await caption.click();
  const here = (await text.locator('.ed-figure').boundingBox())!;
  await page.mouse.move(here.x + 12, here.y + 12);
  const grip = page.locator('.ed-grip');
  await expect.poll(async () => {
    const box = await grip.boundingBox();
    return box && Math.abs(box.y + box.height / 2 - here.y - 14);
  }).toBeLessThan(6);
  await grip.hover();
  await page.mouse.down();
  const target = (await text.locator('p', { hasText: 'Before.' }).boundingBox())!;
  await page.mouse.move(target.x + 40, target.y + 2, { steps: 8 });
  await expect(page.locator('.ed-aim[data-on]')).toHaveCount(1);
  await page.mouse.up();
  await expect(text.locator('> :first-child .ed-caption')).toHaveText('Forest');
});

for (const name of ['audio', 'video', 'file', 'bookmark', 'embed']) {
  test(`Escape removes the empty ${name} card`, async ({ inside: page }) => {
    const text = await start(page);
    await page.keyboard.type('/' + name);
    await page.getByRole('option').first().click();
    const address = text.locator('.song-ask input[inputmode=url]');
    await expect(address).toBeVisible();
    expect(await text.evaluate((el) => (el as HTMLElement & { editor: Editor }).editor.state.doc.firstChild?.type.name)).toBe(name);
    await address.press('Escape');
    await expect(address).toHaveCount(0);
    await expect(text).toBeFocused();
    expect(await text.evaluate((el) => (el as HTMLElement & { editor: Editor }).editor.state.doc.firstChild?.type.name)).toBe('paragraph');
  });
}

test.describe('a pending quotation', () => {
  test.use({ serviceWorkers: 'block' });
  test('editing the quotation elsewhere leaves its source ready for a title', async ({ inside: page }) => {
    const hold = Promise.withResolvers<void>();
    await page.route('**/api/face?*', async (route) => {
      await hold.promise;
      await route.fulfill({ json: { face: { title: 'Weather' } } });
    });
    const text = await start(page);
    const requested = page.waitForRequest('**/api/face?*');
    await paste(text, 'https://example.org/rain#:~:text=Rain');
    await requested;
    const other = await page.context().newPage();
    await other.goto(page.url());
    const first = textOf(other).locator('blockquote p').first();
    await expect(first).toHaveText('Rain');
    await first.click();
    await other.keyboard.press('End');
    await other.keyboard.type('!');
    await expect(text.locator('blockquote p').first()).toHaveText('Rain!');
    hold.resolve();
    await page.bringToFront();
    await expect(text.locator('blockquote a')).toHaveText('Weather');
  });
});

test('the pasted title can still be undone after somebody deletes the heading', async ({ inside: page }) => {
  const text = await start(page);
  const title = page.locator('textarea.title');
  await title.click();
  await paste(title, 'My title\n\n## Heading');
  await expect(title).toHaveValue('My title');
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();
  const other = await page.context().newPage();
  await other.goto(page.url());
  const theirs = textOf(other);
  await expect(theirs.locator('h2')).toHaveText('Heading');
  await theirs.evaluate((el) => {
    const { view } = (el as HTMLElement & { editor: Editor }).editor;
    view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
  });
  await expect(text).toHaveText('');
  await page.bringToFront();
  await text.click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveValue('');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(title).toHaveValue('My title');
  await expect(text).toHaveText('');
});

test('undoing template numbering leaves later writing alone', async ({ inside: page }) => {
  const text = await start(page);
  await paste(text, '## Question 1. Limits\n\n## Question 2. Series\n\nLast line');
  await expect(text.locator('h2')).toHaveText(['Question 1. Limits', 'Question 2. Series']);
  // The shortcut above an empty post disappears once the pasted text is measured.
  await page.locator('.head').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Template', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Homework' }).click();
  await expect(text.locator('h2')).toHaveText(['Limits', 'Series']);
  await text.locator('p', { hasText: 'Last line' }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' remains.');
  await page.locator('.said .note').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(text).toContainText('Last line remains.');
  await expect(text.locator('h2')).toHaveText(['Question 1. Limits', 'Question 2. Series']);
});
