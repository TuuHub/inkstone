// Where things are kept. Some of it goes out to a site and some stays, some is
// sorted by date and some by hand. The sidebar draws one group for each space.

import * as React from 'react';

import { below, hasSteps, isByHand, isLent, MAIN, notesIn, type Post, type Space } from '#core/shared/model.ts';
import { seesPost, seesSpace } from '#core/shared/may.ts';
import { freeName, nameTaken } from '#core/shared/spaces.ts';
import { listed, t, titled } from '#core/shared/words.ts';
import { answers, ask } from './answers.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { allows, titleOf, useSpaces as useAll, type World } from './library.tsx';
import { roomName } from './Reach.tsx';
import type { Shelf } from './route.ts';
import { sure } from '#ui/Over.tsx';
import { say } from './ui/ui.tsx';

/** The first site is ahead of the others until somebody puts it elsewhere. */
const inOrder = (spaces: readonly Space[]) => spaces.toSorted((a, b) => Number(isLent(a.id)) - Number(isLent(b.id)) || a.order - b.order || Number(b.id === MAIN) - Number(a.id === MAIN) || a.createdAt.localeCompare(b.createdAt));
export const useSpaces = (): Space[] => { const spaces = useAll(); return React.useMemo(() => inOrder(spaces), [spaces]); };
export const spacesOf = ({ sync }: World): Space[] => inOrder(sync.spaces);
/** Those something can be put into. */
export const openTo = (world: World): Space[] => spacesOf(world).filter(({ id }) => allows(world, 'write', id));

/** One nobody named goes by what it is for. */
export { roomName as spaceName };
type Manner = Pick<Space, 'kind' | 'sort' | 'steps'>;
/** Without an emoji of its own, one is marked by what it is like. */
const markOf = (space: Manner): IconName => (space.kind === 'site' ? isByHand(space) ? 'bullet' : 'posts' : !isByHand(space) ? 'calendar' : hasSteps(space) ? 'book' : 'note');
export const SpaceIcon = ({ space }: { space: Manner & Pick<Space, 'icon'> }) =>
  (space.icon ? <span className="emoji" aria-hidden="true">{space.icon}</span> : <Icon name={markOf(space)} />);

/** What a new one can begin as. Nothing remembers it later: it is only the first setting of what can be set anyway. */
export const STARTS: { id: string; name: string; icon: IconName; set: Manner }[] = ([
  ['blog', t('Blog'), { kind: 'site', sort: 'date', steps: true }],
  ['docs', t('Docs'), { kind: 'site', sort: 'hand', steps: true }],
  ['book', t('Book'), { kind: 'notes', sort: 'hand', steps: true }],
  ['notes', t('Notes'), { kind: 'notes', sort: 'hand', steps: false }],
  ['diary', t('Diary'), { kind: 'notes', sort: 'date', steps: false }],
] satisfies [string, string, Manner][]).map(([id, name, set]) => ({ id, name, icon: markOf(set), set }));

export const isNote = ({ sync }: World, post: Post): boolean => Boolean(post.keptAs) || sync.spaces.find((space) => space.id === post.space)?.kind === 'notes';

/** What stands under a space's name, in this order. Where the titles stand there themselves, only what is not among them. */
export const shelvesOf = (space: Manner): Exclude<Shelf, 'all'>[] => (space.kind === 'site' ? isByHand(space) ? ['waiting', 'archived'] : ['waiting', 'drafts', 'deferred', 'published', 'pages', 'unlisted', 'archived'] : ['archived']);

export { notesIn };

/** The place after everything that is there. */
export const lastIn = ({ sync }: World, space: string, under = ''): number => (notesIn(sync.posts, space, under).at(-1)?.order ?? 0) + 1;

/** `✍️ Name` is a name and the mark in front of it. */
export function readName(text: string): { name: string; icon: string } {
  const [first = ''] = Array.from(new Intl.Segmenter().segment(text.trim()), ({ segment }) => segment);
  const icon = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first) ? first : '';
  return { icon, name: text.trim().slice(icon.length).trim() };
}

/** A new one, last of all, by a name that is still free. */
export function openSpace({ sync }: World, name: string, set: Manner): string {
  return sync.createSpace({ ...set, name: freeName(name, sync.spaces), order: Math.max(0, ...sync.spaces.map(({ order }) => order)) + 1 });
}

