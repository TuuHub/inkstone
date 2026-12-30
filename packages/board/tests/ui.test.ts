import { expect, test } from 'bun:test';

import { UI, partHtml } from './drawn.ts';

test('nothing on a board takes the keys, and what is said stays words', () => {
  const bad = '<img src=x onerror="a()">" tabindex="0"';
  for (const kind of Object.keys(UI)) {
    for (const text of ['', bad, `${bad}\n${bad}`, 'One\nTwo\nThree']) {
      const html = partHtml({ kind, text });
      expect([kind, html.match(/<img|tabindex="0"|<button|<input/u)]).toEqual([kind, null]);
    }
    for (const said of ['One', 'Two']) expect(partHtml({ kind, text: 'One\nTwo' }), kind).toMatch(new RegExp(kind === 'button' || kind === 'tag' || kind === 'switch' ? 'One' : said, 'u'));
  }
});

test('the words of a field can be read and found', () => {
  expect(partHtml({ kind: 'field', text: 'Mail\n"a" & <b>' })).toMatch(/<span class="field">&quot;a&quot; &amp; &lt;b&gt;<\/span>/u);
});
