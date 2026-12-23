// The ways through the app under the thumb, where it was opened from the home
// screen of a phone. In a browser there is a bar down there already.

import * as React from 'react';

import { MAIN, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { newPost } from './actions.ts';
import { useWorld } from './library.tsx';
import { go, to, useRoute, type Shelf } from './route.ts';
import { scrollerOf } from './scroll.ts';
import { newLabel } from './SpaceMenu.ts';
import { openTo, useSpaces } from './spaces.tsx';
import { GlassBar, NARROW, useMedia } from './ui/ui.tsx';

/** iOS has said it in its own way for longer. */
const ALONE = '(display-mode: standalone)';
export const useTabs = (): boolean => {
  const alone = useMedia(ALONE) || (navigator as { standalone?: boolean }).standalone === true || import.meta.env.VITE_TABS === 'on';
  return useMedia(NARROW) && alone;
};

/** One page that is no longer read goes to its top. */
const toTop = () => scrollerOf(document.querySelector('.sheet > .scroll') ?? document.body).scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

export function Tabs({ side, searching, onSide, onSearch }: { side: boolean; searching: boolean; onSide: (open: boolean) => void; onSearch: () => void }) {
  const world = useWorld();
  const route = useRoute();
  const spaces = useSpaces();
  const first = spaces.find(({ id }) => id === MAIN) ?? spaces[0];
  const listed = route.page === 'posts' && route.space === first?.id;
  // Back to the list that was looked at, not to all.
  const shelf = React.useRef<Shelf>('all');
  if (listed && route.page === 'posts') shelf.current = route.shelf;
  const rooms: Space[] = openTo(world);
  const room = rooms.find(({ id }) => route.page === 'posts' && id === route.space) ?? rooms.find(({ id }) => id === first?.id) ?? rooms[0];

  // Before anything asks what scrolls.
  React.useLayoutEffect(() => {
    document.documentElement.dataset.tabs = '';
    return () => { delete document.documentElement.dataset.tabs; };
  }, []);

  return (
    <GlassBar
      label={t('Main')}
      page={`${JSON.stringify(route)}${side}`}
      boxes=".side, .side *, .sheet > .scroll"
      // Whoever writes or reads has the whole page.
      away={route.page === 'post' || route.page === 'docs'}
      current={searching ? 'search' : listed && !side ? 'posts' : 'side'}
      tabs={[
        { id: 'posts', label: t('Posts'), icon: 'posts', run: () => { if (listed) { if (side) onSide(false); else toTop(); } else if (first) go(to.shelf(shelf.current, first.id), 'push', 'over'); } },
        { id: 'side', label: t('Browse'), icon: 'folder', run: () => onSide(true) },
        { id: 'search', label: t('Search'), icon: 'search', run: onSearch, writes: true },
      ]}
      action={room && { label: newLabel(room), icon: 'compose', run: () => newPost(world, { space: room.id }) }}
    />
  );
}
