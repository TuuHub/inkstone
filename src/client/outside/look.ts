// What somebody picked or dropped, whatever it is, as one shelf of posts.

import { takeBlock } from '../../shared/blocks/file.ts';
import { listed } from '../../shared/words.ts';
import { readGhost } from './ghost.ts';
import { readMarkdown, readPage } from './pages.ts';
import type { Incoming, Shelf } from './shelf.ts';
import { readWordPress } from './wordpress.ts';
import { unzip } from './zip.ts';

const TEXTS = /\.(?:md|markdown|mdx|txt)$/iu;
const PAGES = /\.html?$/iu;

/** Finds out what it is by looking, not by its name. */
export async function readShelf(picked: File[]): Promise<Shelf> {
  const files = new Map<string, Blob>();
  for (const file of picked) {
    if (/\.zip$/iu.test(file.name)) for (const [path, blob] of await unzip(file)) files.set(path, blob);
    else files.set(file.webkitRelativePath || file.name, file);
  }
  const posts: Incoming[] = [];
  const from = new Set<string>();
  let home: string | null = null;
  const several: Shelf[] = [];
  const people: NonNullable<Shelf['people']> = [];
  const keeps: string[] = [];
  const left = { pages: 0, comments: 0 };
  const blocks: NonNullable<Shelf['blocks']> = [];
  const loose: [string, Blob][] = [];
  for (const [path, blob] of files) {
    if (/\.json$/iu.test(path)) {
      const text = await blob.text();
      if (/"posts"\s*:/u.test(text)) several.push(readGhost(text));
    } else if (/\.xml$/iu.test(path)) {
      const text = await blob.text();
      if (/<rss\b/u.test(text)) several.push(readWordPress(text));
    } else loose.push([path, blob]);
  }
  // Beside a whole export, a file of text is something it had to offer, not a post.
  for (const [path, blob] of several.length ? [] : loose) {
    if (TEXTS.test(path)) {
      posts.push(readMarkdown(path, await blob.text()));
      from.add('Markdown');
    } else if (PAGES.test(path)) {
      const text = await blob.text();
      const block = takeBlock(text);
      if (block) { blocks.push(block); continue; }
      posts.push(readPage(path, text));
      from.add('HTML');
    }
  }
  for (const shelf of several) {
    posts.push(...shelf.posts);
    from.add(shelf.from);
    home ??= shelf.home;
    people.push(...shelf.people ?? []);
    keeps.push(...shelf.keeps ?? []);
    left.pages += shelf.left?.pages ?? 0;
    left.comments += shelf.left?.comments ?? 0;
  }
  if (!posts.length && !blocks.length) throw new Error('nothing to bring in');
  if (!posts.length) from.add('Inkstone');
  return { from: listed([...from]), posts, home, files, blocks, people, keeps, left };
}
