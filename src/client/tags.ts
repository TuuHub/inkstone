// Tags, and what can be done with one from anywhere.

import * as React from 'react';

import type { Tag } from '../shared/model.ts';
import { t, titled } from '../shared/words.ts';
import { newPost } from './actions.ts';
import { usePosts, type World } from './library.tsx';
import { go } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { sure } from './ui/Over.tsx';
import { say, type MenuItem } from './ui/ui.tsx';

export function useTagCounts(): Map<string, number> {
  const posts = usePosts();
  return React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return counts;
  }, [posts]);
}

export async function removeTag({ sync }: World, tag: Tag): Promise<void> {
  const posts = sync.posts.filter((post) => post.tags.includes(tag.id));
  if (posts.length && !await sure(t('Delete the tag {name}?', { name: titled(tag.name) }), t('Delete'), t('It comes off {n} post. The post stays|It comes off {n} posts. The posts stay', { n: posts.length }))) return;
  if (window.location.pathname === `/tags/${tag.id}`) go('/tags', 'replace');
  for (const post of posts) sync.update('post', post.id, { tags: post.tags.filter((id) => id !== tag.id) });
  sync.remove('tag', tag.id);
  say(t('Deleted'));
}

/** A tag whose name is to be picked out once its page is there. */
let naming: string | null = null;
export const takeNaming = (tag: string): boolean => {
  const mine = naming === tag;
  if (mine) naming = null;
  return mine;
};
export const nameTag = (tag: string): void => { naming = tag; go(`/tags/${tag}`); };

export const tagMenu = (world: World, tag: Tag): MenuItem[] => [
  { id: 'open', label: t('Open'), icon: 'tag', keys: KEYS.open, run: () => go(`/tags/${tag.id}`) },
  { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => nameTag(tag.id) },
  { id: 'new', label: t('New post'), icon: 'compose', keys: KEYS.create, apart: true, run: () => newPost(world, { tags: [tag.id] }) },
  { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => void removeTag(world, tag) },
];
