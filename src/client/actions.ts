// The things that can be done from more than one place.

import * as React from 'react';

import { below, bodyId, langsOf, MAIN, newLangs, type Post, type PostFields } from '../shared/model.ts';
import type { Ability, Permission } from '../shared/may.ts';
import { t, titled } from '../shared/words.ts';
import { api } from './api.ts';
import type { World } from './library.tsx';
import { allows, publicUrl, titleOf } from './library.tsx';
import { addressOf, go, openPost, to } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { isNote, lastIn, moveTo, SpaceIcon, spaceName, spacesOf } from './spaces.tsx';
import { sure } from './ui/Over.tsx';
import { say, type MenuItem } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });

/** `set.space`: the space it begins in, the first site when left out. `set.under`: the note it lies under there. */
export function newPost(world: World, set: Partial<PostFields> = {}): void {
  const { sync } = world;
  if (!allows(world, 'write')) return;
  const { lang, langs } = newLangs(sync.settings);
  const kind = sync.spaces.find((space) => space.id === (set.space ?? MAIN))?.kind;
  // A note comes in the one language it is written in.
  go(to.post(sync.createPost({ lang, ...(kind === 'notes' ? { langs: [], order: lastIn(world, set.space!, set.under) } : { langs }), ...set })));
}

export function archive({ sync }: World, post: Post): void {
  sync.update('post', post.id, { archivedAt: new Date().toISOString() });
  say(t('Archived'), { action: { label: t('Undo'), run: () => sync.update('post', post.id, { archivedAt: null }) } });
}

export async function copyUrl(world: World, post: Post, lang?: string): Promise<void> {
  await navigator.clipboard.writeText(publicUrl(world, post, lang));
  say(t('Copied'));
}

/** Readers lose the page the moment this is done, so it asks first. */
export async function takeDown(post: Post): Promise<void> {
  if (!await sure(t('Unpublish {title}?', { title: titled(titleOf(post)) }), t('Unpublish'), t('Readers can no longer open it. The post stays here as a draft'), t('Leave it up'))) return;
  await api.unpublish(post.id).then(() => say(t('Unpublished')), failed);
}

/** Nothing was ever written in it, so there is nothing to ask about. */
const isBlank = ({ glimpses }: World, post: Post) =>
  !post.live && langsOf(post).every((lang) => !(lang === post.lang ? post.title : post[`title:${lang}`]) && glimpses.seen[bodyId(post, lang)]?.words === 0 && !glimpses.seen[bodyId(post, lang)]?.picture);

export async function removePost(world: World, post: Post): Promise<void> {
  const { sync } = world;
  // The server takes those along with it.
  const inside = below(sync.posts, post.id).length;
  if (inside || !isBlank(world, post)) {
    const title = titled(titleOf(post));
    if (!await sure(post.live ? t('Unpublish and delete {title}?', { title }) : t('Delete {title}?', { title }), t('Delete'), inside ? t('{n} note under it goes too|{n} notes under it go too', { n: inside }) : t('It cannot be brought back'))) return;
  }
  if (post.live) {
    try {
      await api.unpublish(post.id);
      // The server keeps what readers can still see; it has to say first that they cannot.
      for (let tries = 0; sync.posts.find(({ id }) => id === post.id)?.live; tries += 1) {
        if (tries > 50) throw new Error('late');
        await new Promise((resolve) => { window.setTimeout(resolve, 100); });
      }
    } catch {
      failed();
      return;
    }
  }
  if (openPost() === post.id) go(post.under ? to.post(post.under) : to.shelf('all', post.space));
  sync.remove('post', post.id);
  say(t('Deleted'));
}

