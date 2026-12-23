// What somebody picked or dropped, whatever it is, as one shelf of posts.

import { takeBlock } from '#core/shared/blocks/file.ts';
import { openFiles, readFiles } from '#import/look.ts';
import { BOXES, withOwn, type Shelf } from './shelf.ts';
import { readTypst } from './typst.ts';

export async function readShelf(picked: File[]): Promise<Shelf> {
  const files = await openFiles(picked);
  const texts = async (ending: RegExp) => new Map(await Promise.all([...files].filter(([path]) => ending.test(path)).map(async ([path, blob]) => [path, await blob.text()] as const)));
  const papers = await texts(/\.(?:typ|bib)$/iu);
  const typst = readTypst(papers);
  // A block that was made here goes away as a page of its own.
  const pages = [...await texts(/\.html?$/iu)].flatMap(([path, text]) => { const block = takeBlock(text); return block ? [{ path, block }] : []; });
  const others = new Map(files);
  for (const { path } of pages) others.delete(path);
  const shelf = await readFiles(others, { boxes: BOXES });
  const blocks = pages.map(({ block }) => block);
  const posts = [...typst, ...shelf.posts.map((post) => (post.markdown === undefined ? post : withOwn(post)))];
  if (!posts.length && !blocks.length) throw new Error('nothing to bring in');
  return { ...shelf, from: [...(typst.length ? ['Typst'] : []), ...shelf.from, ...(posts.length ? [] : ['Inkstone'])], posts, files, blocks };
}
