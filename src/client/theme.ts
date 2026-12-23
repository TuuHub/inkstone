import * as React from 'react';

import { told } from './screen.ts';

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
  told('theme', theme);
  for (const listener of listeners) listener();
}
export const useTheme = () => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, read);

/** How large the interface is written on this screen: a phone in the hand and a wall are not the same. */
export type Scale = 'small' | 'regular' | 'large';
const scale = (): Scale => (document.documentElement.dataset.scale as Scale | undefined) ?? 'regular';
export function setScale(next: Scale): void {
  if (next === 'regular') {
    delete document.documentElement.dataset.scale;
    localStorage.removeItem('scale');
  } else {
    document.documentElement.dataset.scale = next;
    localStorage.setItem('scale', next);
  }
  told('scale', next);
  for (const listener of listeners) listener();
}
export const useScale = () => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, scale);

/** A choice about this screen, remembered on it. */
export function useKeptAs<Of extends string>(name: string, start: Of, of: readonly Of[]): [Of, (value: Of) => void] {
  const [value, setValue] = React.useState(() => of.find((one) => one === localStorage.getItem(name)) ?? start);
  return [value, (next) => { localStorage.setItem(name, next); told(name, next); setValue(next); }];
}
export function useKept(name: string, start: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = useKeptAs(name, start ? '1' : '0', ['1', '0']);
  return [value === '1', (next) => setValue(next ? '1' : '0')];
}

const system = matchMedia('(prefers-color-scheme: dark)');
export const isDark = (): boolean => (read() === 'system' ? system.matches : read() === 'dark');
export function onDark(listener: () => void): () => void {
  listeners.add(listener);
  system.addEventListener('change', listener);
  return () => { listeners.delete(listener); system.removeEventListener('change', listener); };
}
