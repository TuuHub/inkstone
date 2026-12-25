// Where in the app this is, kept in the address so that back, reload and a
// shared link all work. Every address the app has is here, and `to` is the only
// way to write one down: a page that is not there cannot be linked to.

import { createRootRoute, createRoute, createRouter, Link as RouterLink, linkOptions, useLocation, useMatches, type LinkOptions } from '@tanstack/react-router';
import * as React from 'react';

import { MAIN, type Post } from '#core/shared/model.ts';
import { spoken } from '#core/shared/words.ts';
import { passes, passing, readied, stepped, type Way } from './pass.ts';

/** The parts the list of posts comes in, each at an address of its own. */
export const SHELVES = ['all', 'waiting', 'drafts', 'deferred', 'published', 'pages', 'unlisted', 'archived'] as const;
export type Shelf = (typeof SHELVES)[number];
export const SECTIONS = ['account', 'look', 'write', 'keys', 'remind', 'site', 'blocks', 'speech', 'team', 'data'] as const;
export type Section = (typeof SECTIONS)[number];
/** Pages that went into another one: their addresses still work. */
const MOVED: Partial<Record<string, Section>> = {
  languages: 'write', features: 'site', authors: 'site', sites: 'site', people: 'team', agents: 'team', storage: 'data', transfer: 'data', import: 'data', export: 'data',
};

// --- The addresses ----------------------------------------------------------------

export const root = createRootRoute();
const getParentRoute = () => root;

/** What is not one of them is all of them, and is not written out. */
const shelfFrom = ({ shelf }: { shelf?: string }): { shelf: Shelf } => ({ shelf: SHELVES.find((known) => known === shelf) ?? 'all' });
const shelfTo = ({ shelf }: { shelf: Shelf }) => ({ shelf: shelf === 'all' ? undefined : shelf });

export const pages = {
  /** The first site has the short addresses. */
  posts: createRoute({ getParentRoute, path: '/{-$shelf}', params: { parse: shelfFrom, stringify: shelfTo } }),
  space: createRoute({
    getParentRoute, path: '/s/$space/{-$shelf}',
    params: { parse: ({ space, shelf }) => ({ space, ...shelfFrom({ shelf }) }), stringify: ({ space, shelf }) => ({ space, ...shelfTo({ shelf }) }) },
  }),
  /** Every space at once. */
  spaces: createRoute({ getParentRoute, path: '/spaces' }),
  post: createRoute({ getParentRoute, path: '/p/$id/{-$lang}', beforeLoad: ({ params: { id, lang } }) => readied(id, lang) }),
  tags: createRoute({ getParentRoute, path: '/tags' }),
  tag: createRoute({ getParentRoute, path: '/tags/$id' }),
  templates: createRoute({ getParentRoute, path: '/templates' }),
  trash: createRoute({ getParentRoute, path: '/trash' }),
  docs: createRoute({ getParentRoute, path: '/docs/{-$doc}', params: { parse: ({ doc }) => ({ doc: doc ?? 'start' }), stringify: ({ doc }) => ({ doc }) } }),
  /** The same in one language, whatever the browser's is. */
  told: createRoute({ getParentRoute, path: '/docs/$tongue/$doc' }),
  settings: createRoute({
    getParentRoute, path: '/settings/{-$section}/{-$item}',
    params: {
      parse: ({ section, item }): { section: Section | null; item?: string } => ({ section: section === undefined ? null : SECTIONS.find((known) => known === section) ?? MOVED[section] ?? 'look', item }),
      stringify: ({ section, item }) => ({ section: section ?? undefined, item }),
    },
  }),
  /** Where a link to sign in leads, with the code behind the `#`. */
  login: createRoute({ getParentRoute, path: '/login' }),
  /** Where an app sends somebody that wants in. */
  authorize: createRoute({ getParentRoute, path: '/authorize' }),
};

