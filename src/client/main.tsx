import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { bodyId } from '#core/shared/model.ts';
import { t, tongue } from '#core/shared/words.ts';
import { answers } from './answers.ts';
import { api, patiently, type Library, type Me } from './api.ts';
import { App, keepUnsent } from './App.tsx';
import { GuestPage } from './Guest.tsx';
import { Authorize } from './Authorize.tsx';
import { DocsDoor } from './Docs.tsx';
import { writeIn } from './look.ts';
import { makeReader, makeWorld, WorldProvider, type World } from './library.tsx';
import { watchKeyboard } from './keyboard.ts';
import { isNew, Login } from './Login.tsx';
import { keepLog, noteError } from './log.ts';
import { catchStray } from './stray.ts';
import { forgetPrefs, hearPrefs, prefer, prefs, turn } from './prefs.ts';
import { KIND, onChosen, remember } from './screen.ts';
import { watchHere } from './reminders.ts';
import { readyWith } from './pass.ts';
import { openReport, Report, reportsFrom } from './Report.tsx';
import { go, root, router, to, useRoute } from './route.ts';
import { keepPlace, openFirst } from './start.ts';
import { startFiles } from './sync/files.ts';
import { startOffline } from './sync/offline.ts';
import { mender } from './sync/mend.ts';
import { minds, whenLoaded } from './sync/renew.ts';
import { Sync } from './sync/sync.ts';
import { Over } from '#ui/Over.tsx';
import { Button, focusPressed, Notes } from './ui/ui.tsx';

/** Somebody was given a link to a note, and that is all they get. */
const lent = /^\/n\/([\w-]+)/u.exec(window.location.pathname)?.[1];
const KEPT = 'library';
/** Which build of the app kept it. What another one kept may look otherwise than this one takes for granted. */
const KEPT_BY = 'library-by';
const keep = (answer: Me) => { localStorage.setItem(KEPT, JSON.stringify(answer)); localStorage.setItem(KEPT_BY, import.meta.url); };
/** How long the first opening after an update waits for a new answer before it makes do with the one kept. */
const RENEWS_MS = 4000;
const whoIs = ({ person }: Me) => person?.id ?? 'owner';
/** Opened by an app that wants in. The library stays closed behind it. */
const asksIn = window.location.pathname === '/authorize';

onChosen((name, value) => prefer({ [KIND]: { ...prefs()[KIND], [name]: value } }));
// Up to version 0.1 this lay in the browser alone.
const folds = localStorage.getItem('folds');
if (folds) { turn(JSON.parse(folds) as string[], true); localStorage.removeItem('folds'); }

