// A page of an earlier version must not open a text with blocks it does not
// know (see BLOCKS). The server turns it away; here is what it does then, and
// what keeps two tabs of different age off the same copy.

import { BLOCKS } from '#core/shared/protocol.ts';
import type { Disk } from './disk.ts';

const KEY = 'renewed';
/** Nobody comes back to a half-written line after this, or not before the new page is needed. */
const FORGOTTEN_MS = 5 * 60_000;

type Field = Pick<HTMLInputElement, 'value' | 'isConnected' | 'closest'>;
let typed: { field: Field; at: number } | null = null;

/** A text keeps every letter by itself. A comment, or the words for a picture, are nowhere until they are sent, and a new page would begin without them. */
export function minds(target: Pick<EventTarget, 'addEventListener'>): void {
  target.addEventListener('input', ({ target: field }) => { if (field && 'value' in field) typed = { field: field as unknown as Field, at: Date.now() }; }, { capture: true });
}
export function halfWritten(focused: unknown, now = Date.now()): boolean {
  if (!typed || now - typed.at > FORGOTTEN_MS || !typed.field.isConnected || !typed.field.value.trim()) return false;
  return typed.field === focused || typed.field.closest('form, dialog, .hang') !== null;
}

let waiting: Promise<boolean> | null = null;
/** As soon as nothing would be lost by it. What is written meanwhile is kept in this browser. */
export function renewSoon(): Promise<boolean> {
  return waiting ??= (async () => {
    while (halfWritten(document.activeElement)) await new Promise((next) => setTimeout(next, 1000));
    waiting = null;
    return renew();
  })();
}

/** Loads the newest page, once a minute at most, and only when there is one. Says whether it does. */
export async function renew(): Promise<boolean> {
  if (Date.now() - Number(sessionStorage.getItem(KEY)) < 60_000) return false;
  const page = await fetch('/', { cache: 'no-store' }).catch(() => null);
  if (!page?.ok || !(await page.clone().text()).includes('id="root"')) return false;
  sessionStorage.setItem(KEY, String(Date.now()));
  // The one kept for a slow network is as old as this.
  if ('caches' in window) await holdPage(page).catch(() => undefined);
  window.location.reload();
  return true;
}

/** Only with its code: a page that opens and finds nothing to run is worse than the one before it. */
async function holdPage(page: Response): Promise<void> {
  const app = await caches.open('app');
  for (const file of new Set((await page.clone().text()).match(/\/assets\/[\w.-]+\.(?:js|css)/gu))) if (!(await app.match(file))) await app.add(file);
  await app.put('/', page);
}

/** A part of the app that is loaded when it is needed. After an update the server no longer has the one this page asks for, so the page is loaded anew. */
export const late = <T>(load: () => Promise<T>, anew = renew): Promise<T> => load().catch(async (error: unknown) => {
  if (await anew()) await new Promise(() => undefined);
  throw error;
});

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
  others.onmessage = ({ data }) => { if (Number(data) > BLOCKS) void renewSoon().then(onOld); };
  others.postMessage(BLOCKS);
}

/** After everything the page began with. The part of the app that asks may itself come later than that. */
export function whenLoaded(run: () => void): void {
  if (document.readyState === 'complete') run(); else window.addEventListener('load', run, { once: true });
}
