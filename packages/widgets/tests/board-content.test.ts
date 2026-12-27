import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { licencesOfParts } from '../parts/build.ts';
import { columns, CONTENT, CONTENT_CSS } from '../src/board-kinds/content.ts';
import { ASTRYX, partHtml } from './drawn.ts';

const KINDS = [...Object.keys(CONTENT), ...Object.keys(ASTRYX)];
const html = (kind: string, text: string) => partHtml({ kind, text });
/** What stands in each of these tags, and the words alone of any of it. */
const rows = (made: string, tag: string) => [...made.matchAll(new RegExp(`<${tag}(?=[\\s>])[\\s\\S]*?</${tag}>`, 'gu'))].map(([row]) => row);
const words = (made: string) => [...`>${made}<`.matchAll(/>([^<>]*)(?=<)/gu)].map(([, said]) => said).join('');
const titles = (made: string) => rows(made, 'h3').map(words);

test('a checklist has a title where its first line is not marked, and ticks what is done', () => {
  const made = html('checklist', 'Launch\n[x] Write\n- [ ] Review\nPublish\n\n[X] Tell');
  expect(titles(made)).toEqual(['Launch']);
  expect(rows(made, 'li').map((row) => [words(row), row.includes('data-checked="checked"')]))
    .toEqual([['Write', true], ['Review', false], ['Publish', false], ['Tell', true]]);
  expect(titles(html('checklist', '[x] a'))).toEqual([]);
});

test('a table takes markdown, and every row has as many cells as the longest', () => {
  const made = html('table', '| Name | Price |\n|:---|---:|\n| a \\| b |\n\nc | 2 | more\n- | -');
  expect([...rows(made, 'th'), ...rows(made, 'td')].map(words)).toEqual(['Name', 'Price', '', 'a | b', '', '', 'c', '2', 'more', '-', '-', '']);
  expect(words(rows(made, 'thead')[0]!)).toBe('NamePrice');
  // A short column beside a long one keeps room for its words.
  const [first] = [...html('table', `id|${'long '.repeat(200)}\n1|x`).matchAll(/width:([\d.]+)%/gu)].map((one) => Number(one[1]));
  expect(first).toBeGreaterThan(14);
});

test('what lies over a board has no name that code is coloured by: it would lie over the words beside it', () => {
  const page = readFileSync(join(import.meta.dir, '../parts/board.ts'), 'utf8');
  const colours = [...CONTENT_CSS.join('\n').matchAll(/span\.ink-([a-z]+)/gu)].map(([, name]) => name);
  expect(colours).toContain('mark');
  expect(colours.filter((name) => new RegExp(`\\.ink-${name}(?![\\w-])`, 'u').test(page))).toEqual([]);
});

test('code is coloured as in an article, and its first line names the language', () => {
  const made = html('code', 'js\nconst a = "<b>";');
  expect(made).toContain('<span class="ink-key">const</span>');
  expect(made).toContain('&lt;b&gt;');
  expect(made).not.toContain('>js');
  // A first line of several words is no name: nothing of the code is lost.
  expect(html('code', 'let x = 1\nlet y = 2')).toContain('let x = 1\nlet y = 2');
  const article = readFileSync(join(import.meta.dir, '../../core/src/server/reader.ts'), 'utf8');
  const styles = CONTENT_CSS.join('\n');
  for (const name of ['key', 'text', 'value', 'name', 'type', 'mark']) {
    const colour = new RegExp(`\\.ink-${name}\\{color:(light-dark\\([^)]*\\))`, 'u').exec(article)![1]!;
    expect(styles).toContain(`span.ink-${name}{display:inline;color:${colour}}`);
  }
});