/** Hands a file over that was made in the page. */
export function save(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
const download = (address: string) => { const link = document.createElement('a'); link.href = address; link.download = ''; link.click(); };

/** A post whose publish panel is to be open once its page is there. */
let publishing: string | null = null;
export const takePublishing = (post: string): boolean => {
  const mine = publishing === post;
  if (mine) publishing = null;
  return mine;
};

/** And one whose title is to be picked out. */
let naming: string | null = null;
export const takeTitling = (post: string): boolean => {
  const mine = naming === post;
  if (mine) naming = null;
  return mine;
};

/** What each of them takes. The others are for whoever can see the post. */
const TAKES: Record<string, Permission | Ability> = {
  name: 'write', under: 'write', move: 'write', back: 'write', archive: 'write', pin: 'write', hide: 'write', show: 'write', down: 'publish', delete: 'delete',
};
type Here = { lang: string; onPublish: () => void; onHistory: () => void; onName: () => void };

/** All that can be done with a post, the same in every list and on its own page. */
export const postMenu = (world: World, post: Post, here?: Here): MenuItem[] =>
  itemsFor(world, post, here).filter(({ id }) => (id !== 'delete' || !post.live || allows(world, 'publish')) && allows(world, TAKES[id] ?? 'read'));

function itemsFor(world: World, post: Post, here?: Here): MenuItem[] {
  const { sync } = world;
  const offline = sync.status === 'offline';
  const place = to.post(post.id);
  const note = isNote(world, post);
  const spaces = spacesOf(world);
  const move: MenuItem[] = spaces.length < 2 ? [] : [{
    id: 'move', label: t('Move to'), icon: 'folder', keys: KEYS.move, apart: true, disabled: Boolean(post.live), hint: post.live ? t('Unpublish first') : undefined,
    ...(post.live ? {} : { more: spaces.map((space) => ({ id: space.id, label: spaceName(space), icon: React.createElement(SpaceIcon, { space }), checked: space.id === post.space, run: () => moveTo(world, post, space) })) }),
  }];
  const name: MenuItem = { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: here?.onName ?? (() => { naming = post.id; go(place); }) };
  if (note) {
    return [
      ...(here ? [] : [
        { id: 'edit', label: t('Open'), icon: 'posts', keys: KEYS.open, run: () => go(place) },
        { id: 'tab', label: t('Open in new tab'), icon: 'apart', keys: KEYS.tab, run: () => void window.open(addressOf(place), '_blank') },
      ] satisfies MenuItem[]),
      { ...name, apart: !here },
      { id: 'under', label: t('New note under it'), icon: 'plus', keys: KEYS.under, run: () => newPost(world, { space: post.space, under: post.id }) },
      ...(here ? [{ id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: here.onHistory }] satisfies MenuItem[] : []),
      { id: 'export', label: t('Export Markdown'), icon: 'down-tray', keys: KEYS.export, disabled: offline, run: () => download(`/api/export/${post.id}`) },
      ...move,
      post.archivedAt
        ? { id: 'back', label: t('Unarchive'), icon: 'archive', keys: KEYS.archive, apart: true, run: () => sync.update('post', post.id, { archivedAt: null }) }
        : { id: 'archive', label: t('Archive'), icon: 'archive', keys: KEYS.archive, apart: !move.length, run: () => { archive(world, post); if (here) go(to.shelf('all', post.space)); } },
      { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => void removePost(world, post) },
    ];
  }
  return [
    ...(here ? [] : [
      { id: 'edit', label: t('Open'), icon: 'posts', keys: KEYS.open, run: () => go(place) },
      { id: 'tab', label: t('Open in new tab'), icon: 'apart', keys: KEYS.tab, run: () => void window.open(addressOf(place), '_blank') },
    ] satisfies MenuItem[]),
    { ...name, apart: !here },
    { id: 'copy', label: t('Copy link'), icon: 'link', keys: KEYS.copy, disabled: !post.slug, run: () => void copyUrl(world, post, here?.lang) },
    ...(post.live ? [{ id: 'page', label: t('Open page'), icon: 'out', keys: KEYS.page, run: () => void window.open(publicUrl(world, post, here?.lang), '_blank', 'noopener') }] satisfies MenuItem[] : []),
    ...(here ? [{ id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: here.onHistory }] satisfies MenuItem[] : []),
    { id: 'export', label: t('Export Markdown'), icon: 'down-tray', keys: KEYS.export, disabled: offline, run: () => download(`/api/export/${post.id}`) },
    { id: 'pin', label: post.featured ? t('Unpin') : t('Pin'), icon: 'pin', keys: KEYS.pin, apart: true, run: () => sync.update('post', post.id, { featured: !post.featured }) },
    post.visibility === 'public'
      ? { id: 'hide', label: t('Make unlisted'), icon: 'hidden', keys: KEYS.unlisted, run: () => sync.update('post', post.id, { visibility: 'unlisted' }) }
      : { id: 'show', label: t('Make public'), icon: 'eye', keys: KEYS.unlisted, run: () => sync.update('post', post.id, { visibility: 'public' }) },
    ...move,
    ...(post.live
      ? [{ id: 'down', label: t('Unpublish'), icon: 'lower', keys: KEYS.unpublish, apart: true, disabled: offline, run: () => void takeDown(post) }] satisfies MenuItem[]
      : [
        ...(post.archivedAt ? [] : [{ id: 'publish', label: t('Publish…'), icon: 'upload', keys: KEYS.publish, apart: true, run: here?.onPublish ?? (() => { publishing = post.id; go(place); }) }] satisfies MenuItem[]),
        post.archivedAt
          ? { id: 'back', label: t('Unarchive'), icon: 'archive', keys: KEYS.archive, apart: true, run: () => sync.update('post', post.id, { archivedAt: null }) }
          : { id: 'archive', label: t('Archive'), icon: 'archive', keys: KEYS.archive, run: () => { archive(world, post); if (here) go(to.shelf()); } },
      ] satisfies MenuItem[]),
    { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, disabled: Boolean(post.live) && offline, run: () => void removePost(world, post) },
  ];
}
