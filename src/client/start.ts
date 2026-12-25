// What is there when Inkstone is opened anew: by its first address, and not by
// a link into it, a reload or a step back.

import { bodyId, langsOf, MAIN, type Post } from '#core/shared/model.ts';
import { tongue } from '#core/shared/words.ts';
import { newPost } from './actions.ts';
import { allows, type World } from './library.tsx';
import { prefs } from './prefs.ts';
import { go, knowGone, routeAt, router, showFirst, to, type Route } from './route.ts';
import type { Sync } from './sync/sync.ts';
import { beginsAs, untouched } from './templates.ts';

const KEPT = 'last';
const wayIn = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
let anew = window.location.pathname === '/' && !window.location.search && !window.location.hash && wayIn?.type === 'navigate' && !document.referrer.startsWith(window.location.origin);
/** As it was left. Being here writes it down anew. */
const last = localStorage.getItem(KEPT);

/** The place at an address, where there is something to go on with: a list or a text. */
function workAt(href: string) {
  const route = routeAt(href);
  return route.page === 'docs' || route.page === 'settings' ? null : route;
}

/** From here on, where somebody is gets written down. */
export function keepPlace(): void {
  router.subscribe('onResolved', ({ toLocation: { pathname } }) => {
    if (!/^\/(?:login|authorize|docs|settings)(?:\/|$)/u.test(pathname)) localStorage.setItem(KEPT, pathname);
  });
}

/** It may have been deleted, or not be for whoever is here. */
const isThere = ({ sync }: World, route: Route): boolean => (
  route.page === 'post' ? sync.posts.some(({ id }) => id === route.id)
    : route.page === 'tag' ? sync.tags.some(({ id }) => id === route.id)
      : route.page !== 'posts' || route.space === MAIN || sync.spaces.some(({ id }) => id === route.space));

/** Nothing was ever written in it. */
const isBlank = ({ glimpses }: World, post: Post) => {
  const { opening, picture } = glimpses.seen[bodyId(post, post.lang)] ?? {};
  return post.space === MAIN && !post.keptAs && !post.live && !post.archivedAt && !post.title && !post.shareImage && !opening && !picture;
};

/** The server has answered, or cannot be reached. */
const heard = (sync: Sync) => new Promise<void>((resolve) => {
  if (sync.status !== 'starting') return resolve();
  const stop = sync.subscribe(() => { if (sync.status !== 'starting') { stop(); resolve(); } });
});

/** Before the first page is drawn. `entered`: they have just come in through the door. */
export async function openFirst(world: World, entered: boolean): Promise<void> {
  const { sync } = world;
  // Until the server has said what there is, nothing is known to be gone.
  knowGone((route) => sync.status !== 'starting' && !isThere(world, route));
  showFirst(world.library.demo?.first);
  const shown = entered && window.location.pathname === '/' ? world.library.demo?.first : undefined;
  // This browser has nothing of the library yet.
  if (shown) await heard(sync);
  const first = shown && sync.posts.find(({ id }) => id === shown);
  if (first) {
    anew = false;
    return go(to.text(first, langsOf(first).includes(tongue) ? tongue : first.lang), 'replace');
  }
  if (!anew) return;
  anew = false;
  switch (prefs().opens) {
    case 'spaces': return go(to.spaces(), 'replace');
    case 'waiting': return go(to.shelf('waiting'), 'replace');
    case 'new': {
      if (!allows(world, 'write', MAIN)) return;
      // The one that was opened the last time and never written in will do.
      const begins = beginsAs(world, MAIN);
      const blank = begins ? await untouched(world, begins) : sync.posts.find((post) => isBlank(world, post));
      if (blank) go(to.post(blank.id), 'replace'); else newPost(world);
      return;
    }
    case 'last': {
      const route = last && last !== '/' ? workAt(last) : null;
      if (route && isThere(world, route)) void router.navigate({ href: last!, replace: true });
    }
  }
}
