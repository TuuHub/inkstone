// Says in the browser's tab where in the app this is and what is going on.

import * as React from 'react';

import { MAIN } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { useAlarm, useOffline, usePosts, useReleases, useSettings, useTags } from './library.tsx';
import { SHELF_NAMES } from './parts.tsx';
import { useRoute } from './route.ts';
import { SECTION_NAMES } from './settings.ts';
import { spaceName, useSpaces } from './spaces.tsx';
import { callTab, signTab } from './tab.ts';
import { useKnocks } from './Knocks.tsx';
import { useNeeds } from './Waiting.tsx';
import { useWants } from './Wants.tsx';

/** Whether something came up while another tab was looked at. What was there before is known. */
function useCalls(now: string): boolean {
  const [calls, setCalls] = React.useState(false);
  const known = React.useRef(new Set<string>());
  React.useEffect(() => {
    const all = now ? now.split(' ') : [];
    const look = () => {
      if (!document.hidden) known.current = new Set(all);
      // One that was dealt with and comes up again is new.
      else known.current = new Set(all.filter((one) => known.current.has(one)));
      setCalls(all.some((one) => !known.current.has(one)));
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [now]);
  return calls;
}

export function Tab() {
  const route = useRoute();
  const { name } = useSettings();
  const spaces = useSpaces();
  const tags = useTags();
  const posts = usePosts();
  const releases = useReleases();
  const needs = useNeeds();
  const asks = [...useKnocks(), ...useWants()];
  const trouble = useAlarm() !== null;
  const offline = useOffline();

  const states = React.useMemo(() => {
    const of = new Map(releases.map(({ id, state }) => [id, state]));
    return posts.flatMap(({ id, live }) => { const state = live && of.get(live.release); return state ? [[id, state] as const] : []; });
  }, [posts, releases]);
  const going = states.some(([, state]) => state === 'sent');
  const calls = useCalls([...needs.keys(), ...asks.map(({ id }) => id), ...states.filter(([, state]) => state === 'failed' || state === 'late').map(([id]) => `${id}!`)].sort().join(' '));
  React.useEffect(() => signTab(trouble ? 'trouble' : offline ? 'offline' : going ? 'going' : calls ? 'calls' : null), [trouble, offline, going, calls]);

  const space = route.page === 'posts' && route.space !== MAIN ? spaces.find(({ id }) => id === route.space) : undefined;
  const parts = route.page === 'posts' ? [route.shelf === 'all' ? '' : SHELF_NAMES[route.shelf], space && spaceName(space)]
    : route.page === 'tags' ? [t('Tags')]
    : route.page === 'tag' ? [tags.find(({ id }) => id === route.id)?.name, t('Tags')]
    : route.page === 'trash' ? [t('Trash')]
    : route.page === 'settings' ? [...(route.section ? [SECTION_NAMES[route.section]] : []), t('Settings')]
    // A post and a page of the manual know their own names.
    : null;
  const title = parts?.filter(Boolean).join('\n') ?? null;
  React.useEffect(() => { if (title !== null) callTab(...title.split('\n'), name); }, [title, name]);
  return null;
}
