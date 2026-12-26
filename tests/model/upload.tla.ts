/**
 * Two uploads of one large file at the edge (`store` in files.ts, `take` and `put` of
 * `BoundBucket` in edge.ts), one reader that finds a file nothing is written of (`find`),
 * two clearings of unused files (`drop`), and the object being rebuilt between any two
 * steps. A write to R2 is one step: an object is there whole or not at all.
 *
 * Bounds: one name, two uploads, one reader, two clearings, one rebuild, one day passing.
 * A temporary object is in use for at most LIFE ticks after it was put; the sweep takes
 * those of BOUND ticks or more. Not here: the code (tests/model/upload.tear.ts takes it on
 * journeys), buckets elsewhere, moving, a removal that R2 refuses (it counts as a rebuild).
 */
type Phase = 'idle' | 'taken' | 'waited' | 'absent' | 'place' | 'note' | 'drop' | 'done' | 'gone';

/** Whether clearings queue behind each other, and `find` waits for them. */
const DROPS_QUEUE = true;
const FIND_WAITS = true;
/** Whether a day-old temporary object is taken away. An object without a row stays: the bucket may be somebody else's too. */
const SWEEPS = true;
const LIFE = 2;
const BOUND = 3;

let a: Phase = 'idle';
let b: Phase = 'idle';
/** The temporary objects, and how old they are. -1: not there. */
let comingA = -1;
let comingB = -1;
/** The object under its own name, and the row that names it: none, one just touched, or one at rest. */
let file = true;
let row: 'none' | 'new' | 'old' = 'old';
/** A reader that found no row. */
let r: 'idle' | 'absent' | 'found' | 'done' | 'gone' = 'idle';
/** Each clearing: not begun, its removal still to come, or over. */
let c1: 'idle' | 'removing' | 'done' = 'idle';
let c2: 'idle' | 'removing' | 'done' = 'idle';
/** Which began last: without a queue that is all `this.dropping` knows. */
let last = 0;
let rebuilds = 0;
let days = 0;
let dayPassed = false;
let lostInUse = false;

const active = (p: Phase) => p !== 'idle' && p !== 'done' && p !== 'gone';
const droppingOver = () => DROPS_QUEUE ? c1 !== 'removing' && c2 !== 'removing' : last === 0 || (last === 1 ? c1 !== 'removing' : c2 !== 'removing');

export const takeA = () => { if (a !== 'idle') return; a = 'taken'; comingA = 0; dayPassed = false; };
export const takeB = () => { if (b !== 'idle') return; b = 'taken'; comingB = 0; dayPassed = false; };
/** `await this.dropping`, then `find`: a row there is touched, else R2 is asked. */
export const lookA = () => {
  if (a !== 'taken' || !droppingOver()) return;
  if (row === 'none') { a = 'absent'; } else { row = 'new'; a = 'drop'; }
};
export const lookB = () => {
  if (b !== 'taken' || !droppingOver()) return;
  if (row === 'none') { b = 'absent'; } else { row = 'new'; b = 'drop'; }
};
export const headA = () => {
  if (a !== 'absent' || (FIND_WAITS && !droppingOver())) return;
  a = file ? 'note' : 'place';
};
export const headB = () => {
  if (b !== 'absent' || (FIND_WAITS && !droppingOver())) return;
  b = file ? 'note' : 'place';
};
export const placeA = () => {
  if (a !== 'place') return;
  if (comingA < 0) { lostInUse = true; a = 'gone'; return; }
  file = true;
  a = 'note';
};
export const placeB = () => {
  if (b !== 'place') return;
  if (comingB < 0) { lostInUse = true; b = 'gone'; return; }
  file = true;
  b = 'note';
};
export const noteA = () => { if (a !== 'note') return; if (row === 'none') row = 'new'; a = 'drop'; };
export const noteB = () => { if (b !== 'note') return; if (row === 'none') row = 'new'; b = 'drop'; };
export const dropTemporaryA = () => { if (a !== 'drop') return; comingA = -1; a = 'done'; };
export const dropTemporaryB = () => { if (b !== 'drop') return; comingB = -1; b = 'done'; };

export const readerLooks = () => {
  if (r !== 'idle' || row !== 'none' || (FIND_WAITS && !droppingOver())) return;
  r = 'absent';
};
export const readerHeads = () => { if (r !== 'absent') return; r = file ? 'found' : 'done'; };
export const readerNotes = () => { if (r !== 'found') return; if (row === 'none') row = 'new'; r = 'done'; };

/** `clear`: what is at rest loses its row at once, and its object after. */
export const clear1 = () => {
  if (c1 !== 'idle') return;
  last = 1;
  dayPassed = false;
  if (row === 'old') { row = 'none'; c1 = 'removing'; } else { c1 = 'done'; }
};
export const clear2 = () => {
  if (c2 !== 'idle') return;
  last = 2;
  dayPassed = false;
  if (row === 'old') { row = 'none'; c2 = 'removing'; } else { c2 = 'done'; }
};
export const remove1 = () => { if (c1 !== 'removing' || (DROPS_QUEUE && last === 1 && c2 === 'removing')) return; file = false; c1 = 'done'; };
export const remove2 = () => { if (c2 !== 'removing' || (DROPS_QUEUE && last === 2 && c1 === 'removing')) return; file = false; c2 = 'done'; };

export const tick = () => {
  if (active(a) && comingA >= LIFE) return;
  if (active(b) && comingB >= LIFE) return;
  if (comingA >= BOUND && comingB >= BOUND) return;
  if (comingA < 0 && comingB < 0) return;
  if (comingA >= 0 && comingA < BOUND) comingA += 1;
  if (comingB >= 0 && comingB < BOUND) comingB += 1;
};
export const sweep = () => {
  if (!SWEEPS) return;
  if (comingA >= BOUND) comingA = -1;
  if (comingB >= BOUND) comingB = -1;
};
/** Everything under way is over, and the next daily round runs. */
export const aDayLater = () => {
  if (days >= 1 || active(a) || active(b) || r === 'absent' || r === 'found' || c1 === 'removing' || c2 === 'removing') return;
  days += 1;
  dayPassed = true;
  if (SWEEPS) { comingA = -1; comingB = -1; }
};

export const rebuild = () => {
  if (rebuilds >= 1) return;
  rebuilds += 1;
  if (active(a)) a = 'gone';
  if (active(b)) b = 'gone';
  if (r === 'absent' || r === 'found') r = 'gone';
  if (c1 === 'removing') c1 = 'done';
  if (c2 === 'removing') c2 = 'done';
};

export const everyRowHasItsFile = () => row === 'none' || file || c1 === 'removing' || c2 === 'removing';
export const nothingInUseIsSwept = () => !lostInUse;
export const noTemporaryIsLeftForGood = () => !(dayPassed && (comingA >= 0 || comingB >= 0));
