// Whole exports, made by Ghost 6.85 and WordPress 7.2 themselves out of posts
// with everything their editors have. Settings, mail addresses and the texts of
// sample pages were taken out. In a parser that knows all of HTML and XML,
// which the lighter one of the other tests does not.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { JSDOM } from 'jsdom';
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

import type { World } from '../src/client/library.tsx';
import type { Shelf } from '../src/client/outside/shelf.ts';
import { NEW_POST, type Post, type Space } from '#core/shared/model.ts';
import { grammarFor } from '#core/shared/text/grammar.ts';
import { asTypst } from '#core/server/sheets/typst.ts';
import { bareNodes } from '#core/shared/text/nodes.ts';

const { window } = new JSDOM('', { url: 'https://ink.example' });
const globals = ['DOMParser', 'Node', 'NodeFilter', 'Element', 'document', 'window', 'localStorage', 'navigator'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
const enter = () => { for (const name of globals) (globalThis as Record<string, unknown>)[name] = window[name]; };
const leave = () => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; };
beforeAll(enter);
afterAll(leave);

enter();
const { readMarkdown } = await import('#import/pages.ts');
const { withOwn } = await import('../src/client/outside/shelf.ts');
const { readHtml } = await import('../src/client/outside/text.ts');
const { answers, bringIn, readShelf } = await import('../src/client/outside/import.ts');
const { readTypst } = await import('../src/client/outside/typst.ts');
const { texOf } = await import('../src/client/outside/typst-maths.ts');
const { api } = await import('../src/client/api.ts');
leave();

const schema = getSchema(bareNodes([]));
const grammar = grammarFor({});
const file = async (name: string) => new File([await Bun.file(new URL(`${name.startsWith('typst/') ? '' : '../packages/import/tests/'}exports/${name}`, import.meta.url)).arrayBuffer()], name);
const shelfOf = async (name: string) => readShelf([await file(name)]);

