// Where things are kept: the sites that posts come out on, and the spaces for
// notes that never do. The sidebar draws one group for each.

import * as React from 'react';

import { below, MAIN, type Post, type Space } from '../shared/model.ts';
import { freeName, nameTaken } from '../shared/spaces.ts';
import { t } from '../shared/words.ts';
import { Icon } from './icons.tsx';
import { useSpaces as useAll, type World } from './library.tsx';
import { roomName } from './Reach.tsx';
import type { Shelf } from './route.ts';
import { say } from './ui/ui.tsx';

const inOrder = (spaces: readonly Space[]) => spaces.toSorted((a, b) => Number(b.id === MAIN) - Number(a.id === MAIN) || a.order - b.order || a.createdAt.localeCompare(b.createdAt));
export const useSpaces = (): Space[] => { const spaces = useAll(); return React.useMemo(() => inOrder(spaces), [spaces]); };
export const spacesOf = ({ sync }: World): Space[] => inOrder(sync.spaces);

/** One nobody named goes by what it is for. */
export { roomName as spaceName };
export const SpaceIcon = ({ space }: { space: Pick<Space, 'icon' | 'kind'> }) =>
  (space.icon ? <span className="emoji" aria-hidden="true">{space.icon}</span> : <Icon name={space.kind === 'site' ? 'posts' : 'book'} />);

export const isNote = ({ sync }: World, post: Post): boolean => sync.spaces.find((space) => space.id === post.space)?.kind === 'notes';

/** What stands under a space's name, in this order. */
export const shelvesOf = (kind: Space['kind']): Exclude<Shelf, 'all'>[] => (kind === 'site' ? ['waiting', 'drafts', 'published', 'unlisted', 'archived'] : ['archived']);

/** The notes right under another, or at the top of a space, as they are ordered. */
export const notesIn = (posts: readonly Post[], space: string, under = ''): Post[] =>
  posts.filter((post) => post.space === space && post.under === under && !post.archivedAt).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));

/** The place after everything that is there. */
export const lastIn = ({ sync }: World, space: string, under = ''): number => (notesIn(sync.posts, space, under).at(-1)?.order ?? 0) + 1;

/** `✍️ Name` is a name and the mark in front of it. */
export function readName(text: string): { name: string; icon: string } {
  const [first = ''] = Array.from(new Intl.Segmenter().segment(text.trim()), ({ segment }) => segment);
  const icon = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first) ? first : '';
  return { icon, name: text.trim().slice(icon.length).trim() };
}

/** A new one, last of all, by a name that is still free. */
export function openSpace({ sync }: World, kind: Space['kind']): string {
  return sync.createSpace({ kind, name: freeName(kind === 'site' ? t('Site@kind') : t('Notes'), sync.spaces), order: Math.max(0, ...sync.spaces.map(({ order }) => order)) + 1 });
}

/** What is wrong with a name, if anything is. */
export const nameTrouble = ({ sync }: World, space: Space, name: string): string | null => (nameTaken({ ...space, name }, sync.spaces) ? t('Another space has this name') : null);

export type Where = 'before' | 'in' | 'after';

/** Puts one beside another note or under it. Those around it are numbered anew. */
export function place(world: World, id: string, target: Post, where: Where): void {
  const { sync } = world;
  const post = sync.posts.find((other) => other.id === id);
  if (!post || !mayGo(world, post, target)) return;
  const under = where === 'in' ? target.id : target.under;
  const row = notesIn(sync.posts, target.space, under).filter((other) => other.id !== id);
  row.splice(where === 'in' ? row.length : row.findIndex((other) => other.id === target.id) + (where === 'after' ? 1 : 0), 0, post);
  row.forEach((other, index) => {
    if (other.id === id) sync.update('post', id, { ...(post.space === target.space ? {} : { space: target.space }), under, order: index + 1 });
    else if (other.order !== index + 1) sync.update('post', other.id, { order: index + 1 });
  });
}

function mayGo({ sync }: World, post: Post, target?: Post): boolean {
  if (target && (post.id === target.id || below(sync.posts, post.id).some((other) => other.id === target.id))) return false;
  if (post.live) say(t('Unpublish first'), { bad: true });
  return !post.live;
}

/** Into another space, last there. */
export function moveTo(world: World, post: Post, space: Space): void {
  const { sync } = world;
  if (post.space === space.id && !post.under) return;
  if (!mayGo(world, post)) return;
  const { space: from, under, order } = post;
  const alone = !below(sync.posts, post.id).length;
  sync.update('post', post.id, { space: space.id, under: '', order: lastIn(world, space.id) });
  // What lay under it may have been left behind, and one step back would not bring that together again.
  say(t('Moved to {name}', { name: roomName(space) }), alone ? { action: { label: t('Undo'), run: () => sync.update('post', post.id, { space: from, under, order }) } } : {});
}

// --- What is folded ---------------------------------------------------------------

const KEY = 'folds';
let folds = new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
const listeners = new Set<() => void>();
/** Those turned from how they begin: a space is open, and a note or a list of posts closed, until somebody says so. */
export const useFolds = () => React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => folds);
export function turn(ids: string[], on?: boolean): void {
  if (!ids.length || (on !== undefined && ids.every((id) => folds.has(id) === on))) return;
  folds = new Set(folds);
  for (const id of ids) if (on ?? !folds.has(id)) folds.add(id); else folds.delete(id);
  localStorage.setItem(KEY, JSON.stringify([...folds]));
  for (const listener of listeners) listener();
}

// --- Dragging ----------------------------------------------------------------------

/** The browser hides what is dragged until it is dropped, so it is kept here. */
let dragged: string | null = null;
export const drag = (event: React.DragEvent, post: Post) => { dragged = post.id; event.dataTransfer.effectAllowed = 'copyMove'; };
export const dragging = () => dragged;
window.addEventListener('dragend', () => { dragged = null; });
window.addEventListener('drop', () => { dragged = null; });
