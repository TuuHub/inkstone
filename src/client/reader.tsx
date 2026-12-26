// The manual by itself, for whoever comes to read it: no library, no sign-in,
// and none of their code. Every other address opens the app.

import { RouterProvider } from '@tanstack/react-router';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { tongue } from '#core/shared/words.ts';
import { DocsDoor, ready } from './Docs.tsx';
import { read, root, router, useRoute } from './route.ts';
import { Over } from '#ui/Over.tsx';
import { Notes } from './ui/ui.tsx';

function Reader() {
  const route = useRoute();
  const leaves = route.page !== 'docs';
  React.useEffect(() => { if (leaves) window.location.reload(); }, [leaves]);
  return leaves ? null : <DocsDoor doc={route.doc} />;
}

document.documentElement.lang = tongue;
root.update({ component: Reader });
const first = read(router.matchRoutes(router.latestLocation).at(-1));
// The page may have come with the text in it. It is taken over once the same can be put there.
if (first.page === 'docs') await ready(first.doc);
// Before it has found its page the router draws nothing, and what came with the page would be gone for a moment.
await router.load();
createRoot(document.getElementById('root')!).render(<><RouterProvider router={router} /><Over /><Notes /></>);
