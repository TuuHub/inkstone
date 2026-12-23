// What is written in place of the signs that mean something in HTML, XML and
// Typst, by the real functions, read by a real parser. The rules are those of
// tests/model/escape.fst, which proves them of the functions written down there.

import { describe, expect, test } from 'bun:test';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import * as Y from 'yjs';

import { feedOf } from '#core/server/feed.ts';
import { renderList } from '#core/server/reader.ts';
import type { Published } from '#core/server/release.ts';
import { escape as plain } from '#core/server/sheets/plain.ts';
import { asTypst } from '#core/server/sheets/typst.ts';
import { Texts } from '#core/server/text.ts';
import { escapeHtml } from '#core/shared/blocks/safe.ts';
import { htmlOf } from '#core/shared/caption.ts';
import { NEW_SETTINGS } from '#core/shared/model.ts';
import { codeHtml } from '#core/shared/text/code.ts';
import { readAttributes, writeAttributes } from '#core/shared/text/containers.ts';
import { lineHtml } from '#core/shared/text/paper.ts';
import { widgetMaker } from '#widgets/make.ts';

type Node = DefaultTreeAdapterMap['node'];

/** Every short text over what has a meaning somewhere, and many longer ones by chance. */
const SIGNS = ['&', '<', '>', '"', "'", '\\', ';', '#', 'a', ' '];
const PIECES = [...SIGNS, '&amp;', '&lt;', '&#39;', '&quot;', '&#x27;', '</title>', '<!--', '-->', ']]>', '{', '}', '\n', '\t', '\r', '文', '𠀀', '\u000b', '\u0000', '\ufffe', '\u2028'];
function* short(most: number, from = ''): Generator<string> {
  yield from;
  if (from.length < most) for (const sign of SIGNS) yield* short(most, from + sign);
}
/** The same every time, so that a failure can be looked at again. */
let seed = 1;
const chance = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
const long = (pieces = PIECES) => Array.from({ length: 1 + chance(12) }, () => pieces[chance(pieces.length)]!).join('');
const every = (): string[] => [...short(3), ...Array.from({ length: 3000 }, () => long())];

const all = (node: Node): Node[] => [node, ...('childNodes' in node ? node.childNodes.flatMap(all) : [])];
const elements = (html: string) => all(parseFragment(html)).filter((node): node is DefaultTreeAdapterMap['element'] => 'tagName' in node);
const words = (node: Node): string => ('value' in node ? node.value : 'childNodes' in node ? node.childNodes.map(words).join('') : '');
/** What a browser has no way to keep: it reads it as another letter, or not at all. */
const kept = (text: string) => !/[\u0000\r\u000b\ufffe]/u.test(text);

/** Each must come out as one value and as words, with nothing left that would end either. */
const ESCAPES: [name: string, write: (text: string) => string, singles: boolean][] = [
  ['sheets/plain.ts', plain, false],
  ['blocks/safe.ts', escapeHtml, true],
];

