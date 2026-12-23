import { expect, test } from 'bun:test';

import { codeHtml, partsOf } from '#core/shared/text/code.ts';
import { languageOf, LANGUAGES, languageTitle } from '#core/shared/text/languages.ts';

const SAMPLE = 'const wet = "a < b && c";\n// \'drip\' & drop\nfunction pour(x) { return `${x} mm`; }\n';
const plain = (html: string) => html.replace(/<[^>]*>/gu, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&');

test('the parts stand side by side and say what they are', () => {
  const parts = partsOf(SAMPLE, 'js');
  const words = parts.map(({ from, to, kind }) => [kind, SAMPLE.slice(from, to)]);
  expect(words).toContainEqual(['key', 'const']);
  expect(words).toContainEqual(['text', '"a < b && c"']);
  expect(words).toContainEqual(['quiet', "// 'drip' & drop"]);
  expect(words).toContainEqual(['name', 'pour']);
  let at = 0;
  for (const { from, to } of parts) {
    expect(from).toBeGreaterThanOrEqual(at);
    expect(to).toBeGreaterThan(from);
    at = to;
  }
});

test('every language to choose has a grammar, and no word is lost or let through as markup', () => {
  for (const { id } of LANGUAGES) {
    expect(languageOf(id)).not.toBeNull();
    const html = codeHtml(`${SAMPLE}<script>alert(1)</script> 雨 &amp; 🌧\n`, id);
    expect(plain(html)).toBe(`${SAMPLE}<script>alert(1)</script> 雨 &amp; 🌧\n`);
    expect(html.replace(/<\/?span(?: class="ink-[a-z]+")?>/gu, '')).not.toContain('<');
  }
});

test('names people use, and words after the name', () => {
  expect(languageOf('TSX')).toBe('typescript');
  expect(languageOf('js {1,3}')).toBe('javascript');
  expect(languageOf('ts title="rain.ts"')).toBe('typescript');
  expect(languageOf('c++')).toBe('cpp');
  expect(languageOf('conversation')).toBeNull();
  expect(languageOf(null)).toBeNull();
  expect(languageTitle('py')).toBe('Python');
  expect(languageTitle('toml')).toBe('TOML');
  expect(languageTitle('rainlang')).toBe('rainlang');
});

test('an unknown language, nothing, and far too much stay plain', () => {
  expect(partsOf('const a = 1', 'rainlang')).toEqual([]);
  expect(partsOf('', 'js')).toEqual([]);
  expect(partsOf('let a = 1;\n'.repeat(9000), 'js')).toEqual([]);
  expect(codeHtml('<b>', null)).toBe('&lt;b&gt;');
});
