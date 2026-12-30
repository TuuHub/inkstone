// A board as a reader gets it: what another browser drew of it stands in the page
// already, and here it is only looked at (view.ts). What it takes to draw one is
// ten times as large, and is fetched only to hold the board against how it was.

import type { Reach } from '../src/drawn.ts';
import { chinese, dress, look, run, tell } from './view.ts';

/** The styles of what was drawn (parts/build.ts), so that nothing that draws comes along. */
declare const __DRAWN_CSS__: string;
/** How long it waits for its letters before it says that it is there. */
const PATIENCE = 4000;

// Said before the page has loaded: this one says itself when it is there to be seen (widgets/src/frame.ts).
(window as unknown as { __draws?: Promise<void> }).__draws = Promise.resolve();
dress(__DRAWN_CSS__);

// Shut in as it is, it cannot ask for the page that draws by itself: that one may be only for whoever holds it.
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; held?: unknown } | null>) => {
  if (source === parent && data?.type === 'inkstone-widget' && typeof data.held === 'string') tell('whole');
});

/** Called by the page as soon as what was drawn stands in it, so that it is never seen in another place. */
(window as unknown as { __shown: (all: Reach, pages: Record<string, string>) => void }).__shown = (all, pages) => {
  const box = document.querySelector<HTMLElement>('.inkboard')!;
  const graph = box.querySelector<HTMLElement>('.x6-graph')!;
  const shown = graph.querySelector('.x6-graph-svg-viewport')!;
  const { fit, ready } = look(box, {
    all: () => all,
    size: (width, height) => { Object.assign(graph.style, { width: `${width}px`, height: `${height}px` }); },
    put: (s, x, y) => { shown.setAttribute('transform', `matrix(${s},0,0,${s},${x},${y})`); },
  });
  for (const place of graph.querySelectorAll<HTMLElement>('[data-runs]')) {
    run(place, pages[place.dataset.runs!] ?? '', place.title);
    place.removeAttribute('title');
  }
  fit();
  ready();
  const late = new Promise((done) => { setTimeout(done, PATIENCE); });
  void Promise.race([chinese(box.textContent ?? '').then(() => document.fonts.ready), late]).then(() => { tell('drawn', { board: true }); });
};
