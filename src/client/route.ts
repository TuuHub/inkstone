// Where in the app this is, kept in the address so that back, reload and a
// shared link all work.

import * as React from 'react';

export type Route =
  | { page: 'posts' }
  | { page: 'post'; id: string; lang: string | null }
  | { page: 'tags' }
  | { page: 'settings' };

export function readRoute(path: string): Route {
  const [first, second, third] = path.split('/').filter(Boolean);
  if (first === 'p' && second) return { page: 'post', id: second, lang: third ?? null };
  if (first === 'tags') return { page: 'tags' };
  if (first === 'settings') return { page: 'settings' };
  return { page: 'posts' };
}

const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
window.addEventListener('popstate', tell);

export function go(path: string, how: 'push' | 'replace' = 'push'): void {
  if (path === window.location.pathname) return;
  window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', path);
  tell();
}

export function useRoute(): Route {
  const path = React.useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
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
