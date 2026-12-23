import { describe, expect, test } from 'bun:test';
import * as Y from 'yjs';

import { Shelf } from '#core/server/blocks.ts';
import { bodyOf } from '#core/server/body.ts';
import { configFrom } from '#core/server/config.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Sites } from '#core/server/sites.ts';
import { Films } from '#core/server/films.ts';
import { Songs } from '#core/server/songs.ts';
import { Store } from '#core/server/store.ts';
import { Texts } from '#core/server/text.ts';
import { grammarFor } from '#core/shared/text/grammar.ts';
import { isTex } from '#core/shared/text/maths.ts';
import { findProblems } from '#core/shared/text/problems.ts';
import { lineOf, readBibtex } from '#core/shared/text/works.ts';

const texts = new Texts([]);
const read = (markdown: string) => {
  const doc = new Y.Doc();
  texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)));
  return texts.read(doc);
};
const kinds = (markdown: string) => { const all: string[] = []; read(markdown).descendants((node) => { if (node.isAtom && !node.isText) all.push(`${node.type.name} ${String(node.attrs.tex ?? node.attrs.to)}`); }); return all; };
const html = (markdown: string) => texts.html(read(markdown));

const LIST = `\`\`\`bibtex references
@article{ada, title = {On {R}ain}, author = {Lovelace, Ada and Byron, Anne}, journal = {Weather}, volume = 3, year = 1843}
@misc{bea, title = "Umbrellas", author = "Bea Field", year = "1900", url = {https://example.com/u}}
@book{unread, title = {Nobody Asked}, author = {X, Y}, year = 2000}
\`\`\``;

describe('a paper in Markdown and back', () => {
  test.each([
    '重量是 $m = \\rho V$，见 [@eq:a] 和 [@ada; @bea]。\n\n$$\nE = mc^2\n$$ {#eq:a}',
    '| 甲   |\n| --- |\n| $x$ |\n\n: 每层的代价 {#tbl:cost}',
    '![海](https://example.com/a.jpg "傍晚 {#fig:sea wide}")',
    ':::video {src="https://example.com/a.mp4" label="fig:tide"}\n海边\n:::',
    LIST,
    LIST.replace('references', 'references authors'),
  ])('keeps %p', (markdown) => { expect(texts.toMarkdown(read(markdown))).toBe(markdown); });

  test.each(['[ a = b^2 ]', '[ \\alpha ]', '$$', '$$ a $$', '价格 $5 到 $8', 'a $b$ c', '\\(x\\) \\[x\\]', '\\begin{align} x \\end{align}', '\\cite{x}', '[@x] [@fig:one]', 'US$20 and A$ too'])('leaves the words %p as they are', (words) => {
    const { schema } = texts;
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text(words)])]);
    expect(texts.piece(texts.toMarkdown(doc)).toJSON()).toEqual(doc.toJSON());
  });

  test('bars in a table stay the bars they were', () => {
    const node = texts.piece('| a |\n| --- |\n| $q$ |');
    const with_ = texts.schema.nodeFromJSON(JSON.parse(JSON.stringify(node.toJSON()).replace('"q"', JSON.stringify('\\|x\\| |y|'))));
    let tex = '';
    texts.piece(texts.toMarkdown(with_)).descendants((child) => { tex ||= String(child.attrs.tex ?? ''); });
    expect(tex).toBe('\\Vert x\\Vert |y|');
  });
});

describe('what LaTeX and others write', () => {
  test.each([
    ['\\[ E = mc^2 \\]', ['equation E = mc^2']],
    ['\\[\nx\n\\]', ['equation x']],
    ['所以 \\(x\\) 和 \\(a = b\\)，\\(不是这个\\)', ['math x', 'math a = b']],
    ['\\begin{equation}\\label{eq:one} a \\end{equation}', ['equation a']],
    ['\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}', ['equation \\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}']],
    ['如 \\cite{ada, bea} 与 \\ref{tab:cost}', ['cite ada,bea', 'cite tbl:cost']],
    ['\\[!note\\]', []],
    ['`$x$` 和 $5 到 $8，$20 or more $', []],
  ])('%p', (markdown, found) => { expect(kinds(markdown)).toEqual(found); });

  test('sums of money are not formulas while they are typed', () => {
    expect(['5', '5 or ', '20 and more'].map((text) => isTex(text, true))).toEqual([false, false, false]);
    expect(['x', '2^n', 'd_k = 64'].map((text) => isTex(text, true))).toEqual([true, true, true]);
    // A formula may begin with a figure.
    expect(['2x \\sin x', '3 \\times 4', '2x + 1', '5 to go and 8', '20 apples'].map((text) => isTex(text))).toEqual([true, true, true, false, false]);
  });
});

