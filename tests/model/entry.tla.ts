/**
 * One member, who the owner puts out, while her ways in are under way. Signing in with a password
 * takes a while: the row is read, the password stretched, and only then is the session written, so
 * it can be written after she was put out. tla-ts visits every state there is.
 *
 * Covers: a link that is good once, a sign-in that straddles the removal, a line that is open and
 * remembers who is at its end, being put out, being given less.
 * Bounds: one member, one link and one sign-in at a time, two levels, links made at most twice.
 * Not covered: what the code does, which `entry.tear.ts` drives; the owner; passkeys; a request
 * whose body is still on its way, which `entry.test.ts` shows to go through.
 */
type Line = 'none' | 'open';
let left = false;
let link = false;
let linksMade = 0;
/** How often the link that is there has let somebody in. */
let uses = 0;
let session = false;
let checking = false;
let level: 'read' | 'write' = 'write';
let line: Line = 'none';
/** What the server remembers of who is at the other end. */
let remembered: 'read' | 'write' | 'nothing' = 'nothing';

/** Whether she has been answered. Being put out wipes it. */
let answered = false;
let wroteAboveLevel = false;

export const ownerMakesLink = () => {
  if (left || linksMade >= 2) return;
  linksMade += 1;
  link = true;
  uses = 0;
};
export const linkIsUsed = () => {
  if (!link) return;
  link = false;
  uses += 1;
  session = true;
};
export const passwordIsRead = () => {
  if (left || checking) return;
  checking = true;
};
export const passwordWasRight = () => {
  if (!checking) return;
  checking = false;
  session = true;
};
/** A request looks for the session, and then for whoever it says she is. */
export const asksSomething = () => {
  if (!session || left) return;
  answered = true;
};
export const opensLine = () => {
  if (!session || left) return;
  line = 'open';
  remembered = level;
};
export const writesOverLine = () => {
  if (line !== 'open') return;
  if (remembered === 'nothing') {
    if (left || !session) return;
    remembered = level;
  }
  answered = true;
  if (remembered === 'write' && level === 'read') wroteAboveLevel = true;
};
export const isPutOut = () => {
  if (left) return;
  left = true;
  answered = false;
  link = false;
  session = false;
  remembered = 'nothing';
  line = 'none';
};
export const isGivenLess = () => {
  if (left || level === 'read') return;
  level = 'read';
  remembered = 'nothing';
  line = 'none';
};

export const aLinkLetsInOnce = () => uses <= 1;
export const whoIsPutOutIsServedNothing = () => !(left && answered);
export const noLineWritesAboveItsLevel = () => !wroteAboveLevel;
