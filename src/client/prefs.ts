// How whoever is here likes it. The server has it, so that every screen of
// theirs is the same; a copy lies in this browser, for the first paint and for
// changes made without a network.

import * as React from 'react';

import { MOST_FOLDS, MOST_RECENT, NEW_PREFS, readPrefs, type Prefs } from '#core/shared/prefs.ts';
import { api, Refused } from './api.ts';
import { KIND, told } from './screen.ts';

const KEPT = 'prefs';
const UNSENT = 'prefs-unsent';
const read = (name: string): Record<string, unknown> => {
  try { return JSON.parse(localStorage.getItem(name) ?? '{}') as Record<string, unknown>; } catch { return {}; }
};

let theirs: Prefs = readPrefs(read(KEPT));
/** What the server has not said yes to yet. */
let unsent: Partial<Prefs> = read(UNSENT);
let now: Prefs = { ...theirs, ...unsent };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

function settle(): void {
  now = { ...theirs, ...unsent };
  localStorage.setItem(KEPT, JSON.stringify(theirs));
  if (Object.keys(unsent).length) localStorage.setItem(UNSENT, JSON.stringify(unsent));
  else localStorage.removeItem(UNSENT);
  for (const listener of listeners) listener();
}

let sending = false;
let timer = 0;
async function send(): Promise<void> {
  if (sending || !Object.keys(unsent).length) return;
  sending = true;
  const going = unsent;
  const done = await api.savePrefs(going).then(() => true, (error: unknown) => error instanceof Refused && error.status < 500 && error.status !== 401);
  sending = false;
  // Without a network it waits for the server to be there again.
  if (!done) return;
  theirs = { ...theirs, ...going };
  // One may have been changed again in the meantime.
  unsent = Object.fromEntries(Object.entries(unsent).filter(([name, value]) => going[name as keyof Prefs] !== value));
  settle();
  void send();
}

/** Seen at once, and sent once a hand on a slider has come to rest. */
export function prefer(set: Partial<Prefs>): void {
  unsent = { ...unsent, ...set };
  settle();
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), 300);
}

/** The server has said how it is there. */
export function hearPrefs(prefs: Prefs): void {
  theirs = readPrefs(prefs);
  settle();
  if (!sending) void send();
}

/** Somebody else may come in here next. */
export function forgetPrefs(): void {
  window.clearTimeout(timer);
  for (const name of [KEPT, UNSENT]) localStorage.removeItem(name);
  theirs = now = NEW_PREFS;
  unsent = {};
}

export const prefs = (): Prefs => now;
export const usePrefs = (): Prefs => React.useSyncExternalStore(subscribe, prefs);

// --- What is folded ---

/** Whether it was turned from how it begins. Each row asks for itself, so that only what changes is drawn again. */
export const useTurned = (id: string): boolean => React.useSyncExternalStore(subscribe, () => now.folds.includes(id));
export function turn(ids: string[], on?: boolean): void {
  const { folds } = now;
  const other = ids.filter((id) => on !== folds.includes(id));
  if (other.length) prefer({ folds: [...folds.filter((id) => !other.includes(id)), ...other.filter((id) => !folds.includes(id))].slice(-MOST_FOLDS) });
}

// --- What was put into a text last ---

export function used(id: string): void {
  if (now.recent[0] !== id) prefer({ recent: [id, ...now.recent.filter((other) => other !== id)].slice(0, MOST_RECENT) });
}

/** What a new block of code begins as: in the language that was chosen last. */
export const asLast = (): { language: string } | undefined => (now.code ? { language: now.code } : undefined);

// --- What is chosen for this kind of screen ---

export const setTextSize = (size: number): void => { if (KIND === 'touch') told('text', String(size)); else prefer({ size }); };
export const setTools = (on: boolean): void => { if (KIND === 'touch') told('tools', on ? 'on' : 'off'); else prefer({ tools: on }); };
