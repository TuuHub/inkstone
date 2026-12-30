// Being called while Inkstone is shut: what this browser has to do for it, and
// telling the server when there is somebody before the page, who needs no calling.

import { tongue } from '#core/shared/words.ts';
import { api } from './api.ts';
import { router } from './route.ts';
import type { Sync } from './sync/sync.ts';

const STAY_MS = 2 * 60_000;
const AGAIN_MS = 30_000;

export const whence = () => ({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, tongue });

/** The worker is only there in the app as it is built. */
export const canPush = (): boolean => import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** On an iPhone and an iPad only an app on the Home Screen may. */
export const wantsHome = (): boolean => 'GestureEvent' in window && navigator.maxTouchPoints > 1 && !('PushManager' in window);

const worker = () => navigator.serviceWorker.getRegistration('/');
const subscribed = async () => (canPush() ? await (await worker())?.pushManager.getSubscription() ?? null : null);
/** Whether the browser still takes part. People take it back in its settings, where nobody tells the server. */
export const isSubscribed = async (): Promise<boolean> => canPush() && Notification.permission === 'granted' && await subscribed() !== null;

/** 'blocked' when they or their browser do not want it, 'away' where whoever made the browser cannot be reached. `key`: by which it knows the server. */
export async function remindHere(key: string): Promise<{ id: string } | 'blocked' | 'away'> {
  if (await Notification.requestPermission() !== 'granted') return 'blocked';
  const { pushManager } = await navigator.serviceWorker.ready;
  // One of a server that was here before is of no use to this one.
  await (await pushManager.getSubscription())?.unsubscribe();
  const made = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => null);
  if (!made) return 'away';
  const { p256dh = '', auth = '' } = made.toJSON().keys ?? {};
  try {
    return await api.addWay({ kind: 'push', endpoint: made.endpoint, p256dh, auth, ...whence() });
  } catch (error) {
    await made.unsubscribe();
    throw error;
  }
}
export const forgetHere = async (): Promise<void> => void await (await subscribed())?.unsubscribe();

/** Says that somebody is there, for as long as they are. */
export function watchHere(sync: Sync): void {
  let touched = Date.now();
  let told = 0;
  const look = () => {
    const now = Date.now();
    const is = document.visibilityState === 'visible' && document.hasFocus() && now - touched < STAY_MS;
    if (is ? now - told < AGAIN_MS : told === 0) return;
    if (sync.tellAwake({ is, ...whence() })) told = is ? now : 0;
  };
  const touch = () => { touched = Date.now(); look(); };
  for (const event of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) window.addEventListener(event, touch, { passive: true, capture: true });
  window.addEventListener('blur', look);
  window.addEventListener('focus', touch);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') touch(); else look(); });
  window.setInterval(look, 5_000);
  // Whoever tapped a reminder is brought here, where the app is open already.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent<{ go?: unknown } | null>) => {
      const url = typeof data?.go === 'string' ? URL.parse(data.go, window.location.href) : null;
      if (url?.origin === window.location.origin) void router.navigate({ href: `${url.pathname}${url.hash}` });
    });
  }
}
