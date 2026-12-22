import * as React from 'react';

export type Theme = 'system' | 'light' | 'dark';
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme as Theme | undefined) ?? 'system';

export function setTheme(theme: Theme): void {
  if (theme === 'system') {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem('theme');
  } else {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }
  for (const listener of listeners) listener();
}
export const useTheme = () => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, read);

/** A choice about this screen, remembered on it. */
export function useKept(name: string, start: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = React.useState(() => {
    const kept = localStorage.getItem(name);
    return kept === null ? start : kept === '1';
  });
  return [value, (next) => { localStorage.setItem(name, next ? '1' : '0'); setValue(next); }];
}

/** One of a few, remembered the same way. */
export function useKeptOne<One extends string>(name: string, all: readonly One[], start: One): [One, (value: One) => void] {
  const [value, setValue] = React.useState(() => {
    const kept = localStorage.getItem(name) as One | null;
    return kept !== null && all.includes(kept) ? kept : start;
  });
  return [value, (next) => { localStorage.setItem(name, next); setValue(next); }];
}

const system = matchMedia('(prefers-color-scheme: dark)');
export const isDark = (): boolean => (read() === 'system' ? system.matches : read() === 'dark');
export function onDark(listener: () => void): () => void {
  listeners.add(listener);
  system.addEventListener('change', listener);
  return () => { listeners.delete(listener); system.removeEventListener('change', listener); };
}
