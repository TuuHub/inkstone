// Whether a translation still says what its original says: see the package. Here
// is what the blocks of a post are, and where what they were is kept.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { forReaders } from '../../../text/src/aside.ts';
import { behindOf as behindIn, marksOf as marksIn, type Behind } from '../../../translate/src/behind.ts';
import { langsOf, type Post } from './model.ts';

export type { Behind };

/** By whom it is what the model behind the server wrote. It is nobody who could be asked. */
export const MODEL = 'AI';

const isBlank = (block: ProseMirrorNode) => block.isTextblock && !block.content.size;
/** As readers get them: what is hidden from them is not translated. An empty line says nothing, so it is not among them. */
const blocksOf = (written: ProseMirrorNode) => {
  const { node, block: placeOf } = forReaders(written);
  return node.children.flatMap((block, index) => (isBlank(block) ? [] : [{ index: placeOf(index), text: JSON.stringify(block.toJSON()) }]));
};

/** What to keep beside a translation of this. */
export const marksOf = (title: string, original: ProseMirrorNode): string => marksIn(title, blocksOf(original).map(({ text }) => text));

/** Null where it says all the original says, and where nobody has noted what it was made from. */
export function behindOf(marks: string | undefined, title: string, original: ProseMirrorNode): Behind | null {
  if (!marks) return null;
  const blocks = blocksOf(original);
  const behind = behindIn(marks, title, blocks.map(({ text }) => text));
  return behind && { ...behind, changed: behind.changed.map((at) => blocks[at]!.index) };
}

export const madeFrom = (post: Post, lang: string): string | undefined => (lang === post.lang ? undefined : post[`madeFrom:${lang}`] || undefined);
/** The languages of a post of which it is known what they were made from. */
export const followedIn = (post: Post): string[] => langsOf(post).filter((lang) => madeFrom(post, lang));