test('a formula is drawn, and one that cannot be is shown as written', () => {
  expect(html('formula', '\\frac{a}{b}')).toContain('<mfrac>');
  expect(html('formula', '\\frac{1}{ <b>x')).toContain('<code>\\frac{1}{ &lt;b&gt;x</code>');
  // Not trusted: nothing in it leads anywhere or fetches anything.
  for (const tex of ['\\href{javascript:alert(1)}{x}', '\\includegraphics{https://e.test/a.png}', '\\text{<img src=x onerror=alert(1)>}', '\\url{https://e.test}']) {
    expect(html('formula', tex)).not.toMatch(/<a[\s>]|<img|<[^<>]*\s(?:href|src)=/u);
  }
});

test('the last line of a quote says who said it, where it begins with a dash', () => {
  const said = (text: string) => { const made = html('quote', text); return [words(made.replace(/<cite[\s\S]*/u, '').replaceAll('<br/>', '/')), ...rows(made, 'cite').map(words)]; };
  expect(said('One\nTwo\n— Ada')).toEqual(['One/Two', 'Ada']);
  expect(said('One\n-- Ada')).toEqual(['One', 'Ada']);
  expect(said('-- only this')).toEqual(['-- only this']);
});

test('a QR code is dark on white, and words too long for one leave the tile empty', () => {
  for (const text of ['https://example.com/a', '中文']) expect(html('qr', text)).toMatch(/fill="#fff"\/><path d="M[^"]+" fill="#000"/u);
  for (const text of ['', 'x'.repeat(5000), '\ud800']) expect(html('qr', text)).toContain('ink-empty');
});

test('a picture comes over https or from this site, and from nowhere else', () => {
  for (const address of ['https://e.test/a.png', '/files/a.png']) expect(html('image', `${address}\nA "cat"`)).toContain(`<img src="${address}" alt="A &quot;cat&quot;"`);
  expect(html('image', '/files/a.png?w=2')).toContain('alt="a.png"');
  for (const address of ['', 'http://e.test/a.png', '//e.test/a.png', '/\\e.test/a.png', '/\t/e.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'a.png']) {
    expect(html('image', address)).not.toContain('<img');
  }
});

test('no words make one of them throw, or become a tag', () => {
  const bad = '<img src=x onerror=alert(1)><script>';
  for (const kind of KINDS) {
    for (const text of ['', '\n\n', '|', '---|---', '[x]', '—', '\\', bad, `${bad}\n${bad}\n— ${bad}`, `[x] ${bad}|${bad}`, `js\n${bad}`, `/a"onerror="x\n"${bad}`]) {
      const made = html(kind, text);
      expect(made.startsWith('<div class="ink-part')).toBe(true);
      expect(made).not.toMatch(/<script|<img src=x|"onerror=/u);
    }
  }
});

test('what draws code, formulas and QR codes is named with its licence', () => {
  const said = licencesOfParts();
  // With what it took from others, which lies in a folder.
  expect(said).toContain('Michael Bostock');
  for (const name of ['highlight.js ', 'temml ', 'uqr ', 'echarts ', 'zrender ', '@astryxdesign/core ', 'styleq ']) expect(said).toContain(name);
});

test('a long cell leaves the columns beside it room for their words', () => {
  const widths = [...html('table', '功能 | 状态 | 负责人\n手机适配：触摸拖动、双指缩放、长按菜单 | 进行中 | 一个名字特别长的负责人甲').matchAll(/width:([\d.]+)%/gu)].map((one) => Number(one[1]));
  // Of 360 pixels, three Han letters and the room around them.
  expect(widths[1]! * 3.6).toBeGreaterThanOrEqual(3 * 14 + 24);
});

test('a class has its name, and each part that a line of dashes sets apart', () => {
  expect(html('class', '«interface»\nStore\n---\nid: int\n---\nsave()')).toContain('<div data-name>«interface»<br>Store</div><div>id: int</div><div>save()</div>');
  expect(html('class', 'User\nid\nname')).toContain('<div data-name>User</div><div>id<br>name</div>');
});

test('a time stands in one line in a table, however much its neighbours say', () => {
  const [first] = columns([['When', 'What'], ['18:00', 'long '.repeat(30)]], 480);
  expect(first! * 4.8 - 24).toBeGreaterThan(40);
});