/** Something that opens over the page for one space. Its menu does that from more than one place. */
export function overSpace(): [open: (id: string | null) => void, useIt: () => Space | undefined] {
  let now: string | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
  return [
    (id) => { now = id; for (const listener of listeners) listener(); },
    () => { const id = React.useSyncExternalStore(subscribe, () => now); return useSpaces().find((space) => space.id === id); },
  ];
}

/** The one whose name is being changed, in the sidebar. */
let named: string | null = null;
const namers = new Set<() => void>();
export const useNamed = () => React.useSyncExternalStore((listener) => { namers.add(listener); return () => namers.delete(listener); }, () => named);
export function nameSpace(id: string | null): void {
  named = id;
  for (const listener of namers) listener();
}

/** What is wrong with a name, if anything is. */
export const nameTrouble = ({ sync }: World, space: Space, name: string): string | null => (nameTaken({ ...space, name }, sync.spaces) ? t('Another space has this name') : null);

export type Where = 'before' | 'in' | 'after';

/** Puts one beside another or under it. Those around it are numbered anew. */
export async function place(world: World, id: string, target: Post, where: Where): Promise<void> {
  const { sync } = world;
  const post = sync.posts.find((other) => other.id === id);
  if (!post || !mayGo(world, post, target.space, target) || !await isMeant(world, post, target.space)) return;
  const under = where === 'in' ? target.id : target.under;
  const row = notesIn(sync.posts, target.space, under).filter((other) => other.id !== id);
  row.splice(where === 'in' ? row.length : row.findIndex((other) => other.id === target.id) + (where === 'after' ? 1 : 0), 0, post);
  const inside = post.space === target.space ? [] : below(sync.posts, id);
  row.forEach((other, index) => {
    if (other.id === id) sync.update('post', id, { ...(post.space === target.space ? {} : { space: target.space }), under, order: index + 1 });
    else if (other.order !== index + 1) sync.update('post', other.id, { order: index + 1 });
  });
  if (inside.length) sync.steps.along(inside.map(standing));
}

/** Puts a space before or after another. */
export function arrange(world: World, id: string, target: string, where: 'before' | 'after'): void {
  const row = spacesOf(world).filter((space) => !isLent(space.id));
  const space = row.find((other) => other.id === id);
  if (!space || id === target) return;
  const next = row.filter((other) => other !== space);
  next.splice(next.findIndex((other) => other.id === target) + (where === 'after' ? 1 : 0), 0, space);
  next.forEach((other, order) => { if (other.order !== order) world.sync.update('space', other.id, { order }); });
}

/** Where one lies that goes along with another. */
const standing = ({ id, space, under, order }: Post) => ({ model: 'post', id, was: { space, under, order } });

/** Those who would come to see it there are named first: nobody shares a diary by dragging it. */
async function isMeant(world: World, post: Post, space: string): Promise<boolean> {
  if (post.space === space || !world.library.owner) return true;
  const people = await answers.fetchQuery(ask.people).catch(() => []);
  const to = world.sync.spaces.find(({ id }) => id === space);
  // What lies under it comes along only to where things lie under one another.
  const moved = [post, ...(to && isByHand(to) ? below(world.sync.posts, post.id) : [])];
  const names = people.filter((person) => seesSpace(person, space) && moved.some((one) => !seesPost(person, one))).map(({ name, email }) => name || email);
  if (!names.length) return true;
  return sure(t('Move to {name}?', { name: to ? roomName(to) : '' }), t('Move'), t('{names} can see {title} there', { names: listed(names), title: titled(titleOf(post)) }), t('Cancel'), 'main');
}

function mayGo(world: World, post: Post, space: string, target?: Post): boolean {
  const { sync } = world;
  if (!allows(world, 'write', post.space) || !allows(world, 'write', space)) return false;
  const inside = below(sync.posts, post.id);
  if (target && (post.id === target.id || inside.some((other) => other.id === target.id))) return false;
  // Within its space it goes wherever it likes. Readers have it from there, so that is where it stays.
  const stays = post.space !== space && [post, ...inside].some(({ live }) => live);
  if (stays) say(t('Unpublish first'), { bad: true });
  return !stays;
}

