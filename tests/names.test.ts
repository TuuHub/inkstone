// What is made into a name, of an address or a file: whatever somebody wrote,
// it stays one name, and leads nowhere else. tests/anywhere.test.ts has the
// scripts of the world by example.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Exports, zip } from '#core/server/export.ts';
import { pagesFrom } from '#core/server/machine.ts';
import { isPlace, pathOf } from '#core/server/pages.ts';
import { NEW_POST, NEW_SETTINGS, NEW_SPACE, slugify, SLUG, type Post } from '#core/shared/model.ts';
import { unzip } from '#import/zip.ts';

let seed = 11;
const chance = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
const made = (pieces: string[], most: number) => Array.from({ length: 1 + chance(most) }, () => pieces[chance(pieces.length)]!).join('');

/** Signs that mean something in a path or an address, and letters of several kinds. */
const PIECES = ['.', '..', '/', '\\', ':', '*', '?', '"', '<', '>', '|', '%2e', '%2F', '#', '&', '=', '+', ' ', '-', '_', '\n', '\t', '\0', '\u2028', '\u202e', '～', '．', '／', '‥', 'a', 'Z', '9', '文', 'é', 'e\u0301', 'İ', 'ß', '’', "'", '🎉', 'ไ', '\u0e4d\u0e32', 'CON', '~'];

describe('an address made from a title', () => {
  test('is nothing, or one that can be kept, whatever the title', () => {
    for (let round = 0; round < 20_000; round += 1) {
      // Now and then one that has to be cut.
      const title = round % 100 ? made(PIECES, 14) : 'word '.repeat(20 + chance(20)) + made(PIECES, 14);
      const slug = slugify(title);
      expect([title, slug === '' || SLUG.test(slug), slug.length <= 120, slugify(slug)]).toEqual([title, true, true, slug]);
    }
  });

  // Should be so: it is cut between letters, as `cardAddress` cuts. `slice`
  // leaves half of a letter that takes two places: the address cannot be kept,
  // and `addressOf` throws `URIError` for it.
  test.failing('is not cut through a letter', () => {
    const slug = slugify(`a${'𠀀'.repeat(60)}`);
    expect([slug.isWellFormed(), SLUG.test(slug)]).toEqual([true, true]);
  });

  // Should be so: the letters are made plain before they are made small. NFKC
  // makes capitals of them again, and a capital is no letter of an address:
  // "𝐇𝐞𝐥𝐥𝐨" becomes "ello", and "№ 5" becomes "o-5".
  test.failing('keeps the capitals of letters written in another style', () => {
    expect([slugify('𝐇𝐞𝐥𝐥𝐨 𝐖𝐨𝐫𝐥𝐝'), slugify('№ 5')]).toEqual(['hello-world', 'no-5']);
  });
});

const HOSTILE = ['..', '.', '/', '../../etc', '..\\..\\x', 'C:\\x', '/abs', '.hidden', 'a/b', '', '   ', '-', 'CON', 'x\0y', 'x\ny', '‥', '．．／x', '%2e%2e', 'a'.repeat(300), '文/..'];

describe('an export', () => {
  test('names no file outside its own folders, whatever its spaces and posts are called', async () => {
    const posts = Array.from({ length: 60 }, (_, at): Post => ({ ...NEW_POST, id: `id-${at}`, space: `s${at % 7}`, title: at < HOSTILE.length ? HOSTILE[at]! : made(PIECES, 8), slug: '', lang: 'en', under: at % 3 ? `id-${at - 1}` : '' }) as Post);
    const spaces = Object.fromEntries(Array.from({ length: 7 }, (_, at) => [`s${at}`, { ...NEW_SPACE, id: `s${at}`, name: at < 4 ? HOSTILE[at]! : made(PIECES, 8), kind: at % 2 ? 'notes' : 'site', sort: at % 3 ? 'hand' : 'date' }]));
    const store = { settings: NEW_SETTINGS, list: () => [], get: (model: string, id: string) => (model === 'space' ? spaces[id] : posts.find((post) => post.id === id)), kindOf: ({ space }: Post) => spaces[space]!.kind, doc: () => null };
    const texts = { read: () => ({ toJSON: () => ({}) }), toMarkdown: () => 'words' };
    const exports = new Exports(store as never, texts as never, { origin: 'https://ink.test' } as never, {} as never);
    const entries = await exports.entries(posts, false, { settings: () => NEW_SETTINGS, tags: () => [] } as never);
    const names = [...(await unzip(await new Response(zip(entries)).blob())).keys()];

    expect(names.length).toBe(entries.length);
    for (const { path } of entries) {
      expect([path, path.split('/').filter((step) => step === '' || step === '.' || step === '..'), /[\\\0\n]/u.test(path)]).toEqual([path, [], false]);
    }
    // Two posts of one name stay two files, on a disk that does not mind capitals too.
    expect(new Set(entries.map(({ path }) => path.toLowerCase())).size).toBe(entries.length);
  });
});

describe('the folder of the app', () => {
  const home = mkdtempSync(join(tmpdir(), 'inkstone-names-'));
  const dist = join(home, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  mkdirSync(join(home, 'dist-other'));
  writeFileSync(join(dist, 'index.html'), 'the app');
  writeFileSync(join(dist, 'assets', 'a.js'), 'a script');
  for (const path of ['secret.txt', 'dist-other/secret.txt']) writeFileSync(join(home, path), 'secret');
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  test('gives out nothing that lies beside it, however the way there is written', async () => {
    const pages = pagesFrom(dist);
    const STEPS = ['..', '.', '%2e%2e', '%2E.', '%2f', '/', '//', '\\', '%5c', '%00', '%252e%252e', 'assets', 'dist-other', 'dist', 'secret.txt', 'a.js', 'index.html'];
    const paths = ['/../secret.txt', '/%2e%2e/secret.txt', '/%2e%2e%2fsecret.txt', '/..%2fdist-other/secret.txt', `/${join(home, 'secret.txt')}`, ...Array.from({ length: 3000 }, () => `/${Array.from({ length: 1 + chance(6) }, () => STEPS[chance(STEPS.length)]!).join(chance(3) ? '/' : '')}`)];
    let served = 0;
    for (const path of paths) {
      const answer = await pages.file(path, new Request('https://ink.test/'), {}).catch(() => null);
      const said = answer ? await answer.text().catch(() => '') : '';
      if (said === 'a script') served += 1;
      expect([path, said.includes('secret')]).toEqual([path, false]);
    }
    // The ways that do lead to a file were among them.
    expect(served).toBeGreaterThan(0);
  });
});

describe('where a post lies in a repository', () => {
  const PLACE = ['content', 'posts', '/', '.', '..', '-', '{slug}', '{lang}', '{date}', 'x', '\\', '.md'];
  const leads = (path: string) => path.startsWith('/') || path.split('/').some((step) => step === '.' || step === '..');
  const filled = (place: string) => ['en', 'zh'].map((lang) => pathOf(place, { slug: 'a-post', lang, usual: 'en', date: '2026-07-01T00:00:00Z' }));

  test('a place that names no language stays where it says, filled in', () => {
    let taken = 0;
    for (let round = 0; round < 40_000; round += 1) {
      const place = `${made(PLACE.filter((piece) => piece !== '{lang}'), 8)}{slug}.md`;
      if (!isPlace(place)) continue;
      taken += 1;
      expect([place, filled(place).filter(leads)]).toEqual([place, []]);
    }
    expect(taken).toBeGreaterThan(1000);
  });
});
