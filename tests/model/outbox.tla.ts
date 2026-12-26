/**
 * The way of a change to a record: from the queue on this disk, over a line that
 * may be cut, into the log of the server, and back as its word that it is there.
 * Two tabs share the queue. Either may be closed, and the server may stop, at
 * any moment. tla-ts visits every state there is.
 *
 * Covers: a change sent again after a lost answer, a change that goes out from
 * the other tab, catching up after a cut by the number of the last change seen,
 * and what somebody else writes meanwhile.
 * Bounds: two changes of this browser, one of somebody else, two tabs, and at
 * most two messages on the way in each direction.
 * Not here: both tabs on the line at once, each with its own, as the app has it;
 * here one holds it at a time. Nor texts (Yjs merges them), a change gone on
 * with before it is sent, refusals, a server put back to an older copy. This is
 * the protocol alone; sync.tear.ts takes the code itself on journeys.
 */

/** 1 and 2 are written here, 3 by somebody else. */
type Id = 1 | 2 | 3;

/** What the server logged, in order: the number of a change is its place. */
let log: Id[] = [];
/** The queue on disk, which both tabs read. */
let queue: Id[] = [];
/** Written so far. */
let written: Id[] = [];
/** The number each tab has caught up to, and what it has seen. */
let numberOne = 0;
let numberTwo = 0;
let seenOne: Id[] = [];
let seenTwo: Id[] = [];
/** Which tab holds the line. 0: nobody. */
let line = 0;
/** On the way to the server, and back: a number, and what has it. */
let up: Id[] = [];
let down: number[] = [];
/** Whether the server was ever given what it had. */
export let again = false;

const has = (list: Id[], id: Id) => list.indexOf(id) >= 0;

export const write = (id: 1 | 2) => {
  if (has(written, id)) return;
  written = [...written, id];
  queue = [...queue, id];
};
/** Somebody else: straight into the log, and told over the line. */
export const another = () => {
  if (has(log, 3) || down.length >= 2) return;
  log = [...log, 3];
  if (line !== 0) down = [...down, log.length];
};

/** A tab comes with the number it has, and is told all that came after. */
export const connect = (tab: 1 | 2) => {
  if (line !== 0) return;
  line = tab;
  const number = tab === 1 ? numberOne : numberTwo;
  for (let at = number + 1; at <= log.length; at += 1) down = [...down, at];
};
/** The oldest that waits and is not on its way. */
export const send = () => {
  if (line === 0 || up.length >= 2) return;
  const next = queue.filter((id) => !has(up, id));
  if (next.length === 0) return;
  up = [...up, next[0]!];
};
export const take = () => {
  if (up.length === 0 || down.length >= 2) return;
  const id = up[0]!;
  up = up.slice(1);
  if (has(log, id)) {
    again = true;
    down = [...down, log.indexOf(id) + 1];
    return;
  }
  log = [...log, id];
  down = [...down, log.length];
};
export const hear = () => {
  if (down.length === 0 || line === 0) return;
  const at = down[0]!;
  down = down.slice(1);
  const id = log[at - 1]!;
  queue = queue.filter((one) => one !== id);
  if (line === 1) {
    if (at <= numberOne) return;
    numberOne = at;
    seenOne = [...seenOne, id];
  } else {
    if (at <= numberTwo) return;
    numberTwo = at;
    seenTwo = [...seenTwo, id];
  }
};

/** The line is cut, or the tab is closed, or the server stops: what was on the way is gone. */
export const cut = () => {
  line = 0;
  up = [];
  down = [];
};

export const nothingIsLost = () => written.every((id) => has(queue, id) || has(log, id));
export const nothingIsAppliedTwice = () => log.every((id, at) => log.indexOf(id) === at);
export const noNumberIsPassedOver = () => log.slice(0, numberOne).every((id) => has(seenOne, id)) && log.slice(0, numberTwo).every((id) => has(seenTwo, id));
// Reached:
