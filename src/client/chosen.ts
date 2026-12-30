// Several posts at once, chosen in the sidebar or in a list, for something that
// is to be done with all of them. ⇧ takes all from one row to another, ⌘⇧ one
// more or one less, as does its key.

import * as React from 'react';

/** `base`: what was chosen one by one, before `from`, the row that a row of them is counted from. */
interface Chosen { ids: string[]; base: string[]; from: { id: string; row: HTMLElement | null } }

let now: Chosen | null = null;
const listeners = new Set<() => void>();
const set = (next: Chosen | null) => { now = next?.ids.length ? next : null; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const NONE: string[] = [];

export const chosenIds = (): string[] => now?.ids ?? NONE;
export const isChosen = (id: string): boolean => chosenIds().includes(id);
export const useChosenIds = () => React.useSyncExternalStore(subscribe, chosenIds);
/** Only the rows that change are drawn anew, however long the list is. */
export const useIsChosen = (id: string) => React.useSyncExternalStore(subscribe, () => isChosen(id));

/** How many there are, for one of them. */
export const useChosenWith = (id: string) => React.useSyncExternalStore(subscribe, () => (isChosen(id) ? chosenIds().length : 0));

/** Says whether there was anything to let go of. */
export function chooseNone(): boolean {
  if (!now) return false;
  set(null);
  return true;
}

/** Each once, in the order they lie in. What lies elsewhere comes first. */
export function lyingIn(rows: string[], ids: string[]): string[] {
  const at = new Map([...rows.entries()].toReversed().map(([index, id]) => [id, index]));
  return [...new Set(ids)].map((id) => ({ id, at: at.get(id) ?? -1 })).toSorted((a, b) => a.at - b.at).map(({ id }) => id);
}

const listOf = (row: HTMLElement) => row.closest('.side, .sheet');
/** Without those of a part that is closing. */
const rowsIn = (list: Element) => [...list.querySelectorAll<HTMLElement>('[data-post]')].filter((row) => !row.parentElement!.closest('.side [inert], .sheet [inert]'));
const idOf = (row: HTMLElement) => row.dataset.post!;

/** This one more, or this one less. */
export function chooseOne(row: HTMLElement): void {
  const id = idOf(row);
  const has = chosenIds();
  const ids = has.includes(id) ? has.filter((other) => other !== id) : lyingIn(rowsIn(listOf(row)!).map(idOf), [...has, id]);
  set({ ids, base: ids, from: { id, row } });
}

/** All from where it was begun to here. In the sidebar, where nothing was begun, from the post that is open, if that lies in the same space. */
export function chooseTo(row: HTMLElement): void {
  const list = listOf(row)!;
  const rows = rowsIn(list);
  const begun = now && (rows.find((other) => other === now!.from.row) ?? rows.find((other) => idOf(other) === now!.from.id));
  const open = now ? undefined : rows.find((other) => other.querySelector('a[aria-current="page"]') && other.closest('.side-group') === row.closest('.side-group'));
  const from = begun ?? open ?? row;
  const [a, b] = [rows.indexOf(from), rows.indexOf(row)].toSorted((one, other) => one - other);
  const base = now ? begun ? now.base : now.ids : NONE;
  set({ ids: lyingIn(rows.map(idOf), [...base, ...rows.slice(a, b! + 1).map(idOf)]), base, from: { id: idOf(from), row: from } });
}

/** The whole list that is open. False where there is none. */
export function chooseAll(): boolean {
  const list = document.querySelector('.sheet .entries');
  const rows = list ? rowsIn(list) : [];
  if (!rows.length) return false;
  const ids = lyingIn(rows.map(idOf), rows.map(idOf));
  set({ ids, base: ids, from: { id: ids[0]!, row: rows[0]! } });
  return true;
}

/** The row beside this one, for ⇧ with an arrow. */
export function rowBeside(row: HTMLElement, by: 1 | -1): HTMLElement | undefined {
  const rows = rowsIn(listOf(row)!);
  return rows[rows.indexOf(row) + by];
}

/** Where this one lies: under the pointer or the focus, if it lies in more than one place. */
export function rowOf(id: string): HTMLElement | undefined {
  const rows = [...document.querySelectorAll<HTMLElement>(`[data-post="${CSS.escape(id)}"]`)];
  return rows.find((row) => row.matches('[data-opened], :hover')) ?? rows.find((row) => row.contains(document.activeElement)) ?? rows[0];
}
