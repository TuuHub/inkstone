// The things that can be done from more than one place.

import * as React from 'react';

import { below, hasSteps, isByHand, isLent, MAIN, newLangs, topmost, TRASH_DAYS, type Post, type PostFields } from '#core/shared/model.ts';
import type { Ability, Permission } from '#core/shared/may.ts';
import { t, titled } from '#core/shared/words.ts';
import { api } from './api.ts';
import { chooseNone } from './chosen.ts';
import type { World } from './library.tsx';
import { prefs } from './prefs.ts';
import { allows, publicUrl, titleOf } from './library.tsx';
import { addressOf, go, leaveGone, leaveTo, openPost, tellThere, to } from './route.ts';
import { KEYS } from './shortcuts.ts';
import { isNote, lastIn, moveTo, notesIn, openTo, place as put, SpaceIcon, spaceName, spacesOf } from './spaces.tsx';
import { deferItems, stageItems } from './stage.tsx';
import { beginsAs, keepAsTemplate, newAs, templateItems } from './templates.ts';
import { sure } from '#ui/Over.tsx';
import { moment, say, type MenuItem } from './ui/ui.tsx';
import { canGoBack, goBackHere, remove, undoing } from './undo.ts';

const failed = () => say(t('Failed, try again'), { bad: true });

/** One begun in a space, as whatever template is set for it. `set.space`: the first site when left out. `set.under`: the one it lies under there. */
export function newPost(world: World, set: Partial<PostFields> = {}): void {
  const template = beginsAs(world, set.space ?? MAIN);
  if (template) newAs(world, template, { space: MAIN, ...set }); else newBlank(world, set);
}

/** With nothing in it. Gives its id, or null where nobody may begin one. */
export function newBlank(world: World, set: Partial<PostFields> = {}): string | null {
  const { sync } = world;
  if (!allows(world, 'write', set.space ?? MAIN)) return null;
  const { lang, langs } = newLangs(sync.settings);
  const space = sync.spaces.find(({ id }) => id === (set.space ?? MAIN));
  const note = space?.kind === 'notes';
  const author = note ? undefined : sync.settings.authors.find(({ id }) => id === prefs().author);
  // A note comes in the one language it is written in.
  const post = sync.createPost({ lang, langs: note ? [] : langs, ...(author ? { authors: [author.id] } : {}), sheet: prefs().sheet, ...(space && isByHand(space) ? { order: lastIn(world, space.id, set.under) } : {}), ...set });
  go(to.post(post));
  return post;
}

/** How it is once a question about it is answered. It can go out by itself while that stands there, and what readers have is not put away. */
function still({ sync }: World, id: string): Post | null {
  const post = sync.posts.find((one) => one.id === id);
  if (post?.live) say(t('Unpublish it first'), { bad: true });
  return post && !post.live ? post : null;
}

/** One letter is enough to ask for it, and whoever thought they were writing did not. `leave`: its page is open, and is left. */
export async function archive(world: World, which: Post | Post[], leave = false): Promise<void> {
  const { sync } = world;
  const posts = [which].flat();
  const post = posts[0]!;
  const title = posts.length === 1 ? titled(titleOf(post)) : t('{n} post|{n} posts', { n: posts.length });
  const due = posts.find((one) => one.due)?.due;
  if (!await sure(t('Archive {title}?', { title }), t('Archive'), due ? t('It no longer goes out {when}', { when: moment(due.at) }) : undefined, t('Cancel'), 'main')) return;
  if (!posts.every(({ id }) => still(world, id))) return;
  if (Array.isArray(which)) chooseNone();
  const put = (archivedAt: string | null) => { for (const { id } of posts) sync.update('post', id, { archivedAt }); };
  put(new Date().toISOString());
  say(posts.length > 1 ? t('Archived {n} post|Archived {n} posts', { n: posts.length }) : t('Archived'), { icon: 'archive', action: undoing(sync, () => put(null)) });
  if (leave && openPost() === post.id) leaveTo(to.shelf('all', post.space));
}
export function unarchive({ sync }: World, { id, archivedAt }: Post): void {
  sync.update('post', id, { archivedAt: null });
  say(t('Unarchived'), { icon: 'archive', action: undoing(sync, () => sync.update('post', id, { archivedAt })) });
}

