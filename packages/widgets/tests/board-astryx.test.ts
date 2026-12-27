import { expect, test } from 'bun:test';

import { ASTRYX, ASTRYX_CSS, astryxCss, partHtml } from './drawn.ts';

const sheet = await Bun.file(Bun.resolveSync('@astryxdesign/core/astryx.css', import.meta.dir)).text();

test('its styles are of a board alone, and give way to what is said of one thing', () => {
  const css = astryxCss(sheet, '.inkboard,.hand');
  // Nothing is set for the page around, no layer puts it under all else, and no rule is made stronger than the next.
  expect(css).not.toMatch(/:root|@layer|:not\(#\\#\)/u);
  expect(css).toContain(':is(.inkboard,.hand),');
  // A finger on the glass makes no thing larger than it was drawn.
  expect(css).not.toContain('pointer: coarse');
});

test('every name it is given for a colour or a letter is one that it asks for', () => {
  const tokens = [...ASTRYX_CSS[0]!.matchAll(/--([\w-]+):/gu)].map(([, name]) => name!);
  expect(tokens.length).toBeGreaterThan(50);
  expect(tokens.filter((name) => !sheet.includes(`--${name}:`))).toEqual([]);
});

test('nothing on a board takes the keys, and what is said stays words', () => {
  const bad = '<img src=x onerror="a()">" tabindex="0"';
  for (const kind of Object.keys(ASTRYX)) {
    for (const text of ['', bad, `${bad}\n${bad}`, 'One\nTwo\nThree']) {
      const html = partHtml({ kind, text });
      expect([kind, html.match(/<img|tabindex="0"|<button|<input/u)]).toEqual([kind, null]);
    }
    for (const said of ['One', 'Two']) expect(partHtml({ kind, text: 'One\nTwo' }), kind).toMatch(new RegExp(kind === 'button' || kind === 'tag' || kind === 'switch' ? 'One' : said, 'u'));
  }
});

test('the words of a field can be read and found', () => {
  expect(partHtml({ kind: 'field', text: 'Mail\n"a" & <b>' })).toMatch(/<span class="[^"]*">&quot;a&quot; &amp; &lt;b&gt;<\/span>/u);
});
