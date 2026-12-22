// Opens the app without a network. The writing itself lives in IndexedDB; this
// keeps the code that shows it, and the pictures seen so far.

const APP = 'app';
const MEDIA = 'media';
const MOST_MEDIA = 200;
const PATIENCE_MS = 1500;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (/^\/(?:api|mcp|sync|read|n|draft|widget|widgets\.js|health|oauth|\.well-known)(?:\/|$)/u.test(pathname)) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (pathname.startsWith('/assets/')) event.respondWith(kept(APP, request));
  else if (pathname.startsWith('/media/')) event.respondWith(kept(MEDIA, request));
  else event.respondWith(other(request));
});

/** As the server has it, or as it was here: a network that takes the question and never answers must not keep the page shut. */
async function other(request) {
  const newest = fetch(request);
  const here = await caches.match(request);
  if (!here) return newest;
  const good = newest.then((response) => (response.ok ? response : here), () => here);
  const slow = new Promise((resolve) => { setTimeout(() => resolve(here), PATIENCE_MS); });
  return Promise.race([good, slow]);
}

/** The newest page, or the one kept here when the network is gone or slow, or the server is not up. */
async function page(event) {
  const newest = fetch(event.request).then(async (response) => {
    if (response.ok && response.headers.get('content-type')?.startsWith('text/html')) await keepPage(response.clone());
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
  const here = await cache.match(request);
  if (here) return here;
  const response = await fetch(request);
  // Part of a video is not the video.
  if (response.status === 200) {
    await cache.put(request, response.clone());
    if (name === MEDIA) for (const old of (await cache.keys()).slice(0, -MOST_MEDIA)) await cache.delete(old);
  }
  return response;
}
