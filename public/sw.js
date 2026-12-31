// Opens the app without a network. The writing itself lives in IndexedDB; this
// keeps the code that shows it, and the pictures seen so far. With offline mode on
// (`src/client/sync/offline.ts`) every picture and the rest of the app are here too.

const APP = 'app';
const MEDIA = 'media';
const OFFLINE = 'offline';
const MOST_MEDIA = 200;
const PATIENCE_MS = 1500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  // Offline mode puts by itself what it asks for.
  if (request.method !== 'GET' || request.headers.has('x-offline')) return;
  if (origin !== self.location.origin) {
    if (request.destination === 'image' && origin.startsWith('https:')) event.respondWith(elsewhere(request));
    return;
  }
  if (/^\/(?:api|mcp|sync|read|n|draft|privacy|widget|widgets\.js|health|oauth|\.well-known|welcome|en|zh)(?:\/|$)/u.test(pathname)) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (pathname.startsWith('/assets/')) event.respondWith(kept(APP, request));
  else if (pathname.startsWith('/media/')) event.respondWith(kept(MEDIA, request));
  else if (pathname === '/faces/face-han.css') event.respondWith(listed(request));
  else event.respondWith(other(request));
});

// A reminder, as the server writes it in the form that Safari shows by itself.
self.addEventListener('push', (event) => {
  const { title, body, navigate, tag } = event.data?.json()?.notification ?? {};
  if (title) event.waitUntil(self.registration.showNotification(title, { body, tag, renotify: true, icon: '/icon-180.png', data: { navigate } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data?.navigate ?? '/'));
});
/** In a window that is open already, where there is one: what somebody was at there stays as it is until the app itself goes on. */
async function open(address) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  // Pages for readers, and those lent to a guest, are not the app.
  const app = windows.find((client) => !/^\/(?:read|n|draft|privacy|widget|oauth)(?:\/|$)/u.test(new URL(client.url).pathname));
  if (!app) return self.clients.openWindow(address);
  app.postMessage({ go: address });
  await app.focus();
}

/** As the server has it, or as it was here: a network that takes the question and never answers must not keep the page shut. */
const other = async (request) => unless(request, await caches.match(request));

/** Which files our Chinese letters are in, for a Linux without any (`fitted` in the app). Those a text needed are kept by their names, and are of no use without this. */
async function listed(request) {
  const response = await other(request);
  if (response.ok) await (await caches.open(APP)).put(request, response.clone());
  return response;
}

/** A picture of another site, which is only here with offline mode. One of Unsplash is kept in one size for all, by the name `nameOf` gives it. */
async function elsewhere(request) {
  const { origin, pathname, searchParams } = new URL(request.url);
  const name = !/^https:\/\/(?:[\w-]+\.)?unsplash\.com\//u.test(request.url) ? request.url : `${origin}${pathname}${searchParams.has('rect') ? `?rect=${searchParams.get('rect')}` : ''}`;
  return unless(request, await caches.match(name, { cacheName: OFFLINE, ignoreVary: true }).catch(() => undefined));
}

async function unless(request, here) {
  const newest = fetch(request);
  if (!here) return newest;
  const good = newest.then((response) => (response.ok ? response : here), () => here);
  const slow = new Promise((resolve) => { setTimeout(() => resolve(here), PATIENCE_MS); });
  return Promise.race([good, slow]);
}

/** The newest page, or the one kept here when the network is gone or slow, or the server is not up. That one is for every address, so it is never one of the manual, which may come with its text. */
async function page(event) {
  const newest = fetch(event.request).then(async (response) => {
    if (response.ok && response.headers.get('content-type')?.startsWith('text/html') && !/^\/docs(?:\/|$)/u.test(new URL(event.request.url).pathname)) event.waitUntil(keepPage(response.clone()).catch(() => undefined));
    return response;
  });
  event.waitUntil(newest.catch(() => undefined));
  const here = await caches.match('/', { cacheName: APP });
  if (!here) return newest;
  // What stands in front of a server answers for it when it is gone.
  const good = newest.then((response) => (response.status >= 500 ? here : response), () => here);
  const slow = new Promise((resolve) => { setTimeout(() => resolve(here), PATIENCE_MS); });
  return Promise.race([good, slow]);
}

async function keepPage(response) {
  const app = await caches.open(APP);
  const html = await response.clone().text();
  // Somebody else's page at this address, such as a sign-in in front of it, is not the app.
  if (!html.includes('id="root"')) return;
  // Not before all its code is here, or a line that breaks off now would leave a page that cannot run.
  const files = new Set(html.match(/\/assets\/[\w.-]+\.(?:js|css)/gu));
  for (const file of files) if (!await app.match(file)) await app.add(file);
  await app.add('/theme.js');
  await app.put('/', response);
  // Yesterday's code goes. Fonts, and the sheets that name them, stay the same from one version to the next.
  for (const request of await app.keys()) {
    const { pathname } = new URL(request.url);
    if (/^\/assets\/(?!font-).+\.(?:js|css)$/u.test(pathname) && !html.includes(pathname)) await app.delete(request);
  }
}

/** For files whose name is a hash of what is in them. */
async function kept(name, request) {
  const cache = await caches.open(name);
  // A small one of a picture that is here whole need not be asked for.
  const whole = new URL(request.url).pathname;
  const here = await cache.match(request) ?? await caches.match(whole, { cacheName: OFFLINE, ignoreVary: true });
  if (here) return here;
  const response = await fetch(request).catch(async (error) => { const seen = await cache.match(whole, { ignoreVary: true }); if (seen) return seen; throw error; });
  // Part of a video is not the video.
  if (response.status === 200) {
    await cache.put(request, response.clone());
    if (name === MEDIA) for (const old of (await cache.keys()).slice(0, -MOST_MEDIA)) await cache.delete(old);
  }
  return response;
}
