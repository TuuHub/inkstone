// Tags, and what can be done with one from anywhere.

import * as React from 'react';

import type { Tag, TagFields } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { sure } from '#ui/Over.tsx';
import { newPost } from './actions.ts';
import { allows, usePosts, type World } from './library.tsx';
import { go, leaveGone, to } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { say, type MenuItem } from './ui/ui.tsx';
import { bare, remove, undoing } from './undo.ts';

export function useTagCounts(): Map<string, number> {
  const posts = usePosts();
  return React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return counts;
  }, [posts]);
}

export async function removeTag({ sync }: World, tag: Tag): Promise<void> {
  const n = sync.posts.filter((post) => post.tags.includes(tag.id)).length;
  if (!await sure(t('Delete “{name}”?', { name: tag.name }), t('Delete'), n ? t('{n} post has it|{n} posts have it', { n }) : undefined)) return;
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

/** Readers have it at once, so it takes the permission to publish. */
export const mayPicture = (world: World): boolean => allows(world, 'publish', 'all') || world.library.spaces?.some((space) => allows(world, 'publish', space)) === true;

const NONE: Pick<TagFields, 'image' | 'imageBy'> = { image: '', imageBy: null };
/** Puts something else behind its name, or nothing. The first one needs no way back. */
export function setPicture({ sync }: World, { id }: Tag, next = NONE): void {
  // As it is by now: an upload may have taken a while.
  const tag = sync.tags.find((entry) => entry.id === id);
  if (!tag) return;
  const was = { image: tag.image, imageBy: tag.imageBy };
  sync.update('tag', id, next);
  if (was.image && was.image !== next.image) say(t(next.image ? '{field} changed' : '{field} removed', { field: t('Background') }), { ...(next.image ? {} : { icon: 'trash' as const }), action: undoing(sync, () => sync.update('tag', id, was)) });
}

/** `choose`: opens what there is to choose from. */
export const tagMenu = (world: World, tag: Tag, choose?: () => void): MenuItem[] => [
  { id: 'open', label: t('Open'), icon: 'tag', keys: KEYS.open, run: () => go(to.tag(tag.id)) },
  { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => nameTag(tag.id) },
  ...(choose && mayPicture(world) ? [
    { id: 'picture', label: t(tag.image ? 'Change background' : 'Choose a background'), icon: 'image' as const, run: choose },
    ...(tag.image ? [{ id: 'bare', label: t('Remove background'), icon: 'close' as const, run: () => setPicture(world, tag) }] : []),
  ] : []),
  { id: 'new', label: t('New post'), icon: 'compose', keys: KEYS.create, apart: true, run: () => newPost(world, { tags: [tag.id] }) },
  { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => void removeTag(world, tag) },
];
