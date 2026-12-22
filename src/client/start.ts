// What is there when Inkstone is opened anew: by its first address, and not by
// a link into it, a reload or a step back.

import { bodyId, MAIN, type Post } from '../shared/model.ts';
import { newPost } from './actions.ts';
import { allows, type World } from './library.tsx';
import { prefs } from './prefs.ts';
import { go, read, router, to } from './route.ts';

const KEPT = 'last';
const wayIn = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
let anew = window.location.pathname === '/' && !window.location.search && !window.location.hash && wayIn?.type === 'navigate' && !document.referrer.startsWith(window.location.origin);
/** As it was left. Being here writes it down anew. */
const last = localStorage.getItem(KEPT);

/** The place at an address, where there is something to go on with: a list or a text. */
function workAt(href: string) {
  const route = read(router.matchRoutes(router.buildLocation({ href } as Parameters<typeof router.buildLocation>[0])).at(-1));
  return route.page === 'docs' || route.page === 'settings' ? null : route;
}

/** From here on, where somebody is gets written down. */
export function keepPlace(): void {
  router.subscribe('onResolved', ({ toLocation: { pathname } }) => {
    if (!/^\/(?:login|authorize|docs|settings)(?:\/|$)/u.test(pathname)) localStorage.setItem(KEPT, pathname);
  });
}

/** Nothing was ever written in it. */
const isBlank = ({ glimpses }: World, post: Post) => {
  const { opening, picture } = glimpses.seen[bodyId(post, post.lang)] ?? {};
  return post.space === MAIN && !post.live && !post.archivedAt && !post.title && !post.shareImage && !opening && !picture;
};

/** Before the first page is drawn. */
export function openFirst(world: World): void {
  if (!anew) return;
  anew = false;
  const { sync } = world;
  switch (prefs().opens) {
    case 'waiting': return go(to.shelf('waiting'), 'replace');
    case 'new': {
      if (!allows(world, 'write', MAIN)) return;
      // The one that was opened the last time and never written in will do.
      const blank = sync.posts.find((post) => isBlank(world, post));
      return blank ? go(to.post(blank.id), 'replace') : newPost(world);
    }
    case 'last': {
      const route = last && last !== '/' ? workAt(last) : null;
      // It may be gone by now, or not be for whoever is here.
      const there = route && (route.page === 'post' ? sync.posts.some(({ id }) => id === route.id) : route.page === 'tag' ? sync.tags.some(({ id }) => id === route.id) : route.page !== 'posts' || sync.spaces.some(({ id }) => id === route.space));
      if (there) void router.navigate({ href: last!, replace: true });
    }
  }
}
