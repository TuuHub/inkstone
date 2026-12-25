import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { placeOf, readDoc } from '../src/client/docs.ts';
import { codeHtml } from '#core/shared/text/code.ts';
import { zh } from '#core/shared/words/zh.ts';

const FOLDER = join(import.meta.dir, '../src/manual');
const pages = (tongue: string) => readdirSync(join(FOLDER, tongue)).sort();
const source = (tongue: string, page: string) => readFileSync(join(FOLDER, tongue, page), 'utf8');

describe('the manual', () => {
  test('every page is there in both languages, with the same parts', () => {
    expect(pages('zh')).toEqual(pages('en'));
    const shape = (tongue: string, page: string) => source(tongue, page).split('\n').filter((line) => /^(?:#+ |```|\| ---)/u.test(line)).map((line) => line.split(' ')[0]);
    for (const page of pages('en')) expect([page, shape('zh', page)]).toEqual([page, shape('en', page)]);
  });

  test('links between pages lead somewhere', () => {
    for (const tongue of ['en', 'zh']) {
      for (const page of pages(tongue)) {
        for (const [, to, place] of source(tongue, page).matchAll(/\]\(([\w-]+\.md)(?:#([^)]+))?\)/gu)) {
          expect(pages(tongue)).toContain(to!);
          if (place) expect(readDoc(source(tongue, to!)).parts.map(({ at }) => at)).toContain(place);
        }
        const { html, parts } = readDoc(source(tongue, page));
        for (const [, place] of html.matchAll(/<a href="#([^"]+)">/gu)) expect(parts.map(({ at }) => at)).toContain(place!);
      }
    }
  });

  test('a question mark finds its heading in both languages', () => {
    for (const [page, heading] of [['notes.md', 'Share by link'], ['write.md', 'The way you like it'], ['sites.md', 'When the preview is not like your site']] as const) {
      const at = (tongue: string) => readDoc(source(tongue, page)).parts.map((part) => part.at);
      expect(at('en')).toContain(placeOf(heading));
      expect(at('zh')).toContain(placeOf(zh[heading]));
    }
  });

  test('a page as it is shown', () => {
    const { title, html, parts } = readDoc('# One\n\nPress `⌘K` or run `x <y>`.\n\n## Two, *then*\n\nSee [there](other.md#a-b) and https://write.example.com/link\n', { origin: 'https://ink.test', keys: (text) => text.replace('⌘', 'Ctrl ') });
    expect(title).toBe('One');
    expect(html).toContain('<kbd>Ctrl K</kbd>');
    expect(html).toContain('<code>x &lt;y&gt;</code>');
    expect(html).toContain('<h2 id="two-then">');
    expect(html).toContain('href="/docs/other#a-b"');
    expect(html).toContain('https://ink.test/link');
    expect(parts.map(({ at }) => at)).toEqual(['', 'two-then']);
  });

  test('code has its colours, its language and its numbers, and nothing else keeps the ends of its lines', () => {
    const { html } = readDoc('# One\n\nTwo\nlines.\n\n- a\n- b\n\n```ts\nconst a = 1;\nconst b = "<";\n```\n\n```text\nx\n```\n', { colour: codeHtml, words: { plain: '纯文本', copy: '复制' } });
    expect(html).toContain('<p>Two lines.</p><ul><li><p>a</p></li><li><p>b</p></li></ul>');
    expect(html).toContain('<span class="ed-code-kind">TypeScript</span>');
    expect(html).toContain('<span class="ink-key">const</span>');
    expect(html).toContain('aria-hidden="true">1\n2</div><pre>');
    expect(html).toContain('&lt;');
    expect(html).toContain('<span class="ed-code-kind">纯文本</span>');
    expect(html).toContain('<pre><code>x</code></pre>');
  });
});
