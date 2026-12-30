/**
 * How a run of the schedule has to decide, for one post whose time has come,
 * behind others that go out first. Its owner and an agent that may not publish
 * act at any moment. tla-ts visits every state there is.
 *
 * This is the rule, not the code: the post is looked at when it is its turn, and
 * again after others were asked. The code does not do that yet, and what it does
 * instead is found on the code itself by the `schedule-*.tear.ts` journeys.
 *
 * Bounds: one post, one run, every order. Not covered: tags, a time that is being
 * chosen, something in the way, waiting for half a sentence, a second run.
 */
type Phase = 'idle' | 'queued' | 'asking' | 'over' | 'out';
type Due = 'now' | 'later' | 'none';
let phase: Phase = 'idle';
let due: Due = 'now';
/** Whether whoever chose the time may still publish. */
let mayPublish = true;
/** Whether what is written has been seen by somebody who may publish. */
let isSeen = true;
let isHeld = false;
/** Whether the owner has taken back that it was seen, since it was last looked at. */
let isDoubted = false;
/** Whether the owner has taken it back, or chosen another time. */
let isTakenBack = false;
let isRightLost = false;
/** What was read before others were asked. */
let tookSeen = true;

let wentUnseen = false;
let wentUnasked = false;
let wentWithoutRight = false;
let wentDoubted = false;

export const begin = () => {
  if (phase !== 'idle' || due !== 'now') return;
  phase = 'queued';
};
/** The post is looked at when it is its turn, not when the run began. */
export const look = () => {
  if (phase !== 'queued') return;
  if (due !== 'now' || !mayPublish || isHeld) {
    phase = 'over';
    return;
  }
  tookSeen = isSeen;
  isDoubted = false;
  phase = 'asking';
};
/** Others have answered. In between anybody may have done anything. */
export const leave = () => {
  if (phase !== 'asking') return;
  phase = 'over';
  if (due !== 'now' || !mayPublish || isDoubted) return;
  phase = 'out';
  due = 'none';
  wentUnseen = !tookSeen;
  wentUnasked = isTakenBack;
  wentWithoutRight = isRightLost;
  wentDoubted = isDoubted;
};

export const agentWrites = () => {
  isSeen = false;
  if (due !== 'none') isHeld = true;
};
export const ownerAgrees = () => {
  isSeen = true;
  isHeld = false;
  isDoubted = false;
};
/** What they agreed to is to be looked at again. */
export const ownerDoubts = () => {
  if (due === 'none') return;
  isSeen = false;
  isHeld = true;
  isDoubted = true;
};
export const ownerCancels = () => {
  if (due === 'none') return;
  due = 'none';
  isHeld = false;
  isTakenBack = true;
};
export const ownerPostpones = () => {
  if (due !== 'now') return;
  due = 'later';
  isSeen = true;
  isHeld = false;
  isTakenBack = true;
};
export const rightIsLost = () => {
  mayPublish = false;
  isRightLost = true;
};

export const nothingUnseenGoesOut = () => !wentUnseen;
export const nothingDoubtedGoesOut = () => !wentDoubted;
export const nothingUnaskedGoesOut = () => !wentUnasked;
export const nothingGoesOutWithoutRight = () => !wentWithoutRight;
