// A post as a row, wherever one lies: what its keys, its menu and a click with ⇧ do.

import type * as React from 'react';

import type { Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { openMenu } from '#ui/Over.tsx';
import { postMenu, severalMenu } from './actions.ts';
import { chooseNone, chooseOne, chooseTo, chosenIds, isChosen, rowOf, useChosenWith, useIsChosen } from './chosen.ts';
import { allows, titleOf, useWorld, type World } from './library.tsx';
import { KEYS, rowKeys } from './shortcuts.ts';
import type { MenuItem } from './ui/ui.tsx';

/** Without anything that could be done with several, there is nothing to choose them for. */
const canChoose = (world: World, post: Post) => allows(world, 'write', post);

export const chosenPosts = ({ sync }: World, ids = chosenIds()): Post[] => {
  const posts = new Map(sync.posts.map((post) => [post.id, post]));
  return ids.flatMap((id) => posts.get(id) ?? []);
};
export const severalLabel = (n: number) => t('{n} selected', { n });

function single(world: World, post: Post): MenuItem[] {
  const items = postMenu(world, post);
  if (!canChoose(world, post)) return items;
  const choose: MenuItem = { id: 'choose', label: isChosen(post.id) ? t('Deselect') : t('Select'), icon: 'done', keys: KEYS.choose, run: () => { const row = rowOf(post.id); if (row) chooseOne(row); } };
  const at = items.findIndex(({ id }) => id === 'tab') + 1;
  return items.toSpliced(at, 0, choose);
}

/** What can be done with it, or with all that were chosen when it is one of them. */
export function rowMenu(world: World, post: Post): MenuItem[] {
  if (chosenIds().length > 1 && isChosen(post.id)) return severalMenu(world, chosenPosts(world));
  // A finger has no ⇧ to go on with.
  return single(world, post).filter(({ id }) => id !== 'choose' || window.matchMedia('(hover: hover)').matches);
}
export const rowLabel = (post: Post): string => (chosenIds().length > 1 && isChosen(post.id) ? severalLabel(chosenIds().length) : titleOf(post));
/** The same for what stands there before the menu opens: another one that is chosen changes it too. */
export function useRowLabel(post: Post): string {
  const n = useChosenWith(post.id);
  return n > 1 ? severalLabel(n) : titleOf(post);
}

/** What is typed next is not for a text, though the caret may still be in one. */
const leaveText = () => { const at = document.activeElement; if (at instanceof HTMLElement && at.matches('input, textarea, [contenteditable="true"]')) at.blur(); };

/** Goes on the element that is the row. */
export function usePostRow(post: Post) {
  const world = useWorld();
  const chosen = useIsChosen(post.id);
  const isMeant = (event: React.MouseEvent) => event.shiftKey && !event.altKey && event.button === 0 && !(event.target as Element).closest('button') && canChoose(world, post);
  return {
    ...rowKeys(() => single(world, post), titleOf(post)),
    'data-post': post.id,
    'data-chosen': chosen ? '' : undefined,
    // Or the browser marks all the words from the caret to here.
    onMouseDown: (event: React.MouseEvent) => { if (isMeant(event)) event.preventDefault(); },
    // Before the link in it, with which ⇧ opens a window.
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (isMeant(event)) {
        event.preventDefault();
        event.stopPropagation();
        leaveText();
        (event.metaKey || event.ctrlKey ? chooseOne : chooseTo)(event.currentTarget);
      } else if (!event.metaKey && !event.ctrlKey && !event.shiftKey && (event.target as Element).closest('a')) chooseNone();
    },
    onContextMenu: (event: React.MouseEvent) => openMenu(event, rowMenu(world, post), rowLabel(post)),
  };
}