async function openWorld(library: Library, entered = false): Promise<World> {
  keepLog(!library.demo);
  reportsFrom(library);
  const reader = makeReader(library);
  const sync = await Sync.start(`${window.location.origin.replace('http', 'ws')}/sync`, mender(reader.schema), library.person?.id);
  sync.onPrefs(hearPrefs);
  startFiles(sync);
  startOffline(sync);
  watchHere(sync);
  const world = makeWorld(library, sync, reader);
  // Markup kept from an import becomes blocks as soon as there are blocks for it.
  void import('./outside/turn.ts').then(({ keepTurning }) => keepTurning(world));
  readyWith((id, lang) => {
    const post = sync.posts.find((one) => one.id === id);
    if (!post) return undefined;
    const held = sync.open(bodyId(post, lang ?? post.lang));
    // The page holds it by then.
    void held.ready.finally(() => window.setTimeout(held.release, 1000));
    return held.ready;
  });
  await Promise.all([world.glimpses.ready, writeIn(prefs().font ?? sync.settings.font)]);
  await openFirst(world, entered);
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
      const answer = await patiently(api.me);
      if (!answer.in || isNew(answer)) return stop(answer);
      // Who gets in is the owner's to say.
      if (!answer.owner) return window.location.assign('/');
      setOwner(answer);
      return letIn();
    }
    const kept = localStorage.getItem(KEPT);
    // With a copy here nothing waits for the answer. Without one there is nothing to show before it.
    const asked = kept && window.location.pathname !== '/login' ? api.me().catch(() => null) : patiently(api.me);
    // Known here already: open from this browser's copy and ask on the way.
    if (kept && window.location.pathname !== '/login') {
      const before = JSON.parse(kept) as Library;
      const early = localStorage.getItem(KEPT_BY) === import.meta.url ? null : await Promise.race([asked, new Promise<null>((late) => window.setTimeout(late, RENEWS_MS, null))]);
      const opened = await openWorld(early?.in && !isNew(early) && whoIs(early) === whoIs(before) ? early as Library : before);
      setWorld(opened);
      const answer = await asked;
      if (answer?.in) {
        keep(answer);
        if (whoIs(answer) !== whoIs(before) && !isNew(answer)) return window.location.reload();
      }
      if (answer && !answer.in) void keepUnsent(opened);
      if (answer && (!answer.in || isNew(answer))) stop(answer);
      return;
    }
    const answer = await asked;
    if (!answer) return;
    if (!answer.in || isNew(answer)) return stop(answer);
    keep(answer);
    // This browser knows nothing of them yet. Without an answer it begins as it does for everybody.
    const likes = await Promise.race([api.prefs().catch(() => null), new Promise<null>((late) => window.setTimeout(late, RENEWS_MS, null))]);
    if (likes) {
      hearPrefs(likes);
      if (remember(likes)) return window.location.reload();
    }
    setWorld(await openWorld(answer as Library, true));
    letIn();
  }, []);
  const [broken, setBroken] = React.useState<{ why: unknown } | null>(null);
  React.useEffect(() => { start().catch((why: unknown) => setBroken({ why })); }, [start]);
  if (broken) throw broken.why;

  // The session ran out while the page was open.
  React.useEffect(() => world?.sync.subscribe(() => {
    if (world.sync.status === 'signed-out') void api.me().then((answer) => {
      if (!answer.in) { void keepUnsent(world); return stop(answer); }
      // Somebody else came in through another tab. This one still has the copy of who was here before.
      if (answer.person?.id !== world.library.person?.id) { keep(answer); window.location.reload(); }
    });
  }), [world]);

  // Whoever comes in now need not be who was here before: nothing of theirs is shown first.
  const enter = React.useCallback(() => {
    // Whoever signed in at that address goes to where there is something to see.
    if (window.location.pathname === '/login') go(to.shelf(), 'replace');
    localStorage.removeItem(KEPT);
    forgetPrefs();
    if (world) window.location.reload();
    else void start();
  }, [world, start]);
  const leave = React.useCallback(() => setDoor(null), []);
  // The manual is for everybody, so it does not wait to hear who this is.
  const [known] = React.useState(() => localStorage.getItem(KEPT) !== null);
  if (route.page === 'docs' && (door ? !door.open : !world && !known)) return <DocsDoor doc={route.doc} />;
  return (
    <>
      {(!door || door.open) && (owner ? <Authorize me={owner} /> : world && <WorldProvider value={world}><App /></WorldProvider>)}
      {door && (door.me.demo && !door.me.in ? <Away /> : <Login me={door.me} open={door.open} onIn={enter} onGone={leave} />)}
    </>
  );
}

/** Nobody has a copy of the demo here, or not any more: back to where one is made (demo/landing). */
function Away() {
  React.useEffect(() => window.location.replace(`/${tongue}`), []);
  return null;
}

/** What this page loaded before the worker was there to keep it. */
async function keepApp(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const app = await caches.open('app');
  const files = performance.getEntriesByType('resource').map((entry) => new URL(entry.name))
    .filter((url) => url.origin === window.location.origin && (/^\/(?:assets\/|theme\.js)/u).test(url.pathname));
  // And what it only loads when somebody goes there.
  const later = [...document.querySelectorAll<HTMLLinkElement>('link[rel=later]')].map((link) => new URL(link.href));
  // The page itself last: one without its code would not open.
  for (const file of new Set([...[...files, ...later].map((url) => url.pathname), '/'])) if (!(await app.match(file))) await app.add(file);
}
if (import.meta.env.PROD && !lent && 'serviceWorker' in navigator) {
  whenLoaded(() => void keepApp().catch(() => undefined));
}

document.documentElement.lang = tongue;
/** Where not even the frame of the app can be drawn. What was written is kept, and is there the next time. */
const Broken = () => <div className="blank"><p>{t('Did not load')}</p><div className="blank-ways"><Button onClick={() => openReport(true)}>{t('Report a problem')}</Button><Button kind="plain" onClick={() => window.location.reload()}>{t('Try again')}</Button></div></div>;
root.update({ component: Root, errorComponent: Broken });
if (!lent) keepPlace();
watchKeyboard();
focusPressed();
minds(document);
catchStray(window);
createRoot(document.getElementById('root')!, { onCaughtError: (error) => { console.error(error); noteError(error, 'page broke'); } }).render(
  <QueryClientProvider client={answers}>
    {lent ? <GuestPage of={lent} /> : <RouterProvider router={router} />}
    <Over />
    <Report />
    <Notes />
  </QueryClientProvider>,
);