describe('numbers', () => {
  test('come from the order things stand in', () => {
    const out = html(`见 [@tbl:b]、[@eq:two]、[@fig:sea]，[@bea] 先于 [@ada; @bea]。

$$
a
$$

$$
b
$$ {#eq:two}

| x |
| --- |
| 1 |

: 第二 {#tbl:b}

![](https://example.com/a.jpg "海 {#fig:sea}")

${LIST}`);
    expect(out).toContain('id="eq:two"');
    // Beside what may be too wide for a screen, and not in it.
    expect(out).toContain('</math></span><span class="math-number">(1)</span>');
    expect(out).toMatch(/<caption><strong data-number>[^<]+1<\/strong> 第二<\/caption>/u);
    expect(out).toMatch(/<figcaption><strong data-number>[^<]+1<\/strong> 海/u);
    // As they are first referred to, and only those that are.
    expect(out.indexOf('Umbrellas')).toBeLessThan(out.indexOf('On Rain'));
    expect(out).not.toContain('Nobody Asked');
    expect(out).toContain('<math');
    expect(out).not.toContain('<script');
  });

  test('of what is not there are a question', () => { expect(html('见 [@nobody]。')).toContain('?'); });

  test('nothing in a formula or a work gets into the page as markup', () => {
    const out = html(`$\\text{<img src=x onerror=alert(1)>}$ $\\href{javascript:alert(1)}{x}$ [@evil]

\`\`\`bibtex references
@misc{evil, title = {<b>x</b>}, author = {A}, url = {javascript:alert(1)}, year = 2000}
\`\`\``);
    expect(out).not.toMatch(/<img|<b>|href="javascript/u);
  });
});

test('BibTeX as people have it', () => {
  const [one, two] = readBibtex(`% a comment
@string{w = "Weather"}
@InProceedings{a:1, author = {M{\\"u}ller, J{\\'e}r{\\^o}me and {The Rain Team}}, title = "A {B}ig {\\'E}tude", booktitle = w # " 2", year = 2020,}
@article{b2, title={Unclosed`);
  expect(one).toMatchObject({ key: 'a:1', fields: { title: 'A Big Étude', booktitle: 'Weather 2', year: '2020' } });
  expect(lineOf(one!).before).toBe('J. Müller and The Rain Team. ');
  expect(two?.fields.title ?? '').not.toContain('{');
});

const shelfFor = (): Shelf => {
  const db = openDatabase(':memory:');
  const store = new Store(db);
  const config = configFrom({}, { ORIGIN: 'http://localhost:4680' });
  return new Shelf(store, texts, config, new Songs(db, config, new Sites(store, config)), new Films(db));
};

test('a film whose name is known goes out as a card, and to feeds as the player', async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  let answer = () => new Response('', { status: 404 });
  globalThis.fetch = Object.assign(async (address: string | URL | Request) => { asked.push(String(address)); return answer(); }, { preconnect: real.preconnect });
  try {
    const shelf = shelfFor();
    const out = async (markdown: string) => { const doc = read(markdown); await shelf.ready([doc]); return shelf.finish(doc); };
    const film = ':::embed {src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?start=9"}\nBelow it\n:::';
    expect((await out(film)).html).not.toContain('srcdoc');
    answer = () => Response.json({ title: 'Rain <1> "$&"', author_name: 'Ada', author_url: 'https://www.youtube.com/@ada' });
    const { html, blocks } = await out(film);
    expect(html).toContain('<iframe src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?start=9" srcdoc="');
    expect(html).toContain('title="Rain &lt;1&gt; &quot;$&amp;&quot;"');
    expect(html).toMatch(/<\/iframe><figcaption>Below it<\/figcaption>/u);
    expect(html.match(/<iframe/gu)).toHaveLength(1);
    expect(blocks.find(({ name }) => name === 'film')!.plain).not.toContain('srcdoc');
    // Asked once, and never about anybody else's page.
    await out(film);
    expect((await out(':::embed {src="https://player.vimeo.com/video/1" title="A"}\n:::')).html).not.toContain('srcdoc');
    expect(asked).toHaveLength(2);
    expect((await out(film.replace('"}', '" title="Mine"}'))).html).toContain('title="Mine"');
  } finally { globalThis.fetch = real; }
});

test('a heading that is referred to has a name, and is shown with its number', () => {
  const markdown = '## Limits {#sec:limits}\n\nWords.\n\n## Sums\n\nAs in [@sec:limits].';
  const doc = read(markdown);
  expect(texts.toMarkdown(doc)).toBe(markdown);
  const shelf = shelfFor();
  const page = (lang: string, numbering?: string) => shelf.finish(doc, lang, numbering).html;
  expect(page('en', 'questions')).toContain('<span data-number>Question 1. </span>Limits</h2>');
  expect(page('en', 'questions')).toContain('>Question 1</a>');
  expect(page('zh', 'questions')).toContain('>第一题</a>');
  expect(page('en')).toContain('>Limits</a>');
  // One that comes back from a page has none in it.
  expect(page('en')).not.toContain('data-number');
});

test('a site that reads Markdown gets finished HTML for what its own would not know', () => {
  const shelf = shelfFor();
  const { styles, parts } = shelf.whole({ title: '', excerpt: '', seo: {}, markdown: '', ...shelf.finish(read('普通的一段。\n\n重 $m$，见 [@tbl:a]。\n\n## 复杂度 $O(n)$\n\n$$\nx\n$$\n\n| a |\n| --- |\n| 1 |\n\n: 说明 {#tbl:a}'), 'zh') } as never);
  expect(parts.map(({ markdown }) => markdown === null)).toEqual([false, true, true, true, true]);
  for (const html of ['bare', 'shortcode'] as const) {
    const body = bodyOf({ styles, parts, release: 'r1' }, { html, footnotes: 'own' });
    expect(body).toContain('普通的一段。');
    expect(body).toContain('<math');
    expect(body).toContain('表 1');
    expect(body).not.toContain('$');
  }
});

test('a heading that is referred to counts as there, and one that is not does not', () => {
  const lost = (markdown: string) => findProblems(read(markdown), grammarFor()).map(({ message }) => message).filter((message) => message.includes('sec:'));
  expect(lost('## Limits {#sec:limits}\n\nAs in [@sec:limits].')).toEqual([]);
  expect(lost('## Limits {#sec:limits}\n\nAs in [@sec:sums].')).toHaveLength(1);
});
