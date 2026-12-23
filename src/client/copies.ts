// A page of the manual that its reader wrote in. It is theirs alone: it lies in
// this browser, one for each page and language, and no server hears of it.

import * as React from 'react';

import { tongue } from '#core/shared/words.ts';

export interface Copy { title: string; /** The text, as the editor holds it. */ text: object }

const keyOf = (doc: string) => `doc:${tongue}:${doc}`;
const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

export function copyOf(doc: string): Copy | null {
  try {
    const copy = JSON.parse(localStorage.getItem(keyOf(doc)) ?? 'null') as Partial<Copy> | null;
    return typeof copy?.title === 'string' && copy.text ? copy as Copy : null;
  } catch { return null; }
}
/** Says whether the browser took it. */
export function keepCopy(doc: string, copy: Copy | null): boolean {
  try {
    if (copy) localStorage.setItem(keyOf(doc), JSON.stringify(copy));
    else localStorage.removeItem(keyOf(doc));
  } catch { return false; }
  tell();
  return true;
}

const turns = new Map<string, number>();
export const turnOf = (doc: string): number => turns.get(doc) ?? 0;
/** Puts another in the place of what is being written. An editor that is open on the one before does not keep it any more. */
export function swapCopy(doc: string, copy: Copy | null): void {
  turns.set(doc, turnOf(doc) + 1);
  keepCopy(doc, copy);
  tell();
}
export const useTurn = (doc: string): number => React.useSyncExternalStore(subscribe, () => turnOf(doc));
export const useHasCopy = (doc: string): boolean => React.useSyncExternalStore(
  subscribe,
  () => { try { return localStorage.getItem(keyOf(doc)) !== null; } catch { return false; } },
);
