// What happened here lately, for whoever looks for a fault, an entry a line:
// when, how bad, in which tab, and what. INFO is where somebody went and what
// was deleted, WARN what the server or the line refused, ERROR what broke. It
// stays in this browser until somebody copies it or puts it into a report, and
// holds no words anybody wrote: a post is its id, an error its name and the
// place in the code.

const KEPT = 'log';
/** The steps are many, and may not push out what went wrong. */
const MOST = { steps: 300, faults: 100 };
const AFTER_MS = 500;
/** Tabs write to one log. */
const tab = Math.random().toString(36).slice(2, 5);

type Level = 'INFO' | 'WARN' | 'ERROR';
type Word = string | number | false | undefined;
const isFault = (line: string): boolean => /^\S+ (?:WARN|ERROR) /u.test(line);
function latest(lines: string[]): string[] {
  let [steps, faults] = [MOST.steps, MOST.faults];
  return lines.toReversed().filter((line) => (isFault(line) ? faults-- : steps--) > 0).toReversed();
}

let fresh: string[] = [];
/** Until it is known whether there is to be one, nothing is written down for good. */
let keeps: boolean | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Lines without a level are from before there were any, and named the browser. */
const read = (): string[] => localStorage.getItem(KEPT)?.split('\n').filter((line) => /^\S+ (?:INFO|WARN|ERROR) /u.test(line)) ?? [];
function put(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!keeps || !fresh.length) return;
  // Where there is no room for it, there is none.
  try { localStorage.setItem(KEPT, latest([...read(), ...fresh]).join('\n')); } catch { /* Nothing to be done. */ }
  fresh = [];
}

function write(level: Level, what: Word[]): void {
  if (keeps === false) return;
  fresh.push([new Date().toISOString(), level.padEnd(5), tab, ...what.filter((word) => word !== false && word !== undefined)].join(' ').replaceAll('\n', ' '));
  fresh = latest(fresh);
  timer ??= setTimeout(put, AFTER_MS);
}
export const note = (...what: Word[]): void => write('INFO', what);
export const warn = (...what: Word[]): void => write('WARN', what);

/** A message may quote what somebody wrote, so whatever it quotes is left out. */
const unquoted = (message: string) => message.replace(/"[^"]*"|'[^']*'|`[^`]*`|“[^”]*”/gu, '…').slice(0, 160);
export function noteError(error: unknown, from = 'error'): void {
  if (!(error instanceof Error)) return write('ERROR', [from, typeof error]);
  // Safari has only the places, Chrome repeats the message above them.
  const places = (error.stack ?? '').split('\n').filter((line) => /:\d+:\d+\)?$/u.test(line)).slice(0, 5).map((line) => line.trim().replace(/https?:\/\/[^/\s]+/u, ''));
  write('ERROR', [from, error.name, unquoted(error.message), ...places.map((place) => `| ${place}`)]);
}
/** One that is lived with. `what` says what came of it. */
export function fault(what: string, error: unknown): void {
  console.error(`${what}:`, error);
  noteError(error, what);
}

/** Whether to write it down. A visitor to a demo has none. */
export function keepLog(yes: boolean): void {
  keeps = yes;
  if (yes) put(); else { fresh = []; localStorage.removeItem(KEPT); }
}
/** To be read, with what is not written down yet: each place in the code on a line of its own, under its error. */
export const logText = (): string => { put(); return latest([...read(), ...fresh]).join('\n').replaceAll(' | ', '\n    '); };

/** So much of it that it fits. The oldest steps go first, and only then what went wrong. */
export function shorter(log: string, fits: (log: string) => boolean): string {
  const entries = log.split(/\n(?! )/u);
  while (entries.length && !fits(entries.join('\n'))) entries.splice(Math.max(0, entries.findIndex((entry) => !isFault(entry))), 1);
  return entries.join('\n');
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const [way] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  note('opened', way?.type, window.location.pathname, import.meta.url.split('/').at(-1));
  window.addEventListener('error', ({ error, message }) => noteError(error ?? new Error(message)));
  window.addEventListener('unhandledrejection', ({ reason }) => noteError(reason, 'rejected'));
  // Before anybody who may keep it from the others.
  window.addEventListener('popstate', (event) => note('step to', (event.state as { __TSR_index?: number } | null)?.__TSR_index, window.location.pathname, (event as { hasUAVisualTransition?: boolean }).hasUAVisualTransition && 'by hand'));
  window.addEventListener('pageshow', ({ persisted }) => { if (persisted) note('shown again'); });
  window.addEventListener('online', () => note('online'));
  window.addEventListener('offline', () => warn('offline'));
  document.addEventListener('visibilitychange', () => { note(document.visibilityState); if (document.hidden) put(); });
  window.addEventListener('pagehide', put);
}
