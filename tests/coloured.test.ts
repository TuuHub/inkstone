import { expect, test } from 'bun:test';

import { borrow, type Said } from '../src/server/borrow.ts';
import { coloured } from '../src/server/coloured.ts';

test('code has its colours, and the number of each line', () => {
  const html = '<p>const a</p><pre><code class="language-js">const a = "&lt;b&gt;";\nlet b;</code></pre>';
  expect(coloured(html)).toBe('<p>const a</p><pre><span class="lines" aria-hidden="true">1\n2</span><code class="language-js"><span class="ink-key">const</span> a = <span class="ink-text">&quot;&lt;b&gt;&quot;</span>;\n<span class="ink-key">let</span> b;</code></pre>');
  expect(coloured('<pre><code>one\n</code></pre>')).toBe('<pre><code>one\n</code></pre>');
  expect(coloured('<pre><code class="language-nobody">if &amp;amp;</code></pre>')).toBe('<pre><code class="language-nobody">if &amp;amp;</code></pre>');
  // Drawn by somebody else already.
  const drawn = '<pre><code class="language-js"><i>let</i></code></pre>';
  expect(coloured(drawn)).toBe(drawn);
});

test('code that may be wider than the page is reached by keyboard', () => {
  const long = `let a = ${'1 + '.repeat(20)}1;`;
  expect(coloured(`<pre><code>${long}</code></pre>`)).toBe(`<pre tabindex="0"><code>${long}</code></pre>`);
  // The numbers stay where they are, and only the code beside them moves.
  expect(coloured(`<pre><code>${long}\nb</code></pre>`)).toBe(`<pre><span class="lines" aria-hidden="true">1\n2</span><code tabindex="0">${long}\nb</code></pre>`);
});

test('a draft on a page of the site has its code as code is there', () => {
  const was: Said = { title: 'Before', html: '<p>The first line of it.</p><pre><code class="language-js">let a</code></pre><p>And the last.</p>', description: '', publishedAt: '2026-01-02T03:04:05Z', shareImage: '', lang: 'en' };
  const now = { ...was, title: 'After', html: '<pre><code class="language-js">let b\nlet c</code></pre><div class="kg-card"><pre><code class="language-js">let d</code></pre></div>' };
  const lend = (code: string) => borrow(`<body><div><p>The first line of it.</p>${code}<p>And the last.</p></div></body>`, 'https://site.example/', 'https://ink.example/', was, now)!;
  const lines = '<span class="ink-code"><span class="ink-key">let</span> b\n<span class="ink-key">let</span> c</span>';
  const card = '<div class="kg-card"><pre><code class="language-js">let d</code></pre></div>';
  expect(lend('<div class="highlight"><pre style="color:#fff"><code class="language-js"><span class="k">let</span> a</code></pre></div>')).toContain(`<div><div class="highlight"><pre style="color:#fff"><code class="language-js">${lines}</code></pre></div>${card}</div>`);
  expect(lend('<figure class="highlight js"><table><tbody><tr><td><pre><span>1</span></pre></td><td><pre><span>let a</span></pre></td></tr></tbody></table></figure>')).toContain(`<td><pre>1\n2</pre></td><td><pre>${lines}</pre></td>`);
  // No code there to go by.
  expect(lend('')).toContain(`<pre><code class="language-js">${lines}</code></pre>`);
  // And none in colour.
  expect(lend('<pre><code class="language-js">let a</code></pre>')).not.toContain('ink-key');
});
