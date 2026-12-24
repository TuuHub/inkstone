// The other posts, for a text to lead to.

import type { Editor } from '@tiptap/core';

import { inLang, type Post } from '#core/shared/model.ts';
import { linkTo, readPostLink } from '#core/shared/text/posts.ts';
import { t } from '#core/shared/words.ts';
import { titleOf, type World } from '../library.tsx';
import { roomName } from '../Reach.tsx';
import { matchItems } from './matches.ts';
import { icon, type SlashItem } from './Slash.tsx';

/** `address`: what a link to it is written with. */
export interface Target { id: string; title: string; hint: string; address: string; words: string[] }
export interface Targets { /** The last changed first, without the one this is. */ all: () => Target[]; /** What an address leads to, when that is one of them. */ at: (address: string) => Target | null }
export const NO_TARGETS: Targets = { all: () => [], at: () => null };

export function targetsIn({ sync, library: { origin } }: Pick<World, 'sync' | 'library'>, own: string, lang: string): Targets {
  const here = sync.posts.find(({ id }) => id === own)?.space;
  const target = (post: Post): Target => {
    const space = sync.spaces.find(({ id }) => id === post.space);
    const title = titleOf(post, inLang(post, 'title', lang) ? lang : post.lang);
    return {
      id: post.id, title, address: linkTo(origin, post.id),
      hint: space && post.space !== here ? roomName(space) : space?.kind === 'site' && !post.live ? t('Draft') : '',
      words: [title, post.title, post.slug].map((word) => word.toLowerCase().replace(/[\s\u2006'’]/gu, '')).filter(Boolean),
    };
  };
  return {
    all: () => sync.posts.filter((post) => post.id !== own && !post.keptAs && !post.archivedAt && (post.title || post.slug)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(target),
    at: (address) => {
      const link = readPostLink(origin, address);
      const post = link && sync.posts.find(({ id }) => id === link.id);
      return post ? { ...target(post), address } : null;
    },
  };
}

/** Its title, leading there. What is written next does not. */
export function putLink(editor: Editor, { title, address }: Pick<Target, 'title' | 'address'>): void {
  const { state, view } = editor;
  const link = state.schema.marks.link!;
  const marks = (state.storedMarks ?? state.selection.$from.marks()).filter(({ type }) => type !== link);
  view.dispatch(state.tr.replaceSelectionWith(state.schema.text(title, [...marks, link.create({ href: address })]), false).setStoredMarks(marks).scrollIntoView());
}

/** Some to begin with, and the rest to whoever types a part of a title. */
const FEW = 6;
export const targetItems = ({ all }: Targets): SlashItem[] => all().map((target, index) => ({
  id: `post-${target.id}`, label: target.title, hint: target.hint, words: target.words, icon: icon('posts'), rest: index >= FEW, run: (editor) => putLink(editor, target),
}));

export function find({ all }: Targets, query: string): Target[] {
  if (!query.trim()) return [];
  const byId = new Map(all().map((target) => [`post-${target.id}`, target]));
  return matchItems(targetItems({ all: () => [...byId.values()], at: () => null }), query).slice(0, 5).map(({ id }) => byId.get(id)!);
}
