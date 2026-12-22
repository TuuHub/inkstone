import '@fontsource-variable/inter/index.css';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { api, type Library, type Me } from './api.ts';
import { App } from './App.tsx';
import { GuestDoor } from './Guest.tsx';
import { Authorize } from './Authorize.tsx';
import { DocsDoor } from './Docs.tsx';
import { writeIn } from './look.ts';
import { makeWorld, WorldProvider, type World } from './library.tsx';
import { Login } from './Login.tsx';
import { useRoute } from './route.ts';
import './styles.css';
import { startFiles } from './sync/files.ts';
import { Sync } from './sync/sync.ts';
import { Over } from './ui/Over.tsx';
import { Notes } from './ui/ui.tsx';

/** Somebody was given a link to a note, and that is all they get. */
const lent = /^\/n\/([\w-]+)/u.exec(window.location.pathname)?.[1];
const KEPT = 'library';
/** Opened by an app that wants in. The library stays closed behind it. */
const asksIn = window.location.pathname === '/authorize';

async function openWorld(library: Library): Promise<World> {
  const sync = await Sync.start(`${window.location.origin.replace('http', 'ws')}/sync`);
  startFiles(sync);
  const world = makeWorld(library, sync);
  // Markup kept from an import becomes blocks as soon as there are blocks for it.
  void import('./outside/turn.ts').then(({ keepTurning }) => keepTurning(world));
  await Promise.all([world.glimpses.ready, writeIn(sync.settings.font)]);
  return world;
}

function Root() {
  const [world, setWorld] = React.useState<World | null>(null);
  const [me, setMe] = React.useState<Me | null>(null);
  const [owner, setOwner] = React.useState<Me | null>(null);
  const route = useRoute();

  const start = React.useCallback(async () => {
    if (asksIn) {
      const answer = await api.me();
      setMe(answer.owner ? null : answer);
      setOwner(answer.owner ? answer : null);
      return;
    }
    const kept = localStorage.getItem(KEPT);
    const asked = window.location.pathname !== '/login' ? api.me().catch(() => null) : api.me();
    // Known here already: open from this browser's copy and ask on the way.
    if (kept && window.location.pathname !== '/login') {
      setWorld(await openWorld(JSON.parse(kept) as Library));
      const answer = await asked;
      if (answer?.owner) localStorage.setItem(KEPT, JSON.stringify(answer));
      else if (answer) setMe(answer);
      return;
    }
    const answer = await asked;
    if (!answer) return;
    if (!answer.owner) {
      setMe(answer);
      return;
    }
    localStorage.setItem(KEPT, JSON.stringify(answer));
    setMe(null);
    setWorld(await openWorld(answer as Library));
  }, []);
  React.useEffect(() => { void start(); }, [start]);

  // The session ran out while the page was open.
  React.useEffect(() => world?.sync.subscribe(() => {
    if (world.sync.status === 'signed-out') void api.me().then((answer) => { if (!answer.owner) setMe(answer); });
  }), [world]);

  if (me && route.page === 'docs') return <DocsDoor doc={route.doc} />;
  if (me) return <Login me={me} onIn={() => { if (world) window.location.reload(); else void start(); }} />;
  if (owner) return <Authorize me={owner} />;
  if (!world) return null;
  return <WorldProvider value={world}><App /></WorldProvider>;
}

/** What this page loaded before the worker was there to keep it. */
async function keepApp(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const app = await caches.open('app');
  const files = performance.getEntriesByType('resource').map((entry) => new URL(entry.name))
    .filter((url) => url.origin === window.location.origin && (/^\/(?:assets\/|theme\.js)/u).test(url.pathname));
  for (const file of ['/', ...files.map((url) => url.pathname)]) if (!(await app.match(file))) await app.add(file);
}
if (import.meta.env.PROD && !lent && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void keepApp().catch(() => undefined));
}

createRoot(document.getElementById('root')!).render(<>{lent ? <GuestDoor of={lent} /> : <Root />}<Over /><Notes /></>);
