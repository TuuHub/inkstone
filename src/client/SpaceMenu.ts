// What can be done with a space.

import { isLent, MAIN, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { sure } from '#ui/Over.tsx';
import { newPost } from './actions.ts';
import { allows, homeUrl, type World } from './library.tsx';
import { prefs } from './prefs.ts';
import { leaveGone, to } from './route.ts';
import { shareSpace } from './Share.tsx';
import { KEYS } from './shortcuts.ts';
import { setSpace } from './SpaceSettings.tsx';
import { arrange, nameSpace, spaceName, spacesOf } from './spaces.tsx';
import { say, type MenuItem } from './ui/ui.tsx';
import { remove } from './undo.ts';

/** What a new one in it is called. */
export const newLabel = ({ kind }: Pick<Space, 'kind'>) => (kind === 'site' ? t('New post') : t('New page'));

/** What is kept to be used again is not in sight in it, and goes to the first one. */
async function removeSpace({ sync }: World, space: Space, left: boolean): Promise<void> {
  if (!await sure(t('Delete “{name}”?', { name: spaceName(space) }), t('Delete'))) return;
  // One can have come in while it was asked.
  if (sync.posts.some((post) => post.space === space.id && !post.keptAs)) { say(t('Move or delete its posts first'), { bad: true }); return; }
  if (left) leaveGone(to.shelf());
  for (const { id, space: at, keptAs } of sync.posts) if (keptAs && at === space.id) sync.update('post', id, { space: MAIN }, true);
  remove(sync, 'space', space.id);
}

/** `named`: whether its name can be changed where this is opened. `left`: the page of it is open and is to be left when it goes. */
export function spaceMenu(world: World, space: Space, { named = true, left = false } = {}): MenuItem[] {
  // Only a stand-in for where something is that was shared by itself.
  if (isLent(space.id)) return [];
  const { sync } = world;
  const inside = sync.posts.filter((post) => post.space === space.id);
  // What is kept to be used again is not in sight there, so it is not in the way either.
  const mine = inside.filter((post) => !post.keptAs);
  const out = space.kind === 'site';
  // Past one that is not in sight it would seem to go nowhere.
  const row = spacesOf(world).filter(({ id }) => !isLent(id) && (id === space.id || !prefs().hidden.includes(id)));
  const index = row.findIndex(({ id }) => id === space.id);
  const items: (MenuItem | false)[] = [
    { id: 'new', label: newLabel(space), icon: 'plus', keys: KEYS.create, run: () => newPost(world, { space: space.id }) },
    named && { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: () => nameSpace(space.id) },
    { id: 'share', label: t('Share'), icon: 'people', run: () => shareSpace(space.id) },
    { id: 'manner', label: t('Settings'), icon: 'gear', run: () => setSpace(space.id) },
    out && { id: 'see', label: t('View site'), icon: 'globe', keys: KEYS.page, apart: true, run: () => void window.open(homeUrl(world.library, space), '_blank', 'noopener') },
    index > 0 && { id: 'up', label: t('Move up'), icon: 'up', apart: true, run: () => arrange(world, space.id, row[index - 1]!.id, 'before') },
    index < row.length - 1 && { id: 'down', label: t('Move down'), icon: 'lower', apart: index === 0, run: () => arrange(world, space.id, row[index + 1]!.id, 'after') },
    space.id !== MAIN && {
      id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, disabled: mine.length > 0, hint: mine.length ? t('Not empty') : undefined,
      run: () => void removeSpace(world, space, left),
    },
  ];
  const runs = allows(world, 'manage', 'all');
  return items.filter((item) => item !== false).filter(({ id }) => id === 'see' || (id === 'new' ? allows(world, 'write', space.id) : id === 'share' ? world.library.owner : runs));
}
