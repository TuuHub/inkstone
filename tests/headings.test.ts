import { expect, test } from 'bun:test';

import { Headings } from '#core/server/headings.ts';

const named = (html: string) => { const headings = new Headings(html); return { html: headings.name(html), found: headings.found }; };

test('a heading has an id made of its words, in every script', () => {
  const { html, found } = named('<h2>In the <strong>cloud</strong> &amp; under it[^1]</h2><p>x</p><h3 style="text-align: center">在云里</h3><h4>В облаке</h4><h2>☔</h2>');
  expect(found).toEqual([{ id: 'in-the-cloud-under-it', level: 2, text: 'In the cloud & under it' }, { id: '在云里', level: 3, text: '在云里' }, { id: 'в-облаке', level: 4, text: 'В облаке' }, { id: 'section', level: 2, text: '☔' }]);
  expect(html).toContain('<h2 id="in-the-cloud-under-it">In the <strong>cloud</strong> &amp; under it[^1]</h2>');
  expect(html).toContain('<h3 id="在云里" style="text-align: center">');
});

test('no two are the same, and what has an id keeps it', () => {
  const { html, found } = named('<h2>Rain</h2><h2>Rain</h2><h2 id="mine">Rain</h2><p id="rain-1">x</p><h3>fn1</h3><h2></h2>');
  expect(found.map(({ id }) => id)).toEqual(['rain', 'rain-2', 'mine', 'fn1-1']);
  expect(html).toContain('<h2 id="mine">Rain</h2>');
  expect(html).toEndWith('<h2></h2>');
});

test('code and comments only speak of headings', () => {
  const said = '<pre><code>&lt;h2&gt; <h2>No</h2></code></pre><!-- <h2>No</h2> --><p>a</p>';
  expect(named(said)).toEqual({ html: said, found: [] });
});
