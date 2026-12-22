// The things that can be done from more than one place.

import type { Post } from '../shared/model.ts';
import type { World } from './library.tsx';
import { publicUrl, titleOf } from './library.tsx';
import { go } from './route.ts';
import { say } from './ui/ui.tsx';

export function newPost({ sync, library }: World): void {
  go(`/p/${sync.createPost({ lang: library.languages[0] })}`);
}

export function archive({ sync }: World, post: Post): void {
  sync.update('post', post.id, { archivedAt: new Date().toISOString() });
  say(`《${titleOf(post)}》归档了`, { action: { label: '拿回来', run: () => sync.update('post', post.id, { archivedAt: null }) } });
}

export async function copyUrl({ library }: World, post: Post, lang?: string): Promise<void> {
  await navigator.clipboard.writeText(publicUrl(library, post, lang));
  say('网址已复制');
}
