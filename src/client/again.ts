// Asking the server again and again whether there is something new. A page that
// was left open is asked for by nobody: the longer no hand was on it and nothing
// came, the longer it waits, and with the first move it looks at once.

const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
/** It waits for this part of the time that nothing happened. */
const PART = 1 / 8;

export interface Again { /** Something came, so more may. */ came(): void; stop(): void }

/** `every`: as often as this while somebody is there. `most`: and never less often than this. */
export function lookAgain(look: () => void, every: () => number, most = 5 * 60_000): Again {
  let stirred = Date.now();
  let looked = stirred;
  let due = 0;
  let timer = 0;
  let over = false;
  const wait = () => {
    window.clearTimeout(timer);
    // What was asked for before may still come.
    if (over) return;
    due = Math.max(Date.now(), looked + Math.max(every(), Math.min(most, (Date.now() - stirred) * PART)));
    timer = window.setTimeout(go, due - Date.now());
  };
  const go = () => {
    looked = Date.now();
    if (document.visibilityState === 'visible') look();
    wait();
  };
  const came = () => { stirred = Date.now(); if (due > looked + every()) wait(); };
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    stirred = Date.now();
    go();
  };
  for (const event of TOUCHES) document.addEventListener(event, came, { passive: true, capture: true });
  document.addEventListener('visibilitychange', back);
  wait();
  return {
    came,
    stop: () => {
      over = true;
      window.clearTimeout(timer);
      for (const event of TOUCHES) document.removeEventListener(event, came, { capture: true });
      document.removeEventListener('visibilitychange', back);
    },
  };
}