/** A line for each block, those inside others set in. */
const outline = (node: ProseMirrorNode, depth = 0): string[] => {
  const lines: string[] = [];
  node.forEach((block) => {
    const attrs = Object.entries(block.attrs).filter(([, value]) => value !== null && value !== '' && value !== false && value !== 'regular')
      .map(([key, value]) => `${key}=${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
    let text = '';
    if (block.inlineContent) block.forEach((part) => { text += part.isText ? part.marks.reduce((inner, mark) => `<${mark.type.name}${mark.attrs.href ? ` ${String(mark.attrs.href)}` : ''}>${inner}</>`, part.text!) : `{${part.type.name}}`; });
    lines.push(`${'  '.repeat(depth)}${[block.type.name, ...attrs].join(' ')}${text ? `: ${text}` : ''}`);
    if (!block.inlineContent) lines.push(...outline(block, depth + 1));
  });
  return lines;
};
const about = ({ posts }: Shelf) => posts.map(({ title, slug, authors, tags, live, unlisted, page, closed, featured, publishedAt, cover, seoTitle, excerpt }) => Object.fromEntries(Object.entries({
  title, slug, by: authors?.join(), tags: tags.map(({ name }) => name).join(), on: publishedAt?.slice(0, 10), live, unlisted, page, closed, featured, cover: cover.src, alt: cover.alt, seoTitle, excerpt,
}).filter(([, value]) => value)));

test.each(['ghost.json', 'wordpress.xml'])('%s: every post, by whom, when, and who may read it', async (name) => {
  const shelf = await shelfOf(name);
  expect({ posts: about(shelf), people: shelf.people, keeps: shelf.keeps, left: shelf.left }).toMatchSnapshot();
});

test.each(['ghost.json', 'wordpress.xml'])('%s: every text, block by block', async (name) => {
  for (const { slug, html } of (await shelfOf(name)).posts) expect(`\n${outline(readHtml(html!, schema, grammar).node).join('\n')}\n`).toMatchSnapshot(slug || 'untitled');
});

// --- Bringing it in ----------------------------------------------------------------------------------

/** As much of an open library as an import needs. */
function library(space: Partial<Space>) {
  const docs = new Map<string, Y.Doc>();
  const posts: Post[] = [];
  const tags: { id: string; name: string; slug: string }[] = [];
  const sync = {
    posts, tags, blocks: [], settings: { languages: ['en'], authors: [] as { name: string; url: string; avatar: string }[], translate: false },
    createPost: (fields: Partial<Post>, id: string = crypto.randomUUID()) => { posts.push({ ...NEW_POST, ...fields, id } as Post); return id; },
    createTag: (fields: { name: string; slug: string }) => { const id = crypto.randomUUID(); tags.push({ id, ...fields }); return id; },
    update: (_model: string, id: string, fields: Partial<Post>) => { Object.assign(posts.find((post) => post.id === id)!, fields); },
    set: (fields: object) => { Object.assign(sync.settings, fields); },
    open: (body: string) => { if (!docs.has(body)) docs.set(body, new Y.Doc()); return { doc: docs.get(body)!, ready: Promise.resolve(), release: () => undefined }; },
  };
  const world = { sync, schema, hostOf: () => ({ grammar, songSources: [] }), library: { origin: 'https://ink.example', site: { post: 'https://ink.example/read/{slug}', translation: '' } } } as unknown as World;
  return { world, sync, space: { id: 'somewhere', kind: 'site', address: '', translation: '', ...space } as Space, text: (slug: string) => docs.get(posts.find((post) => post.slug === slug)!.id)!.getXmlFragment('default').toString() };
}

/** Answers for the server: it takes everything but what is gone. */
async function withServer<T>(run: (asked: string[]) => Promise<T>, gone = false): Promise<T> {
  const asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (address: string, init: RequestInit) => {
    expect(address).toEndWith('/api/media/from');
    const { url } = JSON.parse(String(init.body)) as { url: string };
    asked.push(url);
    return gone ? Response.json({ error: 'type' }, { status: 415 }) : Response.json({ url: `https://ink.example/media/${url.split('/').at(-1)}` }, { status: 201 });
  }) as typeof fetch;
  const { keepMedia } = api;
  api.keepMedia = (one) => Promise.resolve(`https://ink.example/media/along.${one.type.split('/')[1]}`);
  try { return await run(asked); } finally { globalThis.fetch = real; api.keepMedia = keepMedia; }
}

test('files of the old site come along, each once, and links lead to the posts that are here now', async () => {
  for (const [name, old] of [['ghost.json', 'https://old.example'], ['wordpress.xml', 'http://old-press.example']] as const) {
    await withServer(async (asked) => {
      const { world, sync, space, text } = library({ address: 'https://new.example/{slug}' });
      const done = await bringIn(world, await shelfOf(name), old, space, { fetchFiles: true, onStep: () => undefined });
      expect(new Set(asked).size).toBe(asked.length);
      expect(asked.every((address) => address.startsWith(old))).toBe(true);
      expect(done.away).toBe(0);
      expect(asked.some((address) => address.endsWith('/notes.txt'))).toBe(true);
      expect(done.closed).toBe(2);
      for (const post of sync.posts) {
        const own = text(post.slug);
        // The page every WordPress begins with leads to its settings.
        expect(own.replace(`${old}/wp-admin/`, '')).not.toContain(`${old}/`);
        expect(own).not.toContain('__GHOST_URL__');
        expect(post.shareImage).not.toContain(old);
      }
      expect(text(name === 'ghost.json' ? 'every-card' : 'every-block')).toContain(`"https://ink.example/p/${sync.posts.find(({ slug }) => slug === (name === 'ghost.json' ? 'words' : 'classic'))!.id}"`);
      // A page stays one, and is in no list.
      const pages = sync.posts.filter(({ visibility }) => visibility === 'page').map(({ slug }) => slug);
      expect(pages).toEqual(name === 'ghost.json' ? ['about', 'about-2'] : ['sample-page', 'about-us']);
      // Nothing that was for some goes out to everybody.
      expect(done.live.map((id) => sync.posts.find((post) => post.id === id)!.slug)).not.toContain('for-members');
    });
  }
});

test('what a post said of itself answers the fields the site has', async () => {
  const fields = [{ key: 'rating', label: '', type: 'number' as const, max: 5 }, { key: 'read-on', label: '', type: 'text' as const }, { key: 'mine', label: '', type: 'switch' as const }, { key: 'place', label: '', type: 'text' as const }];
  const { world, sync, space } = library({ fields });
  const shelf = await shelfOf('ghost.json');
  const [first] = shelf.posts;
  const files = await readShelf([new File(['---\ntitle: A book\nrating: 4\nread_on: the train\nmine: yes\nother: 1\n---\nWords'], 'book.md'), new File(['---\ntitle: About\nlayout: page\nrating: 9\n---\nWords'], 'about.md')]);
  shelf.posts = [...files.posts, { ...first!, id: 'post-meta', slug: 'meta', html: '<p>x</p>', more: { place: 'Oslo', mine: '0' } }];
  await bringIn(world, shelf, 'https://old.example', space, { fetchFiles: false, onStep: () => undefined });
  const own = (slug: string) => Object.fromEntries(Object.entries(sync.posts.find((post) => post.slug === slug)!).filter(([key]) => key.startsWith('own:')));
  expect(own('book')).toEqual({ 'own:rating': '4', 'own:read-on': 'the train', 'own:mine': 'on' });
  // Nine out of five is no answer.
  expect(own('about')).toEqual({});
  expect(sync.posts.find(({ slug }) => slug === 'about')!.visibility).toBe('page');
  expect(own('meta')).toEqual({ 'own:place': 'Oslo', 'own:mine': 'off' });
});

test('a file linked in a line comes along under its own name, and a page does not', async () => {
  await withServer(async (asked) => {
    const { world, space, text } = library({});
    const hash = 'a'.repeat(32);
    const real = globalThis.fetch;
    globalThis.fetch = (async (address: string, init: RequestInit) => { await real(address, init); return Response.json({ url: `https://ink.example/media/${hash}.pdf` }, { status: 201 }); }) as typeof fetch;
    const shelf = await shelfOf('ghost.json');
    const [first] = shelf.posts;
    shelf.posts = [{ ...first!, slug: 'papers', html: '<p>Read <a href="__GHOST_URL__/content/files/2026/12/rain%20report.pdf">the report</a>, <a href="__GHOST_URL__/content/files/page/">a page</a> and <a href="https://elsewhere.example/b.pdf">theirs</a></p>' }];
    await bringIn(world, shelf, 'https://old.example', space, { fetchFiles: true, onStep: () => undefined });
    globalThis.fetch = real;
    expect(asked.filter((address) => address.includes('/files/'))).toEqual(['https://old.example/content/files/2026/12/rain%20report.pdf']);
    expect(text('papers')).toContain(`https://ink.example/media/${hash}.pdf?name=rain%20report.pdf`);
    expect(text('papers')).toContain('https://old.example/content/files/page/');
    expect(text('papers')).toContain('https://elsewhere.example/b.pdf');
  });
});

test('notes that highlight with two signs are read that way, and code is not', async () => {
  const { world, space, text } = library({});
  const shelf = await shelfOf('ghost.json');
  shelf.posts = [{ ...shelf.posts[0]!, slug: 'marks', html: undefined, markdown: 'A ==bright **idea**== and `==none==`, a == b == c' }];
  await bringIn(world, shelf, 'https://old.example', space, { fetchFiles: false, onStep: () => undefined });
  expect(text('marks').match(/<highlight>/gu)).toHaveLength(2);
  expect(text('marks')).toContain('==none==');
  expect(text('marks')).toContain('a == b == c');
});

test('links in files that name other files lead to those posts', async () => {
  const { world, space, text, sync } = library({});
  const files = {
    'posts/sea.md': ['By the sea', 'See [[Rain]], [[posts/rain|the rain]], [[Rain#Second half]], [this](../notes/2024-01-02-harbour.md), [ref]({{< ref "rain.md" >}}), [[Nowhere|gone]] and [a file](other.md).\n\n```sh\nif [[ -f x ]]; then\n```\n\nAlso `[[Rain]]`.'],
    'posts/rain.md': ['Rain', 'Back to [the sea]({% post_url sea %}) and {% post_link harbour "the harbour" %}, or http://old.example:3000/p/post-one-1'],
    'notes/2024-01-02-harbour.md': ['Harbour', '[Sea](http://old.example:3000/p/post-one-1#end)'],
  };
  const posts = Object.entries(files).map(([path, [title, markdown]]) => readMarkdown(path, `---\ntitle: ${title}\n${title === 'By the sea' ? 'id: post-one-1\n' : ''}---\n${markdown}`));
  await bringIn(world, { from: ['files'], posts, home: null, files: new Map() }, '', space, { fetchFiles: false, onStep: () => undefined });
  const at = (slug: string) => `https://ink.example/p/${sync.posts.find((post) => post.slug === slug)!.id}`;
  const links = (slug: string) => [...text(slug).matchAll(/<link [^>]*?href="([^"]+)"[^>]*>([^<]*)</gu)].map(([, to, said]) => [said, to]);
  expect(links('sea')).toEqual([['Rain', at('rain')], ['the rain', at('rain')], ['Rain › Second half', `${at('rain')}#second-half`], ['this', at('harbour')], ['ref', at('rain')], ['a file', 'other.md']]);
  expect(text('sea')).toContain('gone and');
  expect(text('sea')).toContain('if [[ -f x ]]; then');
  expect(text('sea')).toContain('<code>[[Rain]]</code>');
  expect(at('sea')).toEndWith('/post-one-1');
  expect(links('rain').slice(0, 2)).toEqual([['the sea', at('sea')], ['the harbour', at('harbour')]]);
  expect(text('rain')).not.toContain('old.example');
  expect(links('harbour')).toEqual([['Sea', `${at('sea')}#end`]]);
  // Once more: what is skipped is still what the others lead to.
  posts.push(readMarkdown('posts/last.md', 'To [[Rain]].'));
  await bringIn(world, { from: ['files'], posts, home: null, files: new Map() }, '', space, { fetchFiles: false, onStep: () => undefined });
  expect(links('last')).toEqual([['Rain', at('rain')]]);
});

test('a paper written in Typst comes along, with its pages, notes and works', async () => {
  const picture = new File(['x'], 'cup.png');
  const files = await Promise.all(['paper.typ', 'more.typ', 'refs.bib'].map((name) => file(`typst/${name}`).then((one) => new File([one], name))));
  const shelf = await readShelf([...files, picture]);
  expect([shelf.from, shelf.posts.length]).toEqual([['Typst'], 1]);
  expect(shelf.posts[0]).toMatchObject({ title: 'On Rain', authors: ['Ada Lovelace', 'Bo'], lang: 'en', sheet: { paper: 'letter', columns: 2, size: 11, font: 'serif', indent: true, footer: '{page} / {pages}' }, numbering: 'sections' });
  await withServer(async () => {
    const { world, sync, space } = library({});
    await bringIn(world, shelf, '', space, { fetchFiles: true, onStep: () => undefined });
    const { doc } = (world.sync as unknown as { open: (id: string) => { doc: Y.Doc } }).open(sync.posts[0]!.id);
    expect(`\n${outline(yXmlFragmentToProseMirrorRootNode(doc.getXmlFragment('default'), schema)).join('\n')}\n`).toMatchSnapshot();
  });
});

test('what a text of this app is in Typst reads back as the same text', async () => {
  const html = '<h2>One</h2><p>A <strong>bold</strong> and <em>slanted</em> * _ # $ line, <a href="https://a.example/">a link</a>, <code>x | y</code>.</p><ul><li><p>a</p></li><li><p>b</p></li></ul><p style="text-align:center">In the middle</p><blockquote><p>Said</p></blockquote><pre><code class="language-js">let a = 1;</code></pre><table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>';
  const { main } = asTypst({ title: 'Back: "again" #1', about: 'Ada · 1843', date: '1843', authors: ['Ada'], description: 'Short.', lang: 'en', cover: null, html, setup: { size: 12, spacing: 1.5, columns: 2, contents: true }, numbering: 'sections' }, 'serif');
  const [back] = (await readShelf([new File([main], 'main.typ')])).posts;
  expect(back).toMatchObject({ title: 'Back: "again" #1', excerpt: 'Short.', authors: ['Ada'], sheet: { size: 12, spacing: 1.5, columns: 2, contents: true }, numbering: 'sections' });
  expect(back!.markdown).toBe('## One\n\nA **bold** and *slanted* \\* \\_ # \\$ line, [a link](<https://a.example/>), `x | y`.\n\n- a\n- b\n\n:::center\nIn the middle\n:::\n\n> Said\n\n```js\nlet a = 1;\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('questions read back as questions, without the numbers in the text', async () => {
  for (const [lang, numbering, first, look] of [['en', 'questions', 'Question 1', 'worksheet'], ['zh', 'questions', '第一题', 'book'], ['en', 'Part {n}', 'Part 1', 'academic'], ['zh', '第{一}章', '第一章', 'plain']] as const) {
    const html = `<h2 id="sec:limits"><span data-number>${first} </span>Limits</h2><p>A</p><h2><span data-number>2 </span>Sums</h2><p>As in <span class="cite"><a href="#sec:limits">${first}</a></span>.</p>`;
    const facts = [{ name: 'Course', value: 'Physics "1" #2' }, { name: 'Due', value: '' }];
    const { main } = asTypst({ title: 'Homework 1', about: '', date: '', authors: ['Ada'], description: '', lang, cover: null, html, setup: { look }, numbering, facts }, 'sans');
    const [back] = (await readShelf([new File([main], 'main.typ')])).posts;
    expect(back).toMatchObject({ title: 'Homework 1', numbering, facts });
    expect(back!.sheet).toEqual({ ...(look === 'plain' ? {} : { look }), font: 'sans' });
    expect(back!.markdown).toBe('## Limits {#sec:limits}\n\nA\n\n## Sums\n\nAs in [@sec:limits].');
  }
});

test('formulas of Typst, as LaTeX', () => {
  for (const [typst, tex] of [
    ['frac(a, b) + (a+b)/(2 c)', '\\frac{a}{b} + \\frac{a + b}{2 c}'], ['sum_(i=1)^n x_i^2', '\\sum_{i = 1}^n x_i^2'], ['a &= b \\ &<= c', '\\begin{aligned} a & = b \\\\ & \\leq c \\end{aligned}'],
    ['cases(1 "if" x > 0, 0 "else")', '\\begin{cases} 1 \\text{ if } x > 0 \\\\ 0 \\text{ else} \\end{cases}'], ['mat(delim: "[", 1, 2; 3, 4)', '\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}'],
    ['x in RR, norm(v), hat(x)', 'x \\in \\mathbb{R} , \\left\\| v \\right\\| , \\hat{x}'], ['lim_(x -> oo) sin(x)/x', '\\lim_{x \\to \\infty} \\frac{\\sin(x)}{x}'], ['integral_0^1 f dif x', '\\int_0^1 f \\mathrm{d} x'],
  ] as const) expect(texOf(typst)).toBe(tex);
  // Whatever it is, it comes to an end.
  for (const odd of ['(', ')', 'mat(', '_', '^^', '/', '"', '#', 'a_', 'frac(', '\\', '&', 'f(;,']) expect(typeof texOf(odd)).toBe('string');
  for (const odd of ['#', '#(', '#let', '#let x', '#let f(', '#f[', '[', ']', '#{', '#if', '#for', '#for x in', '#show', '#set', '$', '`', '*', '_', '@', '<a>', '#table(', '#figure', '#let f(x) = f(x)\n#f[a]', '= ', '- ', '#a.b.c(', '\\', '\\u{', '#"', '/ a', '#import "x.typ": *', '#include "main.typ"']) expect(readTypst(new Map([['main.typ', `Words\n${odd}`]])).length).toBeLessThanOrEqual(1);
});

test('how a text lies on paper comes along', () => {
  const sheetOf = (said: string) => withOwn(readMarkdown('a.md', `---\nsheet: ${said}\n---\nA`)).sheet;
  expect(sheetOf('{"size":12,"header":"{author} | {title}"}')).toEqual({ size: 12, header: '{author} | {title}' });
  for (const said of ['{"size":13}', '{', 'wide', '']) expect(sheetOf(said)).toBeUndefined();
});

test('how headings count, what a text says of itself and what it follows come along', async () => {
  const { world, space, sync } = library({});
  const front = (more: string) => withOwn(readMarkdown('a.md', `---\ntitle: A\n${more}\n---\nA`));
  expect(front('numbering: "questions"\nfacts: {"Course":"Physics","Due":""}\ntemplate: "homework"')).toMatchObject({ numbering: 'questions', facts: [{ name: 'Course', value: 'Physics' }, { name: 'Due', value: '' }], template: 'homework' });
  for (const odd of ['numbering: roman', 'facts: [1]', 'facts: {"a":1}', 'template: "a b"']) expect(Object.keys(front(odd)).filter((key) => ['numbering', 'facts', 'template'].includes(key))).toEqual([]);
  const posts = ['homework', 'one-that-is-not-here'].map((name) => front(`numbering: "第{一}题"\ntemplate: "${name}"`));
  await bringIn(world, { from: ['files'], posts, home: null, files: new Map() }, '', space, { fetchFiles: false, onStep: () => undefined });
  expect(sync.posts.map(({ numbering, follows }) => [numbering, follows ?? '']).sort()).toEqual([['第{一}题', ''], ['第{一}题', 'homework']]);
});

test('pages called the same in different places all come along, once', async () => {
  const { world, space, text, sync } = library({});
  const posts = ['2025/thanks.md', '2026/thanks.md', 'thanks-2.md', 'late/thanks.md', 'on/last.md'].map((path) => readMarkdown(path, path === 'on/last.md' ? '[This](../2026/thanks.md)' : `---\ntitle: Thanks\nslug: ${path.split('/').at(-1)!.slice(0, -3)}\n---\nFrom ${path}`));
  const bring = () => bringIn(world, { from: ['files'], posts, home: null, files: new Map() }, '', space, { fetchFiles: false, onStep: () => undefined });
  const done = await bring();
  expect([done.posts, done.skipped, done.numbered]).toEqual([5, [], ['thanks-3', 'thanks-4']]);
  expect(['thanks', 'thanks-3', 'thanks-2', 'thanks-4'].map((slug) => text(slug).match(/From [^<]*/u)?.[0])).toEqual(['From 2025/thanks.md', 'From 2026/thanks.md', 'From thanks-2.md', 'From late/thanks.md']);
  expect(text('last')).toContain(`/p/${sync.posts.find(({ slug }) => slug === 'thanks-3')!.id}`);
  const again = await bring();
  expect([again.posts, again.skipped.length, sync.posts.length]).toEqual([0, 5, 5]);
});

test('files stay where they are when nobody asks for them', async () => {
  await withServer(async (asked) => {
    const { world, space, text, sync } = library({});
    const done = await bringIn(world, await shelfOf('ghost.json'), 'https://old.example', space, { fetchFiles: false, onStep: () => undefined });
    expect([asked.length, done.away]).toEqual([0, 0]);
    expect(text('every-card')).toContain('https://old.example/content/images/2026/12/sea-1.jpg');
    expect(sync.settings.authors).toMatchObject([{ name: 'Ada Example', url: 'https://ada.example/', avatar: 'https://old.example/content/images/2026/12/ada.jpg' }]);
  });
});

test('files that were picked with the export are used before any are asked for', async () => {
  await withServer(async (asked) => {
    const { world, space, text } = library({});
    const pictures = ['content/images/2026/12/sea-1.jpg', 'content/images/2026/12/sea-2.jpg'].map((path) => { const one = new File(['x'], path.split('/').at(-1)!); Object.defineProperty(one, 'webkitRelativePath', { value: path }); return one; });
    await bringIn(world, await readShelf([await file('ghost.json'), ...pictures]), 'https://old.example', space, { fetchFiles: true, onStep: () => undefined });
    expect(asked.some((address) => /sea-[12]\.jpg$/u.test(address))).toBe(false);
    expect(asked.some((address) => address.endsWith('sea-3.jpg'))).toBe(true);
    expect(text('every-card')).toContain('https://ink.example/media/along.jpeg');
  });
});

test('a wrong address for the old site is noticed before anything is written', async () => {
  const shelf = await shelfOf('ghost.json');
  expect(await withServer(() => answers(shelf, 'https://old.example'))).toBe(true);
  expect(await withServer(() => answers(shelf, 'https://wrong.example'), true)).toBe(false);
});
