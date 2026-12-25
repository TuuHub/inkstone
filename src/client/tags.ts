// Tags, and what can be done with one from anywhere.

import * as React from 'react';

import type { Tag } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { newPost } from './actions.ts';
import { usePosts, type World } from './library.tsx';
import { go, leaveGone, to } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { type MenuItem } from './ui/ui.tsx';
import { bare, remove } from './undo.ts';

export function useTagCounts(): Map<string, number> {
  const posts = usePosts();
  return React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return counts;
  }, [posts]);
}

export function removeTag({ sync }: World, tag: Tag): void {
  const here = window.location.pathname === `/tags/${tag.id}`;
  if (here) leaveGone(to.tags());
  remove(sync, 'tag', tag.id, {
    last: () => { for (const post of sync.posts) if (post.tags.includes(tag.id)) sync.update('post', post.id, { tags: post.tags.filter((id) => id !== tag.id) }, true); },
    again: () => {
      const had = sync.posts.filter((post) => post.tags.includes(tag.id)).map(({ id, tags }) => ({ id, at: tags.indexOf(tag.id) }));
      return () => {
        const next = sync.createTag(bare(tag));
        for (const { id, at } of had) { const post = sync.posts.find((other) => other.id === id); if (post) sync.update('post', id, { tags: post.tags.toSpliced(at, 0, next) }, true); }
      };
    },
    back: () => { if (here) go(to.tag(tag.id)); },
  });
}

/** A tag whose name is to be picked out once its page is there. */
let naming: string | null = null;
export const takeNaming = (tag: string): boolean => {
  const mine = naming === tag;
  if (mine) naming = null;
  return mine;
};
export const nameTag = (tag: string): void => { naming = tag; go(to.tag(tag)); };

export const tagMenu = (world: World, tag: Tag): MenuItem[] => [
  { id: 'open', label: t('Open'), icon: 'tag', keys: KEYS.open, run: () => go(to.tag(tag.id)) },
  { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => nameTag(tag.id) },
  { id: 'new', label: t('New post'), icon: 'compose', keys: KEYS.create, apart: true, run: () => newPost(world, { tags: [tag.id] }) },
  { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => removeTag(world, tag) },
];
