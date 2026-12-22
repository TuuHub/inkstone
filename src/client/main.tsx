import '@fontsource-variable/inter/index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { answers } from './answers.ts';
import { api, type Library, type Me } from './api.ts';
import { App } from './App.tsx';
import { GuestDoor } from './Guest.tsx';
import { Authorize } from './Authorize.tsx';
import { DocsDoor } from './Docs.tsx';
import { writeIn } from './look.ts';
import { makeReader, makeWorld, WorldProvider, type World } from './library.tsx';
import { isNew, Login } from './Login.tsx';
import { root, router, useRoute } from './route.ts';
import './styles.css';
import { startFiles } from './sync/files.ts';
import { mender } from './sync/mend.ts';
import { Sync } from './sync/sync.ts';
import { Over } from './ui/Over.tsx';
import { Notes } from './ui/ui.tsx';

/** Somebody was given a link to a note, and that is all they get. */
const lent = /^\/n\/([\w-]+)/u.exec(window.location.pathname)?.[1];
const KEPT = 'library';
/** Opened by an app that wants in. The library stays closed behind it. */
const asksIn = window.location.pathname === '/authorize';

async function openWorld(library: Library): Promise<World> {
  const reader = makeReader(library);
  const sync = await Sync.start(`${window.location.origin.replace('http', 'ws')}/sync`, mender(reader.schema), library.person?.id);
  startFiles(sync);
  const world = makeWorld(library, sync, reader);
  // Markup kept from an import becomes blocks as soon as there are blocks for it.
  void import('./outside/turn.ts').then(({ keepTurning }) => keepTurning(world));
  await Promise.all([world.glimpses.ready, writeIn(sync.settings.font)]);
  return world;
}

function Root() {
  const [world, setWorld] = React.useState<World | null>(null);
  /** Who is at the door, while there is one: over the app once that is open. */
  const [door, setDoor] = React.useState<{ me: Me; open: boolean } | null>(null);
  const stop = (me: Me) => setDoor({ me, open: false });
  const letIn = () => setDoor((now) => now && { ...now, open: true });
  const [owner, setOwner] = React.useState<Me | null>(null);
  const route = useRoute();

  const start = React.useCallback(async () => {
    if (asksIn) {
      const answer = await api.me();
      if (!answer.in || isNew(answer)) return stop(answer);
      // Who gets in is the owner's to say.
      if (!answer.owner) return window.location.assign('/');
      setOwner(answer);
      return letIn();
    }
    const kept = localStorage.getItem(KEPT);
    const asked = window.location.pathname !== '/login' ? api.me().catch(() => null) : api.me();
    // Known here already: open from this browser's copy and ask on the way.
    if (kept && window.location.pathname !== '/login') {
      setWorld(await openWorld(JSON.parse(kept) as Library));
      const answer = await asked;
      if (answer?.in) {
        localStorage.setItem(KEPT, JSON.stringify(answer));
        if ((answer.person?.id ?? 'owner') !== ((JSON.parse(kept) as Library).person?.id ?? 'owner') && !isNew(answer)) return window.location.reload();
      }
      if (answer && (!answer.in || isNew(answer))) stop(answer);
      return;
    }
    const answer = await asked;
    if (!answer) return;
    if (!answer.in || isNew(answer)) return stop(answer);
    localStorage.setItem(KEPT, JSON.stringify(answer));
    setWorld(await openWorld(answer as Library));
    letIn();
  }, []);
  React.useEffect(() => { void start(); }, [start]);

  // The session ran out while the page was open.
  React.useEffect(() => world?.sync.subscribe(() => {
    if (world.sync.status === 'signed-out') void api.me().then((answer) => {
      if (!answer.in) return stop(answer);
      // Somebody else came in through another tab. This one still has the copy of who was here before.
      if (answer.person?.id !== world.library.person?.id) { localStorage.setItem(KEPT, JSON.stringify(answer)); window.location.reload(); }
    });
  }), [world]);

  // Whoever comes in now need not be who was here before: nothing of theirs is shown first.
  const enter = React.useCallback(() => { localStorage.removeItem(KEPT); if (world) window.location.reload(); else void start(); }, [world, start]);
  const leave = React.useCallback(() => setDoor(null), []);
  if (door && !door.open && route.page === 'docs') return <DocsDoor doc={route.doc} />;
  return (
    <>
      {(!door || door.open) && (owner ? <Authorize me={owner} /> : world && <WorldProvider value={world}><App /></WorldProvider>)}
      {door && <Login me={door.me} open={door.open} onIn={enter} onGone={leave} />}
    </>
  );
}

/** What this page loaded before the worker was there to keep it. */
async function keepApp(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const app = await caches.open('app');
  const files = performance.getEntriesByType('resource').map((entry) => new URL(entry.name))
    .filter((url) => url.origin === window.location.origin && (/^\/(?:assets\/|theme\.js)/u).test(url.pathname));
  // And what it only loads when somebody goes there.
  const later = [...document.querySelectorAll<HTMLLinkElement>('link[rel=prefetch]')].map((link) => new URL(link.href));
  for (const file of new Set(['/', ...[...files, ...later].map((url) => url.pathname)])) if (!(await app.match(file))) await app.add(file);
}
if (import.meta.env.PROD && !lent && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void keepApp().catch(() => undefined));
}

root.update({ component: Root });
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={answers}>
    {lent ? <GuestDoor of={lent} /> : <RouterProvider router={router} />}
    <Over />
    <Notes />
  </QueryClientProvider>,
);
