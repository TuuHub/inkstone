import { expect, test } from 'bun:test';

import { borrow, type Said } from '#core/server/borrow.ts';

const was: Said = { title: 'Before', html: '<p>The first line of it.</p><h2>One</h2><p>And the last.</p>', description: 'What it was about', publishedAt: '2026-01-02T03:04:05Z', shareImage: 'https://a.b/old.jpg', lang: 'en' };
const now: Said = { title: 'After <all>', html: '<p>New words.</p><h2>Two</h2><h3>Three</h3>', description: 'What it is about', publishedAt: '2026-05-06T03:04:05Z', shareImage: '', lang: 'en' };
const HERE = 'https://ink.example/draft/key/en';
const page = (text: string, around = '') => `<!doctype html><html><head><title>Before | Site</title><link rel="stylesheet" href="/a.css" integrity="sha256-x" crossorigin="anonymous"><link rel="preload stylesheet" href="/b.css"><link rel="preload" href="/c.js"><meta http-equiv="refresh" content="0"><script>steal()</script></head>
<body><nav><a href="/x">Home</a></nav><h1> Before </h1><img src="https://a.b/old.jpg"><p class="day">January 2, 2026 · 3 min</p><p>What it was about</p>${around}${text}<footer>Before everything<script src="/c.js"></script><iframe src="https://ads.example"></iframe></footer></body></html>`;
const lend = (source: string) => borrow(source, 'https://site.example/before/', HERE, was, now);

test('a draft takes the place of a post in its page', () => {
  const html = lend(page('<div class="post"><p>The first line of it.</p><h2 id="one">One</h2><p>And the last.</p><div hidden data-inkstone-release="1"></div></div>', '<ul class="toc"><li><a href="#one" title="One">One</a></li></ul>'))!;
  expect(html).toContain('<div class="post"><p>New words.</p><h2 id="part-1">Two</h2><h3 id="part-2">Three</h3></div>');
  expect(html).toContain(`<ul class="toc"><li><a href="${HERE}#part-1">Two</a></li><li><a href="${HERE}#part-2">Three</a></li></ul>`);
  expect(html).toContain('<title>After &lt;all&gt; | Site</title>');
  expect(html).toContain('<h1>After &lt;all&gt;</h1>');
  expect(html).toContain('May 6, 2026 · 3 min');
  expect(html).toContain('<p>What it is about</p>');
  expect(html).not.toContain('old.jpg');
  expect(html).toContain('<base href="https://site.example/before/">');
});

test('nothing of the page runs, and its styles are still read', () => {
  const html = lend(page('<div><p>The first line of it.</p><p>And the last.</p></div>'))!;
  for (const gone of ['steal', 'c.js', 'ads.example', 'http-equiv', 'integrity', 'crossorigin']) expect(html).not.toContain(gone);
  expect(html).toContain('<link rel="stylesheet" href="/a.css">');
  expect(html).toContain('href="/b.css"');
  expect(html.match(/<script/gu)).toHaveLength(1);
});

test('a title or notes in the same box as the text are told apart from it', () => {
  const box = lend('<body><article><h1>Before</h1><time>2026-01-02</time><p><img src="/p.jpg"></p><p>The first line of it.</p><pre>coloured by the site</pre><p>And the last.</p><div data-inkstone-release="1"></div><section class="footnotes">old note</section></article><p>Next</p>')!;
  expect(box).toContain('<h1>After &lt;all&gt;</h1><time>2026-05-06</time>');
  for (const gone of ['coloured', 'And the last', 'old note']) expect(box).not.toContain(gone);
  expect(box).toContain('<p>Next</p>');
});

test('the day is the one it is where the writer is, however the page counts days', () => {
  const box = (day: string) => `<body><article><h1>Before</h1><time>${day}</time><p>The first line of it.</p><p>And the last.</p></article></body>`;
  // Late in the evening in UTC, and the next morning in Shanghai.
  const [before, after] = [{ ...was, publishedAt: '2026-01-02T20:00:00Z', zone: 'Asia/Shanghai' }, { ...now, publishedAt: '2026-05-06T20:00:00Z', zone: 'Asia/Shanghai' }];
  const on = (day: string) => borrow(box(day), 'https://site.example/', HERE, before, after)!.match(/<time>(.*?)<\/time>/u)![1];
  expect(on('January 3, 2026')).toBe('May 7, 2026');
  expect(on('2026-01-03')).toBe('2026-05-07');
  expect(on('2026-01-02')).toBe('2026-05-06');
});

test('a page without the post in it is not lent', () => {
  expect(lend(page('<div><p>Something else.</p></div>'))).toBeNull();
  // A list says how it begins, and is not its page.
  expect(borrow(page('<li><p>Short.</p></li>'), 'https://site.example/', HERE, { ...was, html: `<p>Short.</p><p>${'And then much more. '.repeat(9)}</p>` }, now)).toBeNull();
});
