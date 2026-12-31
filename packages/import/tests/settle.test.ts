import { afterAll, beforeAll, expect, test } from 'bun:test';

import { readShelf, settleHtml, takePasted } from '../src/index.ts';
import { file, giveBack, lend } from './parser.ts';

beforeAll(lend);
afterAll(giveBack);

test('whoever wrote it, there is one way to write a thing', () => {
  const film = '<figure class="kg-card kg-embed-card kg-width-regular"><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" width="16" height="9"></iframe></figure>';
  expect(settleHtml('<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">https://youtu.be/abcdefghijk</div></figure>')).toBe(film);
  const two = (box: string) => settleHtml(box).replace(/ kg-width-\w+/u, '');
  const gallery = '<figure class="kg-card kg-gallery-card"><div class="kg-gallery-row"><div class="kg-gallery-image"><img src="1.jpg"></div><div class="kg-gallery-image"><img src="2.jpg"></div></div></figure>';
  expect(two('<figure class="wp-block-gallery"><figure class="wp-block-image"><img src="1.jpg"></figure><figure class="wp-block-image"><img src="2.jpg"></figure></figure>')).toBe(gallery);
  expect(two('<figure><img src="1.jpg"><img src="2.jpg"></figure>')).toBe(gallery);
  // Lines, headings, notes, and a list as Word has it.
  expect(settleHtml('<h1>A</h1><p>one<br><br>two</p><p>&nbsp;</p>')).toBe('<h2>A</h2><p>one</p><p>two</p>');
  expect(settleHtml('One<br>\n<br><a href="/x">Two</a><br>Three')).toBe('<p>One</p><p><a href="/x">Two</a><br>Three</p>');
  expect(settleHtml('<p>one</p><p><br></p><p>two</p>')).toBe('<p>one</p><p>two</p>');
  expect(settleHtml('<p>x<sup><a href="#fn1" id="ref1">1</a></sup></p><ol><li id="fn1">One <a href="#ref1">↑</a></li></ol>')).toBe('<p>x[^1]</p><p>[^1]: One</p>');
  expect(settleHtml('<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·</span>Apples</p>')).toBe('<ul><li><p>Apples</p></li></ul>');
});

test('an address of the site\'s own, and what has no shape', () => {
  const mark = (address: string) => (address.startsWith('https://example.com/clip/') ? `[!clip ${address.split('/').at(-1)}]` : null);
  expect(settleHtml('<iframe src="https://example.com/clip/7"></iframe>', { mark })).toBe('<p>[!clip 7]</p>');
  const form = '<form><input name="q"></form>';
  expect(settleHtml(form)).toBe(form);
  expect(new DOMParser().parseFromString(settleHtml(form, { keep: true }), 'text/html').querySelector('div')!.getAttribute('data-raw-html')).toBe(form);
});

test('pictures on the clipboard are taken in', () => {
  const page = new DOMParser().parseFromString('<p><img src="data:image/png;base64,iVBORw0KGgo=" width="9"><img src="https://a.b/1.png"><img src="file:///C:/x.png"></p>', 'text/html');
  const taken: Blob[] = [];
  takePasted(page.body, '', (picture) => `/media/${taken.push(picture)}.png`);
  expect(page.body.innerHTML).toBe('<p><img src="/media/1.png"><img src="https://a.b/1.png"></p>');
  expect([taken.length, taken[0]!.type, taken[0]!.size]).toEqual([1, 'image/png', 8]);
});

test.each([['ghost.json', 'Ghost', '__GHOST_URL__'], ['wordpress.xml', 'WordPress', null]] as const)('%s: a whole export, with nobody else to help', async (name, from, home) => {
  const shelf = await readShelf(new Map([[name, await file(name)]]));
  expect([shelf.from, shelf.home]).toEqual([[from], home]);
  expect(shelf.posts.length).toBeGreaterThan(5);
  for (const { html } of shelf.posts) {
    const settled = settleHtml(html!);
    expect(settled).not.toMatch(/wp-block-(?:gallery|embed|button|file)|<h1/u);
    // What is settled stays as it is.
    expect(settleHtml(settled)).toBe(settled);
  }
});

test('a lazy image keeps a relative web address and ignores non-web addresses', () => {
  expect(settleHtml('<img data-src="../rain.png">')).toContain(' src="../rain.png"');
  expect(settleHtml('<img data-src="file:///rain.png">')).not.toContain(' src="file:');
});
