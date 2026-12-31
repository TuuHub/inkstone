import { afterAll, beforeAll, expect, test } from 'bun:test';

import { hasTexts, patternOf, readFeed, readOn } from '../src/feed.ts';
import { giveBack, lend } from './parser.ts';

beforeAll(lend);
afterAll(giveBack);

const FEED = `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Harbour Notes</title>
  <item><title>Spring &amp; tide</title><link>https://harbour.example/notes/spring-tide/</link><pubDate>Mon, 01 Jun 2026 10:00:00 GMT</pubDate><dc:creator>Ada</dc:creator><category>sea</category><category>sea</category><description>In short.</description><content:encoded>&lt;p&gt;It came in.&lt;/p&gt;</content:encoded></item>
  <item><title>Neap</title><link>https://harbour.example/notes/neap/</link><pubDate>Tue, 02 Jun 2026 10:00:00 GMT</pubDate><description>Only a line about it.</description></item>
  <item><title></title><link>https://harbour.example/notes/none/</link></item></channel></rss>`;

test('a feed and a post may each say where to read their links from', () => {
  const feed = `<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://a.example/notes/">
    <entry xml:base="spring/"><title>Rain</title><link href="rain"/><content type="html">&lt;p&gt;Rain&lt;/p&gt;</content></entry>
    <entry><title>Sun</title><link href="sun"/><summary type="html" xml:base="summer/">&lt;p&gt;Sun&lt;/p&gt;</summary></entry>
  </feed>`;
  expect(readFeed(feed, 'https://a.example/').posts).toMatchObject([
    { address: 'https://a.example/notes/spring/rain', base: 'https://a.example/notes/spring/' },
    { address: 'https://a.example/notes/sun', base: 'https://a.example/notes/summer/' },
  ]);
});

test('it is the part that gives the link or the text that says where it is from', () => {
  const feed = `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
    <item><title>Rain</title><link xml:base="https://else.example/"/><guid xml:base="/notes/">rain</guid><description>&lt;p&gt;Rain&lt;/p&gt;</description></item>
    <item><title>Sun</title><link xml:base="/pages/">sun</link><guid xml:base="/notes/">two</guid></item>
    <item><title>Wind</title><link/><guid isPermaLink="false">wind</guid></item>
    <item><title>Sea</title><link>/sea</link>
      <source><content:encoded xml:base="/other/">A word.</content:encoded></source>
      <content:encoded xml:base="/here/">&lt;p&gt;Sea&lt;/p&gt;</content:encoded>
    </item>
  </channel></rss>`;
  expect(readFeed(feed, 'https://a.example/').posts).toMatchObject([
    { address: 'https://a.example/notes/rain', base: 'https://a.example/notes/rain' },
    { address: 'https://a.example/pages/sun' },
    { address: 'https://a.example/sea', base: 'https://a.example/here/', html: '<p>Sea</p>' },
  ]);
});

test('a feed is read into posts that keep their addresses', () => {
  const shelf = readFeed(FEED, 'https://harbour.example/');
  expect(shelf.posts).toMatchObject([
    { title: 'Spring & tide', slug: 'spring-tide', address: 'https://harbour.example/notes/spring-tide/', live: true, authors: ['Ada'], tags: [{ name: 'sea', slug: 'sea' }], excerpt: 'In short.', html: '<p>It came in.</p>' },
    { title: 'Neap', slug: 'neap', excerpt: '' },
  ]);
  // What has no text of its own is not taken for a post.
  expect(hasTexts(shelf).posts.map(({ slug }) => slug)).toEqual(['spring-tide']);
  expect(patternOf(shelf)).toBe('https://harbour.example/notes/{slug}/');

  const atom = readFeed(`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><entry><title>One</title><link rel="edit" href="/edit/1"/><link rel="alternate" href="/one.html"/><published>2026-06-01T10:00:00Z</published><author><name>Bo</name></author><category term="x" label="X"/><content type="html">&lt;p&gt;Hi&lt;/p&gt;</content></entry></feed>`, 'https://a.example/');
  expect(atom.posts).toMatchObject([{ title: 'One', slug: 'one', address: 'https://a.example/one.html', authors: ['Bo'], tags: [{ name: 'X' }], html: '<p>Hi</p>' }]);
  expect(patternOf(atom)).toBe('https://a.example/{slug}.html');
  const mixed = { ...shelf, posts: [...shelf.posts, ...atom.posts] };
  expect(patternOf(mixed)).toBe('');
  // The day in the address is that of the site, which may be the one after.
  const days = { ...shelf, posts: ([['2026/06/01/one', '2026-06-01T10:00:00.000Z'], ['2026/07/01/two', '2026-06-30T20:00:00.000Z']] as const).map(([path, publishedAt]) => ({ ...shelf.posts[0]!, slug: path.split('/').at(-1)!, address: `https://a.example/${path}/`, publishedAt })) };
  expect(patternOf(days)).toBe('https://a.example/{year}/{month}/{day}/{slug}/');
  expect(readFeed('<html>', 'https://a.example/').posts).toEqual([]);
});

