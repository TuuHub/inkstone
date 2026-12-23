// What can be done with a space, and what it is like: whether it goes out, how
// it is sorted, whether its drafts say how far along they are. All of that can
// change at any time, and nothing is published or lost by it.

import { hasSteps, isByHand, isLent, MAIN, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { newPost } from './actions.ts';
import { openConventions } from './conventions.tsx';
import { hideItems } from './aside.ts';
import { allows, homeUrl, type World } from './library.tsx';
import { prefs } from './prefs.ts';
import { go, to } from './route.ts';
import { shareSpace } from './Share.tsx';
import { KEYS } from './shortcuts.ts';
import { arrange, nameSpace, spacesOf } from './spaces.tsx';
import type { MenuItem } from './ui/ui.tsx';
import { remove } from './undo.ts';

/** What a new one in it is called. */
export const newLabel = ({ kind }: Pick<Space, 'kind'>) => (kind === 'site' ? t('New post') : t('New page'));

/** `named`: whether its name can be changed where this is opened. `left`: the page of it is open and is to be left when it goes. */
export function spaceMenu(world: World, space: Space, { named = true, left = false } = {}): MenuItem[] {
  // Only a stand-in for where something is that was shared by itself.
  if (isLent(space.id)) return [];
  const { sync } = world;
  const inside = sync.posts.filter((post) => post.space === space.id);
  // What is kept to be used again is not in sight there, so it is not in the way either.
  const mine = inside.filter((post) => !post.keptAs);
  const out = space.kind === 'site';
  const live = mine.some((post) => post.live);
  const set = (change: Partial<Space>) => () => sync.update('space', space.id, change);
  // Past one that is not in sight it would seem to go nowhere.
  const row = spacesOf(world).filter(({ id }) => !isLent(id) && (id === space.id || !prefs().hidden.includes(id)));
  const index = row.findIndex(({ id }) => id === space.id);
  const manner: (MenuItem | false)[] = [
    space.id !== MAIN && { id: 'site', label: t('Publish to site'), checked: out, disabled: live, hint: live ? t('Unpublish first') : undefined, run: set({ kind: out ? 'notes' : 'site' }) },
    { id: 'hand', label: t('Manual order'), checked: isByHand(space), run: set({ sort: isByHand(space) ? 'date' : 'hand' }) },
    { id: 'steps', label: t('Writing status'), checked: hasSteps(space), run: set({ steps: !hasSteps(space) }) },
    { id: 'conventions', label: t('Writing conventions'), apart: true, run: () => openConventions(world, space) },
    out && { id: 'connect', label: t('Site settings'), run: () => go(to.settings('site', space.id === MAIN ? undefined : space.id)) },
  ];
  const items: (MenuItem | false)[] = [
    { id: 'new', label: newLabel(space), icon: 'plus', keys: KEYS.create, run: () => newPost(world, { space: space.id }) },
    named && { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => nameSpace(space.id) },
    { id: 'share', label: t('Share'), icon: 'people', run: () => shareSpace(space.id) },
    { id: 'manner', label: t('Settings'), icon: 'gear', many: true, more: manner.filter((item) => item !== false) },
    out && { id: 'see', label: t('View site'), icon: 'globe', keys: KEYS.page, apart: true, run: () => void window.open(homeUrl(world.library, space), '_blank', 'noopener') },
    index > 0 && { id: 'up', label: t('Move up'), icon: 'up', apart: true, run: () => arrange(world, space.id, row[index - 1]!.id, 'before') },
    index < row.length - 1 && { id: 'down', label: t('Move down'), icon: 'lower', apart: index === 0, run: () => arrange(world, space.id, row[index + 1]!.id, 'after') },
    ...hideItems(world, space.id).map((item, at) => ({ ...item, apart: at === 0 && row.length < 2 })),
    space.id !== MAIN && {
      id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, disabled: mine.length > 0, hint: mine.length ? t('Not empty') : undefined,
      run: () => {
        if (left) go(to.shelf());
        for (const { id, keptAs } of inside) if (keptAs) sync.update('post', id, { space: MAIN }, true);
        remove(sync, 'space', space.id);
      },
    },
  ];
  const runs = allows(world, 'manage', 'all');
  return items.filter((item) => item !== false).filter(({ id }) => id === 'see' || id === 'hide' || id === 'show' || id === 'left-out' || (id === 'new' ? allows(world, 'write', space.id) : id === 'share' ? world.library.owner : runs));
}
