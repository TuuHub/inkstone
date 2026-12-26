/**
 * Waiting after wrong passwords and wrong keys, while the object at the edge is put to sleep.
 * tla-ts visits every state there is.
 *
 * Covers: a wrong one counted before it is looked at, the wait that doubles up to a longest one, a
 * right one, sleep, which is ten seconds in which nobody asks.
 * Bounds: one address, two free tries, a longest wait of four steps, at most seven wrong ones.
 * One step of time is one sleep.
 * Not covered: the code of `auth.ts`, which `sleep.tear.ts` drives; the limit of a thousand
 * addresses; four being looked at at once; that a count is forgotten after a day.
 */
const FREE = 2;
const LONGEST = 4;
let count = 0;
let wait = 0;
/** What they are by right, whatever the server has. */
let wrong = 0;
let owed = 0;
let cutShort = false;
let forgotten = false;

const after = (n: number) => (n < FREE ? 0 : Math.min(LONGEST, 2 ** (n - FREE)));
const later = () => {
  if (wait > 0) wait -= 1;
  if (owed > 0) owed -= 1;
};

export const guessesWrong = () => {
  if (wait > 0 || wrong >= 7) return;
  if (owed > 0) cutShort = true;
  count += 1;
  wrong += 1;
  wait = after(count);
  owed = after(wrong);
  if (wait < owed) forgotten = true;
};
export const guessesRight = () => {
  if (wait > 0 || wrong === 0) return;
  count = 0;
  wrong = 0;
  owed = 0;
};
export const timePasses = () => {
  if (wait === 0 && owed === 0) return;
  later();
};
/** Ten seconds in which nobody asks, and then the object is built again. */
export const sleeps = () => {
  if (wrong === 0) return;
  later();
};

export const aWaitIsNotCutShort = () => !cutShort;
export const theCountIsNotForgotten = () => !forgotten;