// Nothing goes out by these two before the post does, so they only say what they did: a letter does it, and little is seen of it.
export function pin({ sync }: World, { id, featured }: Post): void {
  sync.update('post', id, { featured: !featured });
  say(featured ? t('Unpinned') : t('Pinned'), { icon: 'pin', action: undoing(sync, () => sync.update('post', id, { featured })) });
}
export function list({ sync }: World, { id, visibility }: Post): void {
  sync.update('post', id, { visibility: visibility === 'public' ? 'unlisted' : 'public' });
  say(visibility === 'public' ? t('Now unlisted') : visibility === 'page' ? t('Now a post') : t('Now public'), { icon: visibility === 'public' ? 'hidden' : 'eye', action: undoing(sync, () => sync.update('post', id, { visibility })) });
}

export async function copyUrl(world: World, post: Post, lang?: string): Promise<void> {
  await navigator.clipboard.writeText(publicUrl(world, post, lang));
  say(t('Copied'));
}

/** Readers lose the page the moment this is done, so it asks first. */
export async function takeDown(post: Post): Promise<void> {
  if (!await sure(t('Unpublish {title}?', { title: titled(titleOf(post)) }), t('Unpublish'), t('Readers can no longer open it. The post stays here as a draft'), t('Keep published'))) return;
  await api.unpublish(post.id).then(() => say(t('Unpublished')), failed);
}

