// What the owner wants kept to in a space, in a page of their own that the
// space names. It is a page like any other, so it is written, gone back to and
// thrown away like one. An agent is given it before it writes there, and says
// by its version that it has read it as it stands now.

import { createHash } from 'node:crypto';

import { forReaders } from '../../../text/src/aside.ts';
import { bodyId, type Post } from '../shared/model.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

/** Enough for any house style, and not for a book that somebody took for one. */
const MOST = 20_000;

export interface Conventions {
  page: string;
  /** Goes by the text, so it is the same whoever reads it. */
  version: string;
  text: string;
}

/** Null where there are none, or nothing stands in them yet. */
export function conventionsOf(store: Store, texts: Texts, space: string): Conventions | null {
  const page = store.get('space', space)?.conventions;
  const post = page ? store.get('post', page) : null;
  const text = post ? texts.toMarkdown(forReaders(texts.read(store.doc(bodyId(post, post.lang)))).node).trim() : '';
  if (!post || !text) return null;
  return {
    page: post.id,
    version: createHash('sha256').update(text).digest('hex').slice(0, 8),
    text: text.length > MOST ? `${text.slice(0, MOST)}\n\n(It goes on. This is as much as you are given.)` : text,
  };
}

/** As it stands beside what else an agent is told: each by the name it is asked for. */
export const toldOf = (rules: Conventions | null) => (rules ? { conventions: rules.text, conventions_version: rules.version, conventions_page: rules.page } : {});

/**
 * A text and the conventions beside it are read together, so the version of the
 * one says that of the other too, and whoever writes back gives only that.
 */
export const withRules = (version: string, rules: Conventions | null): string => (rules ? `${version}-${rules.version}` : version);
export const textIn = (version: string): string => version.split('-', 1)[0]!;
export const rulesIn = (version: string): string | undefined => version.split('-')[1];

/** The spaces a page speaks for. */
export const spacesUnder = (store: Store, { id }: Pick<Post, 'id'>) => store.list('space').filter(({ conventions }) => conventions === id);