test('an Atom entry written in XHTML keeps its paragraphs, links and pictures', () => {
  const body = '<div xmlns="http://www.w3.org/1999/xhtml"><p>Rain &amp; <a href="https://a.example/wind">wind</a></p><p><img src="https://a.example/sea.jpg" alt="Sea"/></p></div>';
  const named = '<x:div xmlns:x="http://www.w3.org/1999/xhtml"><x:p>Rain &amp; <x:a href="https://a.example/wind">wind</x:a></x:p><x:p><x:img src="https://a.example/sea.jpg" alt="Sea"/></x:p></x:div>';
  for (const text of [`<content type="xhtml">${body}</content>`, `<summary type="xhtml">${body}</summary>`, `<content type="xhtml">${named}</content>`]) {
    const feed = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Sea</title><link href="/sea"/>${text}</entry></feed>`;
    const [post] = hasTexts(readFeed(feed, 'https://a.example/')).posts;
    const page = new DOMParser().parseFromString(post!.html!, 'text/html');
    expect(page.querySelectorAll('p')).toHaveLength(2);
    expect(page.querySelector('p')?.textContent).toBe('Rain & wind');
    expect(page.querySelector('a')?.getAttribute('href')).toBe('https://a.example/wind');
    expect(page.querySelector('img')?.getAttribute('src')).toBe('https://a.example/sea.jpg');
  }
});

test('a paragraph in an Atom entry may use a prefix of its own', () => {
  const body = '<div xmlns="http://www.w3.org/1999/xhtml"><h:p xmlns:h="http://www.w3.org/1999/xhtml">Rain <h:a href="https://a.example/wind">and wind</h:a></h:p></div>';
  for (const name of ['content', 'summary']) {
    const feed = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Sea</title><link href="/sea"/><${name} type="xhtml">${body}</${name}></entry></feed>`;
    const [post] = hasTexts(readFeed(feed, 'https://a.example/')).posts;
    const page = new DOMParser().parseFromString(post?.html ?? '', 'text/html');
    expect(page.querySelector('p')?.textContent).toBe('Rain and wind');
    expect(page.querySelector('p a')?.getAttribute('href')).toBe('https://a.example/wind');
  }
});

test('what is written as CDATA in an Atom paragraph stays text', () => {
  const body = '<div xmlns="http://www.w3.org/1999/xhtml"><p>Rain <![CDATA[& <wind>]]> and <![CDATA[<sun>]]><![CDATA[.]]></p></div>';
  for (const name of ['content', 'summary']) {
    const feed = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Sea</title><link href="/sea"/><${name} type="xhtml">${body}</${name}></entry></feed>`;
    const [post] = hasTexts(readFeed(feed, 'https://a.example/')).posts;
    const page = new DOMParser().parseFromString(post!.html!, 'text/html');
    expect(page.querySelector('p')?.textContent).toBe('Rain & <wind> and <sun>.');
  }
});

test('a feed of several pages is read to its end', async () => {
  const page = (n: number, head: string) => `<?xml version="1.0"?><rss version="2.0"><channel>${head}<item><title>No. ${n}</title><link>https://harbour.example/${n}/</link><description>&lt;p&gt;It is ${n}.&lt;/p&gt;</description></item></channel></rss>`;
  const home = 'https://harbour.example/';
  const first = readFeed(page(1, ''), home);
  const read = async (pages: Record<string, { feed: string | null; next: string | null }>) => {
    const { shelf, all } = await readOn(first, '2', home, async (address) => pages[address] ?? Promise.reject(new Error('busy')));
    return [shelf.posts.map(({ title }) => title), all];
  };
  const two = { feed: page(2, ''), next: '3' };
  expect(await read({ 2: two, 3: { feed: page(3, ''), next: '4' }, 4: { feed: null, next: null } })).toEqual([['No. 1', 'No. 2', 'No. 3'], true]);
  // The same page over and over is one page, and one that is not given leaves the rest open.
  expect(await read({ 2: two, 3: two })).toEqual([['No. 1', 'No. 2'], true]);
  expect(await read({ 2: two })).toEqual([['No. 1', 'No. 2'], false]);
});
