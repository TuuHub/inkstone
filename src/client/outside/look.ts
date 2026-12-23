// What somebody picked or dropped, whatever it is, as one shelf of posts.

import { takeBlock } from '#core/shared/blocks/file.ts';
import { listed } from '#core/shared/words.ts';
import { ASIDE } from './folder.ts';
import { readGhost } from './ghost.ts';
import { readMarkdown, readPage } from './pages.ts';
import type { Incoming, Shelf } from './shelf.ts';
import { readTypst } from './typst.ts';
import { readWordPress } from './wordpress.ts';
import { unzip } from './zip.ts';

const TEXTS = /\.(?:md|markdown|mdx|txt)$/iu;
const PAGES = /\.html?$/iu;

/** What a generator is told about a site, in the folder all of it is in. */
const SETUP = /^((?:.*\/)?)(?:config\/_default\/)?(?:hugo|config|_config|mkdocs)\.(?:toml|ya?ml|json)$/u;
/** Its templates and what it made out of the posts, which would all come twice. */
const NO_POSTS = /^(?:(?:themes|archetypes|scaffolds|layouts|_layouts|_includes|public|_site|resources)\/|(?:readme|licen[cs]e|changelog|contributing|code_of_conduct)[^/]*$)/iu;

/** The texts somebody wrote, when the whole folder of a site was given. */
function written(paths: string[]): (path: string) => boolean {
  const homes = paths.flatMap((path) => path.match(SETUP)?.[1] ?? []);
  const isPost = (path: string) => !homes.some((home) => path.startsWith(home) && NO_POSTS.test(path.slice(home.length)));
  return paths.some((path) => TEXTS.test(path) && isPost(path)) ? isPost : () => true;
}

/** Finds out what it is by looking, not by its name. */
export async function readShelf(picked: File[]): Promise<Shelf> {
  const files = new Map<string, Blob>();
  for (const file of picked) {
    const path = (file.webkitRelativePath || file.name).normalize('NFC');
    if (ASIDE.test(path)) continue;
    const found = /\.zip$/iu.test(file.name) ? await unzip(file) : new Map([[path, file]]);
    // Two can hold files of the same name. Then the later ones stand in a folder of their own.
    let apart = '';
    for (let n = 2; [...found.keys()].some((name) => files.has(apart + name)); n += 1) apart = `${n}/`;
    for (const [name, blob] of found) files.set(apart + name, blob);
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
  const isPost = written(loose.map(([path]) => path));
  const typst = loose.filter(([path]) => /\.(?:typ|bib)$/iu.test(path));
  if (typst.some(([path]) => /\.typ$/iu.test(path))) {
    const found = readTypst(new Map(await Promise.all(typst.map(async ([path, blob]) => [path, await blob.text()] as const))));
    posts.push(...found);
    if (found.length) from.add('Typst');
  }
  // Beside a whole export, a file of text is something it had to offer, not a post.
  for (const [path, blob] of several.length ? [] : loose) {
    if (!isPost(path)) continue;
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