/** Into another space, last there. */
export async function moveTo(world: World, post: Post, space: Space): Promise<void> {
  const { sync } = world;
  if (post.space === space.id && !post.under) return;
  if (!mayGo(world, post, space.id) || !await isMeant(world, post, space.id)) return;
  const { space: from, under, order } = post;
  const alone = !below(sync.posts, post.id).length;
  const inside = below(sync.posts, post.id);
  sync.update('post', post.id, { space: space.id, under: '', order: lastIn(world, space.id) });
  sync.steps.along(inside.map(standing));
  // What lay under it may have been left behind, and one step back would not bring that together again.
  say(t('Moved to {name}', { name: roomName(space) }), alone ? { action: { label: t('Undo'), run: () => sync.update('post', post.id, { space: from, under, order }) } } : {});
}

// --- Dragging ----------------------------------------------------------------------

/** The browser hides what is dragged until it is dropped, so it is kept here. */
let dragged: { what: 'post' | 'space'; id: string } | null = null;
/** Under the pointer goes its name on a slip of paper, and where it lay it pales. */
function carry(event: React.DragEvent, name: string): void {
  const from = event.currentTarget as HTMLElement;
  const slip = document.createElement('div');
  slip.className = 'slip';
  slip.textContent = name;
  document.body.append(slip);
  event.dataTransfer.setDragImage(slip, 20, 16);
  // The browser takes its picture once this is over.
  window.setTimeout(() => { slip.remove(); if (dragged) from.dataset.carrying = ''; });
}
export const drag = (event: React.DragEvent, post: Post) => {
  dragged = { what: 'post', id: post.id };
  event.dataTransfer.effectAllowed = 'copyMove';
  carry(event, titled(titleOf(post)));
};
export const dragSpace = (event: React.DragEvent, space: Space) => {
  dragged = { what: 'space', id: space.id };
  event.dataTransfer.effectAllowed = 'move';
  carry(event, roomName(space));
};
/** Which post is being dragged. */
export const carriedPost = (): string | null => dragging('post');
const dragging = (what: 'post' | 'space') => (dragged?.what === what ? dragged.id : null);
const letGo = () => {
  dragged = null;
  for (const from of document.querySelectorAll('[data-carrying]')) from.removeAttribute('data-carrying');
};
window.addEventListener('dragend', letGo);
// It is a link, and would be one in a text it is dropped on.
const keepOut = (event: DragEvent) => {
  if (dragged?.what !== 'space' || event.composedPath().some((over) => over instanceof Element && over.matches('.side-group, .room'))) return;
  event.preventDefault();
  event.stopPropagation();
  event.dataTransfer!.dropEffect = 'none';
};
for (const name of ['dragenter', 'dragover', 'drop'] as const) window.addEventListener(name, keepOut, true);
window.addEventListener('drop', letGo);

/** What is being dragged can go here: `whereAt` says how, if it may. */
export function useDrop(onDrop: (id: string, where: Where) => void, whereAt: (event: React.DragEvent, id: string) => Where | null, what: 'post' | 'space' = 'post') {
  const [where, setWhere] = React.useState<Where | null>(null);
  React.useEffect(() => {
    if (!where) return undefined;
    // Given up over it, too.
    const over = () => setWhere(null);
    window.addEventListener('dragend', over);
    return () => window.removeEventListener('dragend', over);
  }, [where]);
  const look = (event: React.DragEvent) => {
    const id = dragging(what);
    if (!id) return;
    const at = whereAt(event, id);
    if (at) event.preventDefault();
    setWhere(at);
  };
  return {
    'data-drop': where ?? undefined,
    // Safari lets go of what is dropped on something it has only just come to, unless that has said yes.
    onDragEnter: look,
    onDragOver: look,
    onDragLeave: ({ currentTarget, clientX, clientY }: React.DragEvent) => {
      const { top, right, bottom, left } = currentTarget.getBoundingClientRect();
      // From one part of it to another it is still here.
      if (clientX < left || clientX >= right || clientY < top || clientY >= bottom) setWhere(null);
    },
    onDrop: (event: React.DragEvent) => {
      const id = dragging(what);
      const at = id && whereAt(event, id);
      setWhere(null);
      if (!at) return;
      event.preventDefault();
      onDrop(id, at);
    },
  };
}
export const byHeight = (event: React.DragEvent): Where => {
  const { top, height } = event.currentTarget.getBoundingClientRect();
  const at = (event.clientY - top) / height;
  return at < 0.28 ? 'before' : at > 0.72 ? 'after' : 'in';
};
