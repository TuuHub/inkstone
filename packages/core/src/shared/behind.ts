// Whether a translation still says what its original says. Beside each stands
// what the original was when it was translated: a short mark for the title and
// one for each block. The marks that are not among them now tell which blocks
// are new or have changed, without the old text and without a server.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { forReaders } from '../../../text/src/aside.ts';
import { langsOf, type Post } from './model.ts';

/** By whom it is what the model behind the server wrote. It is nobody who could be asked. */
export const MODEL = 'AI';

export interface Behind {
  title: boolean;
  /** The blocks of the original, by their place, that are new or say something else now. */
  changed: number[];
  /** How many of those it had are not there any more. */
  gone: number;
  /** The same blocks, in another order. */
  moved: boolean;
}

/** FNV-1a. Two blocks of one text that share a mark by chance are one in four billion. */
function markOf(text: string): string {
  let hash = 0x811C_9DC5;
  for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 0x0100_0193);
  return (hash >>> 0).toString(36);
}

const isBlank = (block: ProseMirrorNode) => block.isTextblock && !block.content.size;
/** As readers get them: what is hidden from them is not translated. An empty line says nothing, so it is not among them. */
const blocksOf = (written: ProseMirrorNode) => {
  const { node, block: placeOf } = forReaders(written);
  return node.children.flatMap((block, index) => (isBlank(block) ? [] : [{ index: placeOf(index), mark: markOf(JSON.stringify(block.toJSON())) }]));
};

/** What to keep beside a translation of this. */
export const marksOf = (title: string, original: ProseMirrorNode): string => [markOf(title.trim()), ...blocksOf(original).map(({ mark }) => mark)].join('.');

/** Null where it says all the original says, and where nobody has noted what it was made from. */
export function behindOf(marks: string | undefined, title: string, original: ProseMirrorNode): Behind | null {
  if (!marks) return null;
  const [named, ...had] = marks.split('.') as [string, ...string[]];
  const blocks = blocksOf(original);
  const left = new Map<string, number>();
  for (const mark of had) left.set(mark, (left.get(mark) ?? 0) + 1);
  const changed = blocks.filter(({ mark }) => {
    const more = left.get(mark) ?? 0;
    if (more) left.set(mark, more - 1);
    return !more;
  }).map(({ index }) => index);
  const gone = [...left.values()].reduce((sum, more) => sum + more, 0);
  const retitled = markOf(title.trim()) !== named;
  const moved = !changed.length && !gone && blocks.some(({ mark }, index) => mark !== had[index]);
  return retitled || changed.length || gone || moved ? { title: retitled, changed, gone, moved } : null;
}

export const madeFrom = (post: Post, lang: string): string | undefined => (lang === post.lang ? undefined : post[`madeFrom:${lang}`] || undefined);
/** The languages of a post of which it is known what they were made from. */
export const followedIn = (post: Post): string[] => langsOf(post).filter((lang) => madeFrom(post, lang));
