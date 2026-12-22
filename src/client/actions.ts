// The things that can be done from more than one place.

import { MAIN, newLangs, type Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import type { World } from './library.tsx';
import { publicUrl } from './library.tsx';
import { go } from './route.ts';
import { say } from './ui/ui.tsx';

/** `at`: the space it begins in, and the note it lies under there. The first site when left out. */
export function newPost({ sync }: World, at: Partial<Pick<Post, 'space' | 'under'>> = {}): void {
  const { lang, langs } = newLangs(sync.settings);
  const kind = sync.spaces.find((space) => space.id === (at.space ?? MAIN))?.kind;
  // A note comes in the one language it is written in.
  go(`/p/${sync.createPost({ ...at, lang, langs: kind === 'notes' ? [] : langs })}`);
}

export function archive({ sync }: World, post: Post): void {
  sync.update('post', post.id, { archivedAt: new Date().toISOString() });
  say(t('Archived'), { action: { label: t('Undo'), run: () => sync.update('post', post.id, { archivedAt: null }) } });
}

export async function copyUrl(world: World, post: Post, lang?: string): Promise<void> {
  await navigator.clipboard.writeText(publicUrl(world, post, lang));
  say(t('Copied'));
}
