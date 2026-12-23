/**
 * How one post's publishes have to decide, when others are asked while they are
 * put together: two publishes, one after the other was asked for, and the owner
 * who takes the post back at any moment. Each publish that gets there makes a
 * release, and the site may say no to the first of them at any time.
 *
 * This is the rule, not the code: what was asked for later, or taking it back,
 * makes a publish that is still on its way give up, and what was replaced stays
 * so. The code does neither yet, and that is found on the code itself by the
 * `release-*.tear.ts` journeys.
 *
 * Bounds: one post, two publishes, one taking back, every order. Not covered:
 * the watch of the page, trying again, other posts.
 */
type Asked = 'not' | 'waiting' | 'over';
type State = 'none' | 'sent' | 'failed' | 'replaced';
let first: Asked = 'not';
let second: Asked = 'not';
/** Which publish may still go out: a later one, or taking back, ends the turn of those before. */
let turn = 0;
/** What readers have: nothing, or what the first or the second publish was of. */
let readers = 0;
let isTakenBack = false;
let releaseOfFirst: State = 'none';
let releaseOfSecond: State = 'none';
let wasReplaced = false;

export const askFirst = () => {
  if (first !== 'not' || second !== 'not') return;
  first = 'waiting';
  turn = 1;
  isTakenBack = false;
};
export const askSecond = () => {
  if (first === 'not' || second !== 'not') return;
  second = 'waiting';
  turn = 2;
  isTakenBack = false;
};
export const firstArrives = () => {
  if (first !== 'waiting') return;
  first = 'over';
  if (turn !== 1) return;
  readers = 1;
  releaseOfFirst = 'sent';
};
export const secondArrives = () => {
  if (second !== 'waiting') return;
  second = 'over';
  if (turn !== 2) return;
  readers = 2;
  if (releaseOfFirst !== 'none') {
    releaseOfFirst = 'replaced';
    wasReplaced = true;
  }
  releaseOfSecond = 'sent';
};
export const takeBack = () => {
  if (isTakenBack || first === 'not') return;
  isTakenBack = true;
  turn = 0;
  readers = 0;
  if (releaseOfFirst !== 'none') {
    releaseOfFirst = 'replaced';
    wasReplaced = true;
  }
  if (releaseOfSecond !== 'none') releaseOfSecond = 'replaced';
};
export const siteRefusesFirst = () => {
  if (releaseOfFirst !== 'sent') return;
  releaseOfFirst = 'failed';
};

export const takenBackStaysBack = () => !isTakenBack || readers === 0;
export const whatWasAskedLastIsNotUndone = () => !(second === 'over' && !isTakenBack) || readers === 2;
export const whatWasReplacedStaysReplaced = () => !wasReplaced || releaseOfFirst === 'replaced';
export const oneAtATimeIsOnItsWay = () => !(releaseOfFirst === 'sent' && releaseOfSecond === 'sent');
