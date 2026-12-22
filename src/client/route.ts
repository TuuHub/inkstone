// Where in the app this is, kept in the address so that back, reload and a
// shared link all work.

import * as React from 'react';

import { MAIN } from '../shared/model.ts';

/** The parts the list of posts comes in, each at an address of its own. */
export const SHELVES = ['all', 'waiting', 'drafts', 'published', 'unlisted', 'archived'] as const;
export type Shelf = (typeof SHELVES)[number];
export const SECTIONS = ['look', 'account', 'site', 'authors', 'people', 'blocks', 'sites', 'agents', 'storage', 'transfer'] as const;
export type Section = (typeof SECTIONS)[number];
/** Pages that went into another one: their addresses still work. */
const MOVED: Partial<Record<string, Section>> = { languages: 'site', features: 'site', import: 'transfer', export: 'transfer' };

export type Route =
  | { page: 'posts'; space: string; shelf: Shelf }
  | { page: 'post'; id: string; lang: string | null }
  | { page: 'tags' }
  | { page: 'tag'; id: string }
  | { page: 'docs'; doc: string }
  | { page: 'settings'; section: Section; /** One of what is listed there. */ item?: string };

/** The first site has the short addresses. */
export const shelfPath = (shelf: Shelf, space: string = MAIN) => `${space === MAIN ? '' : `/s/${space}`}${shelf === 'all' ? '' : `/${shelf}`}` || '/';

export function readRoute(path: string): Route {
  const [first, second, third] = path.split('/').filter(Boolean);
  if (first === 'p' && second) return { page: 'post', id: second, lang: third ?? null };
  if (first === 'tags') return second ? { page: 'tag', id: second } : { page: 'tags' };
  if (first === 'docs') return { page: 'docs', doc: second ?? 'start' };
  if (first === 'settings') return { page: 'settings', section: SECTIONS.find((section) => section === second) ?? MOVED[second ?? ''] ?? 'look', item: third };
  const [space, shelf] = first === 's' && second ? [second, third] : [MAIN, first];
  return { page: 'posts', space, shelf: SHELVES.find((other) => other === shelf) ?? 'all' };
}

const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
window.addEventListener('popstate', tell);

/** Where the settings and the manual were opened from. */
const before = { settings: '/', docs: '/' };
export const leaveSettings = () => go(before.settings);
export const leaveDocs = () => go(before.docs);

export function go(path: string, how: 'push' | 'replace' = 'push'): void {
  const { pathname, hash } = window.location;
  if (path === pathname + hash) return;
  if (!pathname.startsWith('/docs')) {
    before.docs = pathname;
    if (!pathname.startsWith('/settings')) before.settings = pathname;
  }
  window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', path);
  tell();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
/** The place on a page, for one that is long enough to have any. */
export const useHash = (): string => React.useSyncExternalStore(subscribe, () => { try { return decodeURIComponent(window.location.hash.slice(1)); } catch { return ''; } });

export function useRoute(): Route {
  const path = React.useSyncExternalStore(
    subscribe,
    () => window.location.pathname,
  );
  return React.useMemo(() => readRoute(path), [path]);
}

/** A link that does not reload, and still opens in a new tab when asked to. */
export function Link({ to, ...rest }: { to: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return React.createElement('a', {
    ...rest,
    href: to,
    onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
      rest.onClick?.(event);
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      go(to);
    },
  });
}
