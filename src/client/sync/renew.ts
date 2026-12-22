// A page of an earlier version must not open a text with blocks it does not
// know (see BLOCKS). The server turns it away; here is what it does then, and
// what keeps two tabs of different age off the same copy.

import { BLOCKS } from '../../shared/protocol.ts';
import type { Disk } from './disk.ts';

const KEY = 'renewed';

/** Loads the newest page, once a minute at most, and only when there is one. */
export async function renew(): Promise<void> {
  if (Date.now() - Number(sessionStorage.getItem(KEY)) < 60_000) return;
  const page = await fetch('/', { cache: 'no-store' }).catch(() => null);
  if (!page?.ok || !(await page.clone().text()).includes('id="root"')) return;
  sessionStorage.setItem(KEY, String(Date.now()));
  // The one kept for a slow network is as old as this.
  if ('caches' in window) await (await caches.open('app')).put('/', page).catch(() => undefined);
  window.location.reload();
}

/** `onOld`: a newer page is at work on the same copy, and this one could not be loaded again. */
export async function staysNew(disk: Disk, onOld: () => void): Promise<void> {
  const known = await disk.get<number>('blocks') ?? 0;
  if (known > BLOCKS) {
    await renew();
    onOld();
    return;
  }
  if (known < BLOCKS) await disk.set('blocks', BLOCKS);
  const others = new BroadcastChannel('inkstone-blocks');
  others.onmessage = ({ data }) => { if (Number(data) > BLOCKS) void renew().then(onOld); };
  others.postMessage(BLOCKS);
}
