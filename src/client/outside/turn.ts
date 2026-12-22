// Texts that still hold markup from an earlier import, turned into blocks one
// after another while nothing else is going on. The markup of an import that
// came before there was a block for it catches up the same way.

import * as Y from 'yjs';

import { api, Refused } from '../api.ts';
import type { World } from '../library.tsx';
import { withoutMarkup, write } from './text.ts';

/** Raised when more markup than before can become blocks, so that all is looked at again. */
const KNOWS = 1;
const KEY = 'turned';
interface Seen { knows: number; revs: Record<string, number> }

export async function turnMarkup({ sync, read, schema, host }: World): Promise<void> {
  const before = await sync.noted<Seen>(KEY);
  const seen: Seen = before?.knows === KNOWS ? before : { knows: KNOWS, revs: {} };
  for (const [body, rev] of sync.copies()) {
    if (rev === null || seen.revs[body] === rev || sync.revisions[body] !== rev || sync.status !== 'synced') continue;
    const update = await sync.glance(body, (doc) => {
      const node = read(doc);
      const next = withoutMarkup(node, schema, host.grammar);
      if (!next) return null;
      // On a copy: the server's word that it was taken brings the change here.
      const copy = new Y.Doc();
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      const from = Y.encodeStateVector(copy);
      write(copy, next);
      return Y.encodeStateAsUpdate(copy, from);
    });
    try {
      if (update) await api.restate(body, rev, new Uint8Array(update));
      else seen.revs[body] = rev;
    } catch (error) {
      // Somebody wrote in it just now; it is looked at again once that is here.
      if (!(error instanceof Refused)) return;
    }
  }
  await sync.note(KEY, seen);
}

const QUIET_MS = 1500;
/** Looks now, and again whenever a text changed by whoever's hand. */
export function keepTurning(world: World): void {
  let timer = 0;
  let running = false;
  const soon = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (running || world.sync.status !== 'synced') return soon();
      running = true;
      void turnMarkup(world).finally(() => { running = false; });
    }, QUIET_MS);
  };
  world.sync.onTurn(soon);
  soon();
}