export async function removePost(world: World, post: Post): Promise<void> {
  const { sync } = world;
  // The server keeps what readers can still see.
  const held = () => { const some = below(sync.posts, post.id).some(({ live }) => live); if (some) say(t('Unpublish its subpages first'), { bad: true }); return some; };
  if (held()) return;
  const wasLive = Boolean(post.live);
  const title = titled(titleOf(post));
  const under = below(sync.posts, post.id).length;
  if (!await (wasLive
    // Readers lose the page at once, and have it again as it was when this is undone.
    ? sure(t('Unpublish and delete {title}?', { title }), t('Delete'), t('Readers can no longer open it'))
    : sure(t('Delete {title}?', { title }), t('Delete'), under ? t('With {n} page under it, kept in the trash for {days} days|With {n} pages under it, kept in the trash for {days} days', { n: under, days: TRASH_DAYS }) : t('Kept in the trash for {days} days', { days: TRASH_DAYS })))) return;
  if (held() || (!wasLive && !still(world, post.id))) return;
  if (wasLive) {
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
  const here = openPost() === post.id;
  if (here) tellThere();
  if (here) leaveGone(post.keptAs ? to.templates() : post.under ? to.post(post.under) : to.shelf('all', post.space));
  // The server takes those under it along.
  const along = below(sync.posts, post.id).map(({ id }) => id);
  remove(sync, 'post', post.id, {
    along,
    said: along.length ? t('Moved to the trash, with {n} page under it|Moved to the trash, with {n} pages under it', { n: along.length }) : post.title.trim() ? t('Moved to the trash') : undefined,
    back: () => {
      if (here) go(to.post(post.id));
      if (wasLive) void api.putBack(post.id).then(() => say(t('Published again')), () => say(t('Restored as a draft'), { bad: true }));
    },
  });
}

/** Several at once, with all that lies under them. Readers have none of them. */
export async function removePosts({ sync }: World, posts: Post[]): Promise<void> {
  const title = t('{n} post|{n} posts', { n: posts.length });
  if (!await sure(t('Delete {title}?', { title }), t('Delete'), t('Kept in the trash for {days} days', { days: TRASH_DAYS }))) return;
  const tops = topmost(sync.posts, sync.posts.filter(({ id }) => posts.some((post) => post.id === id)));
  const along = tops.flatMap(({ id }) => below(sync.posts, id));
  // A menu can stay open while somebody else publishes one.
  if ([...tops, ...along].some(({ live }) => live)) { say(t('Unpublish first'), { bad: true }); return; }
  chooseNone();
  const open = [...tops, ...along].find(({ id }) => id === openPost());
  if (open) { tellThere(); leaveGone(to.shelf('all', open.space)); }
  const n = tops.length + along.length;
  remove(sync, 'post', tops.map(({ id }) => id), {
    along: along.map(({ id }) => id),
    said: t('Moved {n} post to the trash|Moved {n} posts to the trash', { n }),
    back: () => { if (open) go(to.post(open.id)); },
  });
}

/** Hands a file over that was made in the page. */
export function save(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
export const download = (address: string) => { const link = document.createElement('a'); link.href = address; link.download = ''; link.click(); };

/** A post whose publish panel is to be open once its page is there. */
let publishing: string | null = null;
export const takePublishing = (post: string): boolean => {
  const mine = publishing === post;
  if (mine) publishing = null;
  return mine;
};

export const openPublishing = (post: Post): void => { publishing = post.id; go(to.post(post.id)); };

/** A thread in the margin to begin at. */
let beginAt: { post: string; remark: string } | null = null;
export const takeThread = (post: string): string | null => {
  const mine = beginAt?.post === post ? beginAt.remark : null;
  if (mine) beginAt = null;
  return mine;
};
export const openAt = (post: Post, body: string, remark: string): void => {
  beginAt = { post: post.id, remark };
  go(to.text(post, body.split(':')[1] ?? post.lang));
};

/** And one whose title is to be picked out. */
let naming: string | null = null;
export const takeTitling = (post: string): boolean => {
  const mine = naming === post;
  if (mine) naming = null;
  return mine;
};

/** Its title is there already, and is to be written over. */
export const toName = (post: string): void => { naming = post; };

/** What each of them takes. The others are for whoever can see the post. */
const TAKES: Record<string, Permission | Ability> = {
  name: 'write', undo: 'write', redo: 'write', under: 'write', move: 'write', back: 'write', status: 'write', defer: 'write', archive: 'write', pin: 'write', hide: 'write', show: 'write', down: 'publish', delete: 'delete', template: 'write',
};
/** What has to do with where it is, which somebody it was shared with alone is not told of. */
const PLACED = new Set(['under', 'move', 'back', 'defer', 'archive', 'pin', 'hide', 'show', 'copy']);
type Here = { lang: string; onPublish: () => void; onHistory: () => void; onName: () => void; /** Left out where the text is not in sight. */ onFind?: () => void; /** The same, and where it cannot be written in. */ onSource?: () => void; /** It stands there as Markdown. */ inSource?: boolean };

/** Laid out here. Where that cannot be done, or a letter would be missing, the browser prints it. */
export async function takePdf(post: Post, lang: string): Promise<void> {
  const hush = say(t('Making the PDF…'), { stays: true });
  const { makePdf } = await import('./paper/paper.ts');
  const made = await makePdf(post.id, lang).catch((error: unknown) => { console.error('pdf', error); return null; });
  hush();
  if (made && !made.lacks) { save(new Blob([made.pdf], { type: 'application/pdf' }), `${titleOf(post, lang).replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim().slice(0, 80) || 'untitled'}.pdf`); return; }
  say(t('Print to save it as a PDF'), { action: { label: t('Print'), run: () => void window.open(`/api/export/${post.id}?as=pdf&lang=${encodeURIComponent(lang)}`, '_blank') } });
}

/** As a file, in the language that is in sight. Markdown has all of them. */
const exportItems = (post: Post, lang = post.lang): MenuItem[] => {
  const as = (kind: string) => `/api/export/${post.id}?as=${kind}&lang=${encodeURIComponent(lang)}`;
  return [
    { id: 'pdf', label: 'PDF', run: () => void takePdf(post, lang) },
    { id: 'word', label: 'Word', run: () => download(as('word')) },
    { id: 'typst', label: 'Typst', run: () => download(as('typst')) },
    { id: 'markdown', label: 'Markdown', run: () => download(`/api/export/${post.id}`) },
  ];
};

/** ⌘Z for whoever has no keys, there while there is something to go back to. */
const stepsBack = ({ sync }: World): MenuItem[] => [
  ...(canGoBack(sync, 'undo') ? [{ id: 'undo', label: t('Undo'), icon: 'undo', run: () => goBackHere(sync, 'undo') }] satisfies MenuItem[] : []),
  ...(canGoBack(sync, 'redo') ? [{ id: 'redo', label: t('Redo'), icon: 'redo', run: () => goBackHere(sync, 'redo') }] satisfies MenuItem[] : []),
];

/** All that can be done with a post, the same in every list and on its own page. */
export const postMenu = (world: World, post: Post, here?: Here): MenuItem[] =>
  itemsFor(world, post, here).filter(({ id }) => (id !== 'delete' || !post.live || allows(world, 'publish', post)) && allows(world, TAKES[id] ?? 'read', post) && !(isLent(post.space) && PLACED.has(id)));

function itemsFor(world: World, post: Post, here?: Here): MenuItem[] {
  const { sync } = world;
  const offline = sync.status === 'offline';
  const place = to.post(post.id);
  const note = isNote(world, post);
  const space = spacesOf(world).find(({ id }) => id === post.space);
  const steps = Boolean(space && hasSteps(space));
  const under: MenuItem[] = space && isByHand(space) ? [{ id: 'under', label: t('New page under it'), icon: 'plus', keys: KEYS.under, run: () => newPost(world, { space: post.space, under: post.id }) }] : [];
  // Beside which it lies, where that is anybody's doing.
  const row = space && isByHand(space) && !post.archivedAt ? notesIn(sync.posts, space.id, post.under) : [];
  const at = row.findIndex(({ id }) => id === post.id);
  const order: MenuItem[] = row.length < 2 ? [] : [
    { id: 'up', label: t('Move up'), icon: 'up', disabled: at === 0, run: () => void put(world, [post.id], row[at - 1]!, 'before') },
    { id: 'lower', label: t('Move down'), icon: 'lower', disabled: at === row.length - 1, run: () => void put(world, [post.id], row[at + 1]!, 'after') },
  ];
  const spaces = openTo(world);
  // Readers have what is live from where it is.
  const elsewhere: MenuItem[] = post.live || !spaces.some(({ id }) => id !== post.space) ? [] : spaces.map((space, index) => (
    { id: space.id, label: spaceName(space), icon: React.createElement(SpaceIcon, { space }), apart: index === 0 && order.length > 0, checked: space.id === post.space, run: () => void moveTo(world, [post], space) }));
  const goes = [...order, ...elsewhere];
  const move: MenuItem[] = !goes.length ? [] : [{ id: 'move', label: order.length ? t('Move') : t('Move to'), icon: 'folder', keys: KEYS.move, apart: true, more: goes }];
  const name: MenuItem = { id: 'name', label: t('Rename'), icon: 'pencil', keys: KEYS.name, run: here?.onName ?? (() => { naming = post.id; go(place); }) };
  const inText = (tile: boolean): MenuItem[] => [
    ...(here?.onFind ? [{ id: 'find', label: t('Find'), icon: 'search', keys: KEYS.find, tile, run: here.onFind }] satisfies MenuItem[] : []),
    ...(here?.onSource ? [{ id: 'source', label: here.inSource ? t('Back to writing') : t('Markdown source'), icon: 'code', keys: KEYS.source, run: here.onSource }] satisfies MenuItem[] : []),
  ];
  if (post.keptAs) {
    return [
      ...(here ? [] : [
        { id: 'edit', label: t('Open'), icon: 'posts', keys: KEYS.open, run: () => go(place) },
        { id: 'tab', label: t('Open in new tab'), icon: 'apart', keys: KEYS.tab, run: () => void window.open(addressOf(place), '_blank') },
      ] satisfies MenuItem[]),
      { ...name, apart: !here },
      ...(post.keptAs === 'template' && openTo(world).length ? [{ id: 'begin', label: t('New from this'), icon: 'compose', run: () => newAs(world, post) }] satisfies MenuItem[] : []),
      ...inText(false),
      ...(here ? [...stepsBack(world), { id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: here.onHistory }] satisfies MenuItem[] : []),
      { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => void removePost(world, post) },
    ];
  }
  const keep: MenuItem = { id: 'keep', label: t('Save as template'), icon: 'template', run: () => void keepAsTemplate(world, post) };
  // Readers have what is live as it is, and what is put away stays so.
  const again: MenuItem = post.live || post.archivedAt || !allows(world, 'write', post) ? keep : { id: 'template', label: t('Template'), icon: 'template', more: [...templateItems(world, post), { ...keep, apart: true }] };
  if (note) {
    return [
      ...(here ? [] : [
        { id: 'edit', label: t('Open'), icon: 'posts', keys: KEYS.open, run: () => go(place) },
        { id: 'tab', label: t('Open in new tab'), icon: 'apart', keys: KEYS.tab, run: () => void window.open(addressOf(place), '_blank') },
      ] satisfies MenuItem[]),
      { ...name, apart: !here },
      ...under,
      ...inText(true),
    ...(here ? [...stepsBack(world), { id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: here.onHistory }] satisfies MenuItem[] : []),
      { id: 'export', label: t('Export'), icon: 'down-tray', keys: KEYS.export, disabled: offline, more: exportItems(post, here?.lang) },
      again,
      ...(steps && !post.archivedAt ? [{ id: 'status', label: t('Status'), icon: 'done', keys: KEYS.status, apart: true, more: stageItems(world, [post]) }] satisfies MenuItem[] : []),
      ...move,
      post.archivedAt
        ? { id: 'back', label: t('Unarchive'), icon: 'archive', keys: KEYS.archive, apart: true, run: () => unarchive(world, post) }
        : { id: 'archive', label: t('Archive'), icon: 'archive', keys: KEYS.archive, apart: !move.length, run: () => void archive(world, post, Boolean(here)) },
      { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, run: () => void removePost(world, post) },
    ];
  }
  return [
    ...(here ? [] : [
      { id: 'edit', label: t('Open'), icon: 'posts', keys: KEYS.open, run: () => go(place) },
      { id: 'tab', label: t('Open in new tab'), icon: 'apart', keys: KEYS.tab, run: () => void window.open(addressOf(place), '_blank') },
    ] satisfies MenuItem[]),
    { ...name, apart: !here },
    ...under,
    { id: 'copy', label: t('Copy link'), icon: 'link', keys: KEYS.copy, disabled: !post.slug, run: () => void copyUrl(world, post, here?.lang) },
    ...(post.live ? [{ id: 'page', label: t('Open page'), icon: 'out', keys: KEYS.page, run: () => void window.open(publicUrl(world, post, here?.lang), '_blank', 'noopener') }] satisfies MenuItem[] : []),
    ...inText(true),
    ...(here ? [...stepsBack(world), { id: 'history', label: t('Version history'), icon: 'clock', keys: KEYS.history, run: here.onHistory }] satisfies MenuItem[] : []),
    { id: 'export', label: t('Export'), icon: 'down-tray', keys: KEYS.export, disabled: offline, more: exportItems(post, here?.lang) },
    again,
    ...(post.live || post.archivedAt ? [] : [
      ...(steps ? [{ id: 'status', label: t('Status'), icon: 'done', keys: KEYS.status, apart: true, more: stageItems(world, [post]) }] satisfies MenuItem[] : []),
      { id: 'defer', label: t('Defer'), icon: 'clock', keys: KEYS.defer, apart: !steps, more: deferItems(world, [post]) },
    ] satisfies MenuItem[]),
    { id: 'pin', label: post.featured ? t('Unpin') : t('Pin'), icon: 'pin', keys: KEYS.pin, apart: true, run: () => pin(world, post) },
    post.visibility === 'public'
      ? { id: 'hide', label: t('Make unlisted'), icon: 'hidden', keys: KEYS.unlisted, run: () => list(world, post) }
      : { id: 'show', label: post.visibility === 'page' ? t('Make a post') : t('Make public'), icon: 'eye', keys: KEYS.unlisted, run: () => list(world, post) },
    ...move,
    ...(post.live
      ? [{ id: 'down', label: t('Unpublish'), icon: 'lower', keys: KEYS.unpublish, apart: true, disabled: offline, run: () => void takeDown(post) }] satisfies MenuItem[]
      : [
        ...(post.archivedAt ? [] : [{ id: 'publish', label: t('Publish…'), icon: 'upload', keys: KEYS.publish, apart: true, run: here?.onPublish ?? (() => openPublishing(post)) }] satisfies MenuItem[]),
        post.archivedAt
          ? { id: 'back', label: t('Unarchive'), icon: 'archive', keys: KEYS.archive, apart: true, run: () => unarchive(world, post) }
          : { id: 'archive', label: t('Archive'), icon: 'archive', keys: KEYS.archive, run: () => void archive(world, post, Boolean(here)) },
      ] satisfies MenuItem[]),
    { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, disabled: Boolean(post.live) && offline, run: () => void removePost(world, post) },
  ];
}

/**
 * What can be done with several at once: only what is right for each of them. Going out to readers is not
 * among it, nor what would take something from them, which says why.
 */
export function severalMenu(world: World, posts: Post[]): MenuItem[] {
  if (!posts.length) return [];
  const { sync } = world;
  const done = (work: () => void) => () => { work(); chooseNone(); };
  const live = posts.some((post) => post.live || below(sync.posts, post.id).some((under) => under.live));
  const out = live ? { disabled: true, hint: t('Unpublish first') } : {};
  const drafts = posts.every((post) => !post.live && !post.archivedAt);
  const rooms = posts.map((post) => spacesOf(world).find(({ id }) => id === post.space));
  const spaces = openTo(world);
  const isIn = (space: string) => posts.every((post) => post.space === space);
  const put = posts.filter(({ archivedAt }) => !archivedAt);
  const items: MenuItem[] = [
    ...(spaces.some(({ id }) => !isIn(id)) ? [{ id: 'move', label: t('Move to'), icon: 'folder', keys: KEYS.move, ...out, more: spaces.map((space) => ({ id: space.id, label: spaceName(space), icon: React.createElement(SpaceIcon, { space }), checked: isIn(space.id), run: () => void moveTo(world, posts, space) })) }] satisfies MenuItem[] : []),
    ...(drafts && rooms.every((space) => space && hasSteps(space)) ? [{ id: 'status', label: t('Status'), icon: 'done', keys: KEYS.status, more: stageItems(world, posts) }] satisfies MenuItem[] : []),
    ...(drafts && posts.every((post) => !isNote(world, post)) ? [{ id: 'defer', label: t('Defer'), icon: 'clock', keys: KEYS.defer, more: deferItems(world, posts) }] satisfies MenuItem[] : []),
    put.length
      ? { id: 'archive', label: t('Archive'), icon: 'archive', keys: KEYS.archive, ...(put.some((post) => post.live) ? out : {}), run: () => void archive(world, put) }
      : { id: 'back', label: t('Unarchive'), icon: 'archive', keys: KEYS.archive, run: done(() => { for (const { id } of posts) sync.update('post', id, { archivedAt: null }); }) },
    { id: 'delete', label: t('Delete'), icon: 'trash', keys: KEYS.remove, danger: true, apart: true, ...out, run: () => void removePosts(world, posts) },
  ];
  return items.filter(({ id }) => posts.every((post) => allows(world, TAKES[id]!, post) && !(isLent(post.space) && PLACED.has(id))));
}