export const router = createRouter({
  routeTree: root.addChildren(pages),
  scrollRestoration: true,
  // Another page begins at its top, though it scrolls in the same box. A text and the manual know where they were.
  scrollToTopSelectors: ['.sheet:not(:has(.doc-page)) > .scroll'],
  defaultViewTransition: passes,
  // The manual looks for the place in a page itself, once the page is there.
  defaultHashScrollIntoView: false,
  // Nothing here stands behind a `?`. What an app that wants in has there is its own, to the letter.
  parseSearch: (text) => (text ? { text } : {}),
  stringifySearch: ({ text }) => text ?? '',
});
// Before the router itself hears of it. Outside a browser it has none.
if (typeof document !== 'undefined') router.history.subscribe(({ action }) => stepped(action.type));
declare module '@tanstack/react-router' { interface Register { router: typeof router } }
// Safari on a phone shows the page before under a finger that swipes back, but a blank one where the router alone
// says how far down it was. Both know, and say the same. The router takes it back when a page is shown again.
if (globalThis.CSS?.supports('-webkit-touch-callout', 'none')) {
  const share = () => { history.scrollRestoration = 'auto'; };
  share();
  window.addEventListener('pageshow', share);
}

/** A place in the app, for a link to lead to. */
export type Place = LinkOptions;
export const to = {
  shelf: (shelf: Shelf = 'all', space: string = MAIN): Place => (space === MAIN
    ? linkOptions({ to: '/{-$shelf}', params: { shelf } })
    : linkOptions({ to: '/s/$space/{-$shelf}', params: { space, shelf } })),
  spaces: (): Place => linkOptions({ to: '/spaces' }),
  post: (id: string): Place => linkOptions({ to: '/p/$id/{-$lang}', params: { id } }),
  /** In one of its languages. The one it began in is not written out. */
  text: ({ id, lang: own }: Pick<Post, 'id' | 'lang'>, lang: string): Place => linkOptions({ to: '/p/$id/{-$lang}', params: { id, lang: lang === own ? undefined : lang } }),
  tags: (): Place => linkOptions({ to: '/tags' }),
  tag: (id: string): Place => linkOptions({ to: '/tags/$id', params: { id } }),
  /** What is kept to be used again: templates, and snippets among them. */
  templates: (): Place => linkOptions({ to: '/templates' }),
  trash: (): Place => linkOptions({ to: '/trash' }),
  /** `part`: a heading there. */
  doc: (doc = 'start', part = ''): Place => (spoken
    ? linkOptions({ to: '/docs/$tongue/$doc', params: { tongue: spoken, doc }, hash: part })
    : linkOptions({ to: '/docs/{-$doc}', params: { doc }, hash: part })),
  /** Without a section all of them, which on a phone is a page of its own. `item`: one of what is listed there. */
  settings: (section: Section | null = null, item?: string): Place => linkOptions({ to: '/settings/{-$section}/{-$item}', params: { section, item } }),
};

/** What to put where only a whole address will do, as in a new tab. */
export const addressOf = (place: Place): string => router.buildLocation(place).href;
/** `way`: how the page comes on a phone, where it is not one further in. */
export const go = (place: Place, how: 'push' | 'replace' = 'push', way?: Way): void => { if (way) passing(way); void router.navigate({ ...place, replace: how === 'replace' }); };

