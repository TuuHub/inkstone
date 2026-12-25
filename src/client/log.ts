// What happened here lately, for whoever looks for a fault: where somebody
// went and how, what was deleted, what broke. It stays in this browser until it
// is copied out of the settings, and holds no words anybody wrote: a post is
// its id, an error its name and the place in the code.

const KEPT = 'log';
const MOST = 400;
const AFTER_MS = 500;
/** Tabs write to one log. */
const tab = Math.random().toString(36).slice(2, 5);

let fresh: string[] = [];
/** Until it is known whether there is to be one, nothing is written down for good. */
let keeps: boolean | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const read = (): string[] => localStorage.getItem(KEPT)?.split('\n') ?? [];
function put(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!keeps || !fresh.length) return;
  // Where there is no room for it, there is none.
  try { localStorage.setItem(KEPT, [...read(), ...fresh].slice(-MOST).join('\n')); } catch { /* Nothing to be done. */ }
  fresh = [];
}

export function note(...what: (string | number | false | undefined)[]): void {
  if (keeps === false) return;
  fresh.push([new Date().toISOString(), tab, ...what.filter((word) => word !== false && word !== undefined)].join(' ').replaceAll('\n', ' '));
  fresh = fresh.slice(-MOST);
  timer ??= setTimeout(put, AFTER_MS);
}

/** A message may quote what somebody wrote, so whatever it quotes is left out. */
const unquoted = (message: string) => message.replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/gu, '…').slice(0, 160);
export function noteError(error: unknown, from = 'error'): void {
  if (!(error instanceof Error)) return note(from, typeof error);
  // Safari has only the places, Chrome repeats the message above them.
  const places = (error.stack ?? '').split('\n').filter((line) => /:\d+:\d+\)?$/u.test(line)).slice(0, 5).map((line) => line.trim().replace(/https?:\/\/[^/\s]+/u, ''));
  note(from, error.name, unquoted(error.message), ...places.map((place) => `| ${place}`));
}

/** Whether to write it down. A visitor to a demo has none. */
export function keepLog(yes: boolean): void {
  keeps = yes;
  if (yes) put(); else { fresh = []; localStorage.removeItem(KEPT); }
}
export const logText = (): string => { put(); return read().join('\n'); };

if (typeof document !== 'undefined') {
  const [way] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  note('opened', way?.type, window.location.pathname, `${window.innerWidth}x${window.innerHeight}`, matchMedia('(display-mode: standalone)').matches && 'as an app', import.meta.url.split('/').at(-1), navigator.userAgent);
  window.addEventListener('error', ({ error, message }) => noteError(error ?? new Error(message)));
  window.addEventListener('unhandledrejection', ({ reason }) => noteError(reason, 'rejected'));
  // Before anybody who may keep it from the others.
  window.addEventListener('popstate', (event) => note('step to', (event.state as { __TSR_index?: number } | null)?.__TSR_index, window.location.pathname, (event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition && 'by hand'));
  window.addEventListener('pageshow', ({ persisted }) => { if (persisted) note('shown again'); });
  for (const kind of ['online', 'offline']) window.addEventListener(kind, () => note(kind));
  document.addEventListener('visibilitychange', () => { note(document.visibilityState); if (document.hidden) put(); });
  window.addEventListener('pagehide', put);
}
