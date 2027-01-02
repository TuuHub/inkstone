import type { Editor } from '@tiptap/core';
import { expect, test, textOf } from './page.ts';

for (const mode of ['rich', 'source', 'switch']) test(`pasting a file keeps the original target in ${mode} mode`, async ({ inside: page }) => {
  await page.getByRole('button', { name: 'New post' }).first().click();
  const text = textOf(page);
  await text.click();
  await page.keyboard.type('Start');
  await page.keyboard.press('Enter');
  await page.keyboard.type('KeepMe');
  if (mode !== 'rich') await page.keyboard.press("ControlOrMeta+'");
  const field = mode === 'rich' ? text : page.getByRole('textbox', { name: 'Markdown source' });
  await field.evaluate(async (el) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    canvas.getContext('2d')!.fillRect(1, 1, 22, 22);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((made) => resolve(made!)));
    const hold = Promise.withResolvers<void>();
    const decode = window.createImageBitmap;
    window.createImageBitmap = (async (image: ImageBitmapSource) => {
      window.createImageBitmap = decode;
      await hold.promise;
      return decode(image);
    }) as typeof createImageBitmap;
    window.addEventListener('finish-decoding', () => hold.resolve(), { once: true });
    const { editor } = el as HTMLElement & { editor: Editor };
    editor.commands.setTextSelection(6);
    editor.view.focus();
    const data = new DataTransfer();
    data.items.add(new File([blob], 'probe.png', { type: 'image/png' }));
    el.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
  });
  if (mode === 'switch') {
    await page.keyboard.press("ControlOrMeta+'");
    await expect(text).toBeVisible();
  } else {
    await field.evaluate((el) => {
      const { editor } = el as HTMLElement & { editor: Editor };
      const end = editor.state.doc.content.size - 1;
      editor.commands.setTextSelection({ from: end - 6, to: end });
    });
  }
  await page.evaluate(() => window.dispatchEvent(new Event('finish-decoding')));
  if (mode === 'rich') await expect(text.locator('.ed-figure')).toHaveCount(1);
  if (mode === 'source') await expect(field).toContainText('![');
  const result = mode === 'switch' ? text : field;
  await expect.poll(() => result.evaluate((el) => {
    const { doc, selection } = (el as HTMLElement & { editor: Editor }).editor.state;
    return [doc.toString(), doc.textBetween(selection.from, selection.to)];
  })).toEqual([expect.stringMatching(mode === 'source' ? /Start.*!\[.*KeepMe/u : /Start.*figure.*KeepMe/u), mode === 'switch' ? '' : 'KeepMe']);
});

test.describe('widget drafts', () => {
  test.use({ serviceWorkers: 'block' });
  test('each pasted widget receives its own file', async ({ inside: page }) => {
    const received: string[] = [];
    await page.route('**/api/widgets', async (route) => {
      const body = route.request().postDataJSON() as { code: string };
      received.push(body.code);
      await route.fulfill({ json: { src: '/widgets/test.jsx', title: 'Test', notes: [] } });
    });
    await page.getByRole('button', { name: 'New post' }).first().click();
    const text = textOf(page);
    await text.click();
    await text.evaluate((el) => {
      const data = new DataTransfer();
      for (const name of ['First', 'Second']) data.items.add(new File(['<p>' + name + '</p>'], name + '.html', { type: 'text/html' }));
      el.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data }));
    });
    await expect.poll(() => received.toSorted()).toEqual(['<p>First</p>', '<p>Second</p>']);
  });
});