/** A link that does not reload, and still opens in a new tab when asked to. The one that leads here says so. */
export const Link = ({ to: place, ...rest }: { to: Place } & React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
  React.createElement(RouterLink, { ...rest, ...place, activeOptions: { exact: true }, activeProps: {} } as React.ComponentProps<typeof RouterLink>);

// --- Where it is now --------------------------------------------------------------

export type Route =
  | { page: 'posts'; space: string; shelf: Shelf }
  | { page: 'post'; id: string; lang: string | null }
  | { page: 'spaces' }
  | { page: 'tags' }
  | { page: 'tag'; id: string }
  | { page: 'templates' }
  | { page: 'trash' }
  | { page: 'docs'; doc: string }
  | { page: 'settings'; section: Section | null; item?: string };

type Match = ReturnType<typeof router.matchRoutes>[number];
/** Somewhere is always open: the list, where nothing else is. */
export function read(match: Match | undefined): Route {
  switch (match?.routeId) {
    case '/s/$space/{-$shelf}': return { page: 'posts', ...match.params };
    case '/p/$id/{-$lang}': return { page: 'post', id: match.params.id, lang: match.params.lang ?? null };
    case '/spaces': return { page: 'spaces' };
    case '/tags': return { page: 'tags' };
    case '/tags/$id': return { page: 'tag', ...match.params };
    case '/templates': return { page: 'templates' };
    case '/trash': return { page: 'trash' };
    case '/docs/{-$doc}': return { page: 'docs', ...match.params };
    case '/docs/$tongue/$doc': return { page: 'docs', doc: match.params.doc };
    case '/settings/{-$section}/{-$item}': return { page: 'settings', ...match.params };
    case '/{-$shelf}': return { page: 'posts', space: MAIN, ...match.params };
    default: return { page: 'posts', space: MAIN, shelf: 'all' };
  }
}
export function useRoute(): Route {
  const match = useMatches({ select: (matches) => matches.at(-1) });
  return React.useMemo(() => read(match), [match]);
}
/** The post that is open, for what is not on the page itself. */
export const openPost = (): string | null => { const route = read(router.state.matches.at(-1)); return route.page === 'post' ? route.id : null; };
/** The post a demo begins with, once somebody is in. */
let shownFirst: string | undefined;
export const showFirst = (post: string | undefined): void => { shownFirst = post; };
export const isShownFirst = (post: string | null): boolean => post !== null && post === shownFirst;
/** The place on a page, for one that is long enough to have any. */
export const useHash = (): string => useLocation({ select: ({ hash }) => hash });

/** Where the settings and the manual were opened from. */
const before = { settings: '/', docs: '/' };
/** The address that was at each step into the app, so that a way back is a step back where it can be, as far down as it was. Kept for the tab, over a reload. */
const TRAIL = 'trail';
const trail: Record<number, string> = readTrail();
function readTrail(): Record<number, string> {
  try { return JSON.parse(globalThis.sessionStorage?.getItem(TRAIL) ?? '{}') as Record<number, string>; } catch { return {}; }
}
/** How many steps into the app this is. A place that took the place of another is no step. */
export const stepsIn = (): number => router.history.location.state.__TSR_index;
const behind = (): string | undefined => trail[stepsIn() - 1];
const isList = (path: string) => !/^\/(p|docs|settings|login|authorize)(\/|$)/u.test(path);
router.subscribe('onBeforeNavigate', ({ fromLocation }) => {
  // The first one is told too, with nothing before it.
  if (!fromLocation) return;
  const from = fromLocation.pathname;
  trail[fromLocation.state.__TSR_index] = from;
  sessionStorage.setItem(TRAIL, JSON.stringify(trail));
  if (from.startsWith('/docs')) return;
  before.docs = from;
  if (!from.startsWith('/settings')) before.settings = from;
});
/**
 * What just happened is told on the page that comes, and not for a moment on the one that goes, where it stands elsewhere:
 * see `[data-goes]` in styles.css. If no page comes, it is told all the same.
 */
export function tellThere(): void {
  const { dataset } = document.documentElement;
  dataset.goes = '';
  const come = () => { stop(); window.clearTimeout(late); delete dataset.goes; };
  const stop = router.subscribe('onResolved', come);
  const late = window.setTimeout(come, 1000);
}
/** Back to where this was opened from. For a post that is any list, not only the one it is in. */
export const leaveTo = (place: Place): void => {
  const last = behind();
  const path = router.buildLocation(place).pathname;
  if (last !== undefined && (last === path || (isList(path) && isList(last)))) router.history.back(); else go(place, 'push', 'out');
};
export const leaveSettings = (): void => { if (behind()?.match(/^\/(?!settings|docs)/u)) router.history.back(); else { passing('out'); void router.navigate({ href: before.settings }); } };
export const leaveDocs = () => { passing('out'); void router.navigate({ href: before.docs }); };
