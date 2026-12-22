// The things that can be done from more than one place.

import { bodyId, langsOf, MAIN, newLangs, type Post, type PostFields } from '../shared/model.ts';
import { t, titled } from '../shared/words.ts';
import { api } from './api.ts';
import type { World } from './library.tsx';
import { publicUrl, titleOf } from './library.tsx';
import { go } from './route.ts';
import { sure } from './ui/Over.tsx';
import { say, type MenuItem } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });

/** `set.space`: the space it begins in, the first site when left out. `set.under`: the note it lies under there. */
export function newPost({ sync }: World, set: Partial<PostFields> = {}): void {
  const { lang, langs } = newLangs(sync.settings);
  const kind = sync.spaces.find((space) => space.id === (set.space ?? MAIN))?.kind;
  // A note comes in the one language it is written in.
  go(`/p/${sync.createPost({ lang, langs: kind === 'notes' ? [] : langs, ...set })}`);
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
  if (!await sure(t('Unpublish {title}?', { title: titled(titleOf(post)) }), t('Unpublish'), t('Readers can no longer open it. The post stays here as a draft'))) return;
  await api.unpublish(post.id).then(() => say(t('Unpublished')), failed);
}

/** Nothing was ever written in it, so there is nothing to ask about. */
const isBlank = ({ glimpses }: World, post: Post) =>
  !post.live && langsOf(post).every((lang) => !(lang === post.lang ? post.title : post[`title:${lang}`]) && glimpses.seen[bodyId(post, lang)]?.words === 0 && !glimpses.seen[bodyId(post, lang)]?.picture);

export async function removePost(world: World, post: Post): Promise<void> {
  const { sync } = world;
  if (!isBlank(world, post)) {
    const title = titled(titleOf(post));
    if (!await sure(post.live ? t('Unpublish and delete {title}?', { title }) : t('Delete {title}?', { title }), t('Delete'), t('It cannot be brought back'))) return;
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
  if (window.location.pathname.startsWith(`/p/${post.id}`)) go('/');
  sync.remove('post', post.id);
  say(t('Deleted'));
}

const download = (address: string) => { const link = document.createElement('a'); link.href = address; link.download = ''; link.click(); };

/** A post whose publish panel is to be open once its page is there. */
let publishing: string | null = null;
export const takePublishing = (post: string): boolean => {
  const mine = publishing === post;
  if (mine) publishing = null;
  return mine;
};

/** All that can be done with a post, the same in every list and on its own page. */
export function postMenu(world: World, post: Post, here?: { lang: string; onPublish: () => void; onHistory: () => void }): MenuItem[] {
  const { sync } = world;
  const offline = sync.status === 'offline';
  const path = `/p/${post.id}`;
  return [
    ...(here ? [] : [
      { id: 'edit', label: t('Open'), icon: 'pencil', run: () => go(path) },
      { id: 'tab', label: t('Open in new tab'), icon: 'apart', run: () => void window.open(path, '_blank') },
    ] satisfies MenuItem[]),
    { id: 'copy', label: t('Copy link'), icon: 'link', apart: !here, disabled: !post.slug, run: () => void copyUrl(world, post, here?.lang) },
    ...(post.live ? [{ id: 'page', label: t('Open page'), icon: 'out', run: () => void window.open(publicUrl(world, post, here?.lang), '_blank', 'noopener') }] satisfies MenuItem[] : []),
    ...(here ? [{ id: 'history', label: t('Version history'), icon: 'clock', run: here.onHistory }] satisfies MenuItem[] : []),
    { id: 'export', label: t('Export Markdown'), icon: 'down-tray', disabled: offline, run: () => download(`/api/export/${post.id}`) },
    { id: 'pin', label: post.featured ? t('Unpin') : t('Pin'), icon: 'pin', apart: true, run: () => sync.update('post', post.id, { featured: !post.featured }) },
    post.visibility === 'public'
      ? { id: 'hide', label: t('Make unlisted'), icon: 'hidden', run: () => sync.update('post', post.id, { visibility: 'unlisted' }) }
      : { id: 'show', label: t('Make public'), icon: 'eye', run: () => sync.update('post', post.id, { visibility: 'public' }) },
    ...(post.live
      ? [{ id: 'down', label: t('Unpublish'), icon: 'lower', apart: true, disabled: offline, run: () => void takeDown(post) }] satisfies MenuItem[]
      : [
        ...(post.archivedAt ? [] : [{ id: 'publish', label: t('Publish…'), icon: 'upload', apart: true, run: here?.onPublish ?? (() => { publishing = post.id; go(path); }) }] satisfies MenuItem[]),
        post.archivedAt
          ? { id: 'back', label: t('Unarchive'), icon: 'archive', apart: true, run: () => sync.update('post', post.id, { archivedAt: null }) }
          : { id: 'archive', label: t('Archive'), icon: 'archive', run: () => { archive(world, post); if (here) go('/'); } },
      ] satisfies MenuItem[]),
    { id: 'delete', label: t('Delete'), icon: 'trash', danger: true, apart: true, disabled: Boolean(post.live) && offline, run: () => void removePost(world, post) },
  ];
}