describe('a text written into HTML', () => {
  for (const [name, write, singles] of ESCAPES) {
    test(`is read back as it was, in a value and between tags: ${name}`, () => {
      for (const text of every()) {
        const written = write(text);
        expect([text, /[<>"]/u.test(written), singles && written.includes("'")]).toEqual([text, false, false]);
        expect([text, /&(?!(?:amp|lt|gt|quot|#39);)/u.test(written)]).toEqual([text, false]);
        if (!kept(text)) continue;
        const [box, ...more] = elements(`<p title="${written}"${singles ? ` lang='${written}'` : ''}>${written}</p>`);
        expect([text, more.length, box!.attrs.map(({ value }) => value), words(box!)]).toEqual([text, 0, singles ? [text, text] : [text], text]);
      }
    });
  }

  test('a link under a cover leads where it was written to, and says what was written', () => {
    for (const text of every().filter(kept)) {
      const [link, ...more] = elements(htmlOf([{ text: `w${text}`, href: `https://a.test/?q=${text}` }]));
      expect([text, more.length, link!.tagName, link!.attrs, words(link!)]).toEqual([text, 0, 'a', [{ name: 'href', value: `https://a.test/?q=${text}` }], `w${text}`]);
    }
  });

  // `escape` in shared/text/html.ts is reached by what the renderer of a whole text writes itself.
  test('the label of a heading stays one value', () => {
    const texts = new Texts([]);
    for (const label of every().filter(kept).filter((one) => one !== '')) {
      const [head, ...more] = elements(texts.markup([{ type: 'heading', attrs: { level: 2, label }, content: [{ type: 'text', text: 'h' }] }]));
      expect([label, more.length, head!.attrs]).toEqual([label, 0, [{ name: 'id', value: label }]]);
    }
  });

  test('code keeps every letter and makes no element of its own', () => {
    for (const text of every().filter(kept)) {
      const html = codeHtml(text, null);
      expect([text, elements(html).length, words(parseFragment(html))]).toEqual([text, 0, text]);
    }
  });

  test('a work in the list of references is its words, whatever a file of them says', () => {
    for (const text of every().filter(kept)) {
      // Braces and backslashes are TeX's, and are read away before this.
      const title = `T${text.replace(/[{}\\\s]+/gu, ' ')}`;
      const html = lineHtml({ key: 'k', type: 'article', fields: { title, journal: title, url: `https://a.test/${title.replaceAll(' ', '_')}` } });
      const found = elements(html);
      expect([text, found.map(({ tagName }) => tagName), found.map(words)]).toEqual([text, ['a', 'em'], [title, title]]);
      // Where it leads is one value, which begins as the address does.
      expect([text, found[0]!.attrs.map(({ name }) => name), found[0]!.attrs[0]!.value.startsWith('https://a.test/T')]).toEqual([text, ['href'], true]);
    }
  });

  test('the name of a library on its own pages stays a name', () => {
    for (const text of every().filter(kept).filter((one) => !one.includes('\n'))) {
      const html = renderList([], { ...NEW_SETTINGS, name: text }, `https://a.test/${text}`);
      const found = elements(html.slice(html.indexOf('<title>'), html.indexOf('<style>')));
      expect([text, words(found[0]!), found.find(({ tagName }) => tagName === 'link')!.attrs.find(({ name }) => name === 'title')!.value]).toEqual([text, text, text]);
    }
  });

  test('the title of a widget stays a title', async () => {
    const make = widgetMaker({ read: async () => new Uint8Array() });
    for (const title of Array.from({ length: 60 }, () => `t${long()}`).filter(kept)) {
      const { page } = await make('```html\n<p>x</p>\n```', title);
      const found = elements(page).filter(({ tagName }) => tagName === 'title');
      expect([title, found.map(words)]).toEqual([title, [title]]);
    }
  });
});

/** What XML 1.0 can say: its production `Char`, without half letters. */
const unsayable = /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;
const read = (text: string) => text.replace(/&#(\d+);/gu, (_, code: string) => String.fromCodePoint(Number(code)));

describe('a feed', () => {
  test('says every letter that XML has, and no other', () => {
    for (const text of every()) {
      const post = { id: 'p', lang: 'en', visibility: 'public', publishedAt: '2026-01-01', updatedAt: '2026-01-01', tags: [{ slug: `s${text}`, name: 'n', names: {} }], authors: [], texts: { en: { title: text, url: `https://a.test/${text}`, html: text, seo: { description: '' } } } } as unknown as Published;
      const feed = feedOf([post], { name: 'n', home: 'https://a.test', feed: 'https://a.test/feed.xml' });
      const between = (name: string) => feed.slice(feed.indexOf(`<entry`)).match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, 'u'))![1]!;
      const said = text.replace(unsayable, '');
      expect([text, read(between('title')), read(between('content'))]).toEqual([text, said, said]);
      expect([text, read(feed.match(/<category term="([^"]*)"/u)![1]!)]).toEqual([text, `s${said}`]);
      expect([text, unsayable.test(feed), /&(?!#\d+;)/u.test(feed)]).toEqual([text, false, false]);
      unsayable.lastIndex = 0;
    }
  });
});

/** The string that begins at `from`, read as Typst reads it, and where it ends. */
function string(source: string, from: number): [said: string, end: number] {
  let said = '';
  for (let at = from + 1; at < source.length; at += 1) {
    if (source[at] === '"') return [said, at + 1];
    if (source[at] === '\\') at += 1;
    said += source[at];
  }
  throw new Error('a string that does not end');
}

describe('a text written for Typst', () => {
  test('a title is one string, and only its spaces are made one', () => {
    for (const title of every()) {
      const { main } = asTypst({ title, about: '', date: '', authors: [], description: '', lang: 'en', cover: null, html: '<p>x</p>', setup: null }, 'sans');
      const [said, end] = string(main, main.indexOf('title: ') + 'title: '.length);
      expect([title, said, main[end]]).toEqual([title, title.replace(/\s+/gu, ' '), ')']);
    }
  });
});

describe('what a container says of itself', () => {
  test('is read back as it was written, but for the ends of lines', () => {
    for (const value of every().filter((one) => one !== '')) {
      const written = writeAttributes({ a: value, b: true });
      expect([value, readAttributes(written)]).toEqual([value, { a: value.replace(/\s*\n\s*/gu, ' '), b: true }]);
    }
  });
});

describe('a picture written as a tag among the words', () => {
  // Should be so: its description is read once, as HTML reads it. markdown.ts
  // takes `&amp;` first and then `&quot;`, so `&amp;quot;` becomes a quote, and it
  // knows no other reference.
  test.failing('says what its description says', () => {
    const texts = new Texts([]);
    const described = (alt: string) => texts.fromMarkdown(`see <img src="https://a.test/x.png" alt="${alt}"> here`, texts.read(new Y.Doc())).child(1).attrs.alt as string;
    expect([described('a &amp;quot; b'), described('x &lt;y&gt; &#39;z')]).toEqual(['a &quot; b', "x <y> 'z"]);
  });
});
