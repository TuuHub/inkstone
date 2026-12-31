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
  const tags: { id: string; name: string; slug: string; image?: string }[] = [];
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
      expect(done.closed).toBe(name === 'ghost.json' ? 1 : 2);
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
      // What was for some goes out to everybody only as far as its line.
      if (name === 'ghost.json') {
        expect(sync.posts.find(({ slug }) => slug === 'for-members')!.paywall).toBe('members');
        expect(text('for-members')).toMatch(/Free part<\/paragraph><paywall.*Paid part/u);
      }
    });
  }
});

test('a picture and a link named from a post in a feed come along with it', async () => {
  const { readFeed } = await import('#import/feed.ts');
  const home = 'https://old.example';
  const feed = `<rss><channel>
    <item><title>Sea</title><link>/notes/sea</link><description><![CDATA[<p><a href="wind#north">Wind</a> <a href="#here">Here</a> <a href="mailto:a@example.com">Write</a> <a href="wind?year=2020">Earlier</a></p><img src="/sea.jpg" alt="Sea">]]></description></item>
    <item><title>Wind</title><link>/notes/wind</link><description>&lt;p&gt;From the north.&lt;/p&gt;</description></item>
  </channel></rss>`;
  await withServer(async (asked) => {
    const { world, sync, space, text } = library({});
    await bringIn(world, readFeed(feed, home), home, space, { fetchFiles: true, onStep: () => undefined });
    expect(asked).toEqual(['https://old.example/sea.jpg']);
    expect(text('sea')).toContain('https://ink.example/media/sea.jpg');
    expect(text('sea')).toContain('href="#here"');
    expect(text('sea')).toContain('href="mailto:a@example.com"');
    expect(text('sea')).toContain('href="https://old.example/notes/wind?year=2020"');
    expect(text('sea')).toContain(`https://ink.example/p/${sync.posts.find(({ slug }) => slug === 'wind')!.id}#north`);
  });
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

test('a site gets its answers back from the fields of a Markdown export', async () => {
  const { world, space, sync } = library({ fields: [
    { key: 'rating', label: '', type: 'number', max: 5 }, { key: 'seen', label: '', type: 'switch' },
    { key: 'heard', label: '', type: 'list' }, { key: 'title', label: '', type: 'text' },
  ] });
  const shelf = await readShelf([
    new File(['---\ntitle: Rain\nfields: {"rating":4,"seen":false,"heard":["sea","wind"],"title":"A day","other":"no"}\n---\nWords'], 'rain.md'),
    new File(['---\ntitle: Sea\nfields: {"rating":9,"heard":[{"name":"sea"}]}\n---\nWords'], 'sea.md'),
  ]);
  await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
  expect(sync.posts[0]).toMatchObject({ title: 'Rain', 'own:rating': '4', 'own:seen': 'off', 'own:heard': 'sea, wind', 'own:title': 'A day' });
  expect(sync.posts[0]).not.toHaveProperty('own:other');
  expect(sync.posts[1]).not.toHaveProperty('own:rating');
  expect(sync.posts[1]).not.toHaveProperty('own:heard');
});

test('a post that was for some keeps its line, wherever it was written', async () => {
  const item = (slug: string, level: string, content: string) => `<item><title>${slug}</title><link>https://old.example/${slug}/</link><content:encoded><![CDATA[${content}]]></content:encoded><excerpt:encoded></excerpt:encoded><wp:post_id>1</wp:post_id><wp:post_name>${slug}</wp:post_name><wp:post_type>post</wp:post_type><wp:status>publish</wp:status><wp:post_date_gmt>2026-01-01 00:00:00</wp:post_date_gmt>${level && `<wp:postmeta><wp:meta_key>_jetpack_newsletter_access</wp:meta_key><wp:meta_value>${level}</wp:meta_value></wp:postmeta>`}</item>`;
  const [free, line, paid] = ['<!-- wp:paragraph --><p>Free</p><!-- /wp:paragraph -->', '<!-- wp:jetpack/paywall /-->', '<!-- wp:paragraph --><p>Paid</p><!-- /wp:paragraph -->'];
  const wordpress = new File([`<?xml version="1.0"?><rss version="2.0" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:wp="http://wordpress.org/export/1.2/"><channel><title>x</title><link>https://old.example</link><wp:wxr_version>1.2</wp:wxr_version>${item('line', 'paid_subscribers', free + line + paid)}${item('nothing-set', '', free + line + paid)}${item('whole', 'subscribers', free + paid)}${item('everybody', 'everybody', free + paid)}</channel></rss>`], 'wordpress.xml');
  const files = [new File(['---\ntitle: File\naccess: members\n---\nFree\n\n<!--members-only-->\n\nPaid'], 'file.md')];
  const found: Record<string, string> = {};
  for (const shelf of [await readShelf([wordpress]), await readShelf(files)]) {
    const { world, sync, space, text } = library({});
    await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
    for (const { slug, paywall } of sync.posts) found[slug] = `${paywall}: ${text(slug).replace(/<paywall[^>]*>(?:<\/paywall>)?/gu, '|').replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ').trim()}`;
  }
  expect(found).toEqual({ line: 'paid: Free | Paid', 'nothing-set': 'members: Free | Paid', whole: 'members: | Free Paid', everybody: 'paid: Free Paid', file: 'members: Free | Paid' });
});

test('a translation cannot replace the original when its address is taken', async () => {
  const { world, space, sync, text } = library({});
  const bring = async (...files: File[]) => bringIn(world, await readShelf(files), '', space, { fetchFiles: false, onStep: () => undefined });
  await bring(new File(['---\ntitle: My draft\nslug: rain\nlang: en\n---\nMy own words.'], 'rain.md'));
  const done = await bring(
    new File(['---\ntitle: Regen\nslug: rain\nlang: de\n---\nEs regnet.'], 'rain.md'),
    new File(['---\ntitle: Rain\ntranslates: rain\nlang: en\n---\nIt rains.'], 'rain.en.md'),
  );
  expect(text('rain')).toContain('My own words.');
  expect(sync.posts).toMatchObject([{ title: 'My draft', lang: 'en', langs: [] }]);
  expect(done).toMatchObject({ posts: 0, translations: 0, skipped: ['Regen', 'Rain'] });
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

test('a translation in another script comes back beside the original', async () => {
  const { world, space, sync, text } = library({});
  const shelf = await readShelf([
    new File(['---\ntitle: "下雨"\nslug: "rain"\nlang: "zh"\n---\n雨来了。'], 'rain.md'),
    new File(['---\ntitle: "落雨"\ntranslates: "rain"\nlang: "zh-Hant"\n---\n雨來了。'], 'rain.zh-Hant.md'),
  ]);
  await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
  expect(text('rain')).toContain('雨来了。');
  const [post] = sync.posts;
  expect(post).toMatchObject({ title: '下雨', lang: 'zh', langs: ['zh-Hant'], 'title:zh-Hant': '落雨' });
  expect(sync.open(`${post!.id}:zh-Hant`).doc.getXmlFragment('default').toString()).toContain('雨來了。');
});

test('a Markdown export keeps the models that helped and what each did', async () => {
  const file = (id: string, credits: string[]) => new File([`---\nid: "${id}"\ntitle: "Sea"\nlang: "en"\ncredits: ${JSON.stringify(credits)}\n---\n\nOver the sea.`], `${id}.md`);
  const { world, sync, space, text } = library({});
  const shelf = await readShelf([
    file('post-rain', ['provider/editor: Checked spelling: only the title', 'provider/reader']),
    file('post-sun', ['Photo by Ada']), file('post-moon', [`provider/editor: ${'a'.repeat(501)}`]),
    new File(['---\ncredits: ["writing/photography"]\n---\nAt sea.'], 'other.md'),
  ]);
  await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
  const credits = (slug: string) => sync.posts.find((post) => post.slug === slug)!.credits;
  expect(credits('post-rain')).toEqual([{ ai: 'provider/editor', note: 'Checked spelling: only the title' }, { ai: 'provider/reader', note: '' }]);
  expect(text('post-rain')).toContain('Over the sea.');
  expect(credits('post-sun')).toEqual([]);
  expect(credits('post-moon')).toEqual([]);
  expect(credits('other')).toEqual([]);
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

test('a translation belongs to the post in the space it is brought into', async () => {
  const { world, space, sync } = library({});
  sync.createPost({ space: 'elsewhere', slug: 'rain', lang: 'en' }, 'other-rain');
  sync.createPost({ space: space.id, slug: 'rain', lang: 'en' }, 'here-rain');
  const shelf = await readShelf([
    new File(['---\ntitle: Pluie\ntranslates: rain\nlang: fr\n---\nIl pleut.'], 'rain.fr.md'),
    new File(['---\ntitle: Regen\ntranslates: other-rain\nlang: de\n---\nEs regnet.'], 'rain.de.md'),
  ]);
  const done = await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
  expect([done.translations, done.skipped]).toEqual([1, ['Regen']]);
  expect(sync.posts).toMatchObject([{ langs: [] }, { langs: ['fr'], 'title:fr': 'Pluie' }]);
  expect(sync.open('here-rain:fr').doc.getXmlFragment('default').toString()).toContain('Il pleut.');
  expect(sync.open('other-rain:fr').doc.getXmlFragment('default').length).toBe(0);
});

test('a translation of a draft without an address finds it by id in its own space', async () => {
  const { world, space, sync } = library({});
  sync.createPost({ space: space.id, lang: 'en' }, 'here-rain');
  const shelf = await readShelf([new File(['---\ntitle: Pluie\ntranslates: here-rain\nlang: fr\n---\nIl pleut.'], 'rain.fr.md')]);
  const done = await bringIn(world, shelf, '', space, { fetchFiles: false, onStep: () => undefined });
  expect([done.translations, done.skipped]).toEqual([1, []]);
  expect(sync.open('here-rain:fr').doc.getXmlFragment('default').toString()).toContain('Il pleut.');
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

test('a tag that is new here brings its picture, and one that was here keeps what it has', async () => {
  await withServer(async (asked) => {
    const { world, space, sync } = library({});
    await bringIn(world, await shelfOf('ghost.json'), 'https://old.example', space, { fetchFiles: true, onStep: () => undefined });
    expect(sync.tags.find(({ slug }) => slug === 'travel')).toMatchObject({ image: 'https://ink.example/media/sea-2.jpg' });
    expect(sync.tags.filter(({ image }) => image).length).toBe(1);
    // The same picture stands in a text too, and is asked for once.
    expect(asked.filter((address) => address.endsWith('/sea-2.jpg')).length).toBe(1);
  });
  const { world, space, sync } = library({});
  sync.createTag({ name: 'Travel', slug: 'travel' });
  await bringIn(world, await shelfOf('ghost.json'), 'https://old.example', space, { fetchFiles: false, onStep: () => undefined });
  expect(sync.tags.find(({ slug }) => slug === 'travel')).not.toHaveProperty('image');
  // Readers would see it at once, which this one may not decide.
  const { world: member, space: theirs, sync: here } = library({});
  Object.assign(member.library, { may: 'write', spaces: [theirs.id] });
  await bringIn(member, await shelfOf('ghost.json'), 'https://old.example', theirs, { fetchFiles: false, onStep: () => undefined });
  expect(here.tags.length).toBeGreaterThan(1);
  expect(here.tags.some((tag) => 'image' in tag)).toBe(false);
});

test('a wrong address for the old site is noticed before anything is written', async () => {
  const shelf = await shelfOf('ghost.json');
  expect(await withServer(() => answers(shelf, 'https://old.example'))).toBe(true);
  expect(await withServer(() => answers(shelf, 'https://wrong.example'), true)).toBe(false);
});
