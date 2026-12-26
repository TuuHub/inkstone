/**
 * Something handed out to be brought back once, and soon: the question a passkey signs, the code an
 * app exchanges. At the edge the object is put to sleep when it is left alone, and built again on the
 * same storage. tla-ts visits every state there is.
 *
 * Covers: asking, bringing it back in time, again and late, sleep between any two requests.
 * Bounds: one at a time, asked for at most twice, three steps of time before it is over.
 * Not covered: the code, which `sleep.tear.ts` drives; the limit of a thousand challenges; a request
 * that is being handled, which keeps the object awake; how long sleep takes (none here: the real
 * one takes ten seconds of the time there is).
 */
const LASTS = 3;
/** Whether it is in storage, and not only in memory. */
const KEPT = true;
let asked = 0;
/** Whether whoever asked still holds it, and how old it is. */
let out = false;
let age = 0;
/** What the server has of it. */
let there = false;
let takenTimes = 0;
let refusedInTime = false;
let takenLate = false;

export const asks = () => {
  if (asked >= 2) return;
  asked += 1;
  out = true;
  there = true;
  age = 0;
  takenTimes = 0;
};
export const timePasses = () => {
  if (!out || age > LASTS) return;
  age += 1;
};
export const bringsItBack = () => {
  if (!out) return;
  const good = there && age < LASTS;
  if (good) takenTimes += 1;
  if (good && age >= LASTS) takenLate = true;
  if (!good && takenTimes === 0 && age < LASTS) refusedInTime = true;
  there = false;
};
/** The object is put to sleep. What is in storage stays. */
export const sleeps = () => {
  if (!out) return;
  there = KEPT && there;
};

export const aCeremonyInTimeSucceeds = () => !refusedInTime;
export const aChallengeIsGoodOnce = () => takenTimes <= 1;
export const nothingLateIsTaken = () => !takenLate;
