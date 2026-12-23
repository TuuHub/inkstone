// Posts from somewhere else, brought into a space, and those that readers have
// already counted as published from then on.

import { api } from '../api.ts';
import type { World } from '../library.tsx';
import type { Imported, Shelf } from '../outside/import.ts';
import type { Space } from '#core/shared/model.ts';
import { late } from '../sync/renew.ts';

/** What was changed here is on the server too. It may take its time, but not for ever. */
export async function untilSynced({ sync }: World, patience = Infinity): Promise<void> {
  const until = Date.now() + patience;
  while (sync.status !== 'synced') {
    if (Date.now() > until) throw new Error('late');
    await new Promise((resolve) => { window.setTimeout(resolve, 200); });
  }
}

export async function bring(world: World, shelf: Shelf, home: string, space: Space, { fetchFiles, adopt, onStep }: { fetchFiles: boolean; adopt: boolean; onStep: (done: number) => void }): Promise<Imported> {
  const { bringIn } = await late(() => import('../outside/import.ts'));
  const result = await bringIn(world, shelf, home, space, { fetchFiles, onStep });
  // The server has to have every text before it can call them published.
  await untilSynced(world);
  if (adopt) for (const id of result.live) await api.adopt(id);
  return result;
}
