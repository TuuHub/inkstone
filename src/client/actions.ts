// The things that can be done from more than one place.

import { newLangs, type Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import type { World } from './library.tsx';
import { publicUrl } from './library.tsx';
import { go } from './route.ts';
import { say } from './ui/ui.tsx';

export function newPost({ sync }: World): void {
  go(`/p/${sync.createPost(newLangs(sync.settings))}`);
}

export function archive({ sync }: World, post: Post): void {
  sync.update('post', post.id, { archivedAt: new Date().toISOString() });
  say(t('Archived'), { action: { label: t('Undo'), run: () => sync.update('post', post.id, { archivedAt: null }) } });
}

export async function copyUrl({ library }: World, post: Post, lang?: string): Promise<void> {
  await navigator.clipboard.writeText(publicUrl(library, post, lang));
  say(t('Copied'));
}
