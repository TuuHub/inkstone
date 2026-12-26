/**
 * The one alarm of the object at the edge, and a post with a time, while the
 * object falls asleep, people come or do not, the setting is wrong for a while,
 * another job of the alarm throws, and publishing goes wrong for a while or for
 * good. tla-ts visits every state there is.
 *
 * This is the rule, not the code: `edge.ts` `alarm` and `schedule.ts` `send` are
 * followed by hand. `alarm.tear.ts` takes the code itself on journeys.
 *
 * Bounds: one post, two tries (the code has four waits), time only as before and
 * after the post's own. Not covered: releases on their way, the platform's own
 * retries (they matter once `alarm` throws, see alarm.mistakes.ts), storage that
 * cannot set an alarm.
 */
type Post = 'none' | 'later' | 'due' | 'out' | 'told';
type Alarm = 'none' | 'soon' | 'atTime';
type Publishing = 'works' | 'fails for now' | 'fails for good';
let post: Post = 'none';
let alarm: Alarm = 'none';
let publishing: Publishing = 'works';
let isAsleep = true;
let isWrong = false;
/** A setting goes wrong once. One that did so again and again could keep anything from ever happening. */
let hasBeenWrong = false;
let isOtherBroken = false;
/** How often publishing has gone wrong: kept with the post. */
let tries = 0;
/** How often the platform has tried an alarm again that threw. */
// @ts-expect-error Only a mistake that is planted here counts them.
let retried = 0;

export const schedule = () => {
  if (post !== 'none' || isWrong) return;
  post = 'later';
  alarm = 'atTime';
  isAsleep = false;
};
/** @fair */
export const timeComes = () => {
  if (post !== 'later') return;
  post = 'due';
};
export const moveLater = () => {
  if (post !== 'due' || isWrong) return;
  post = 'later';
  // The alarm that was set for the earlier time stays, and rings early.
  alarm = 'soon';
};
export const sleep = () => {
  if (isAsleep) return;
  isAsleep = true;
};
export const visit = () => {
  if (isWrong) return;
  isAsleep = false;
  if (post === 'due') alarm = 'soon';
  else if (post === 'later' && alarm === 'none') alarm = 'atTime';
};
export const settingGoesWrong = () => {
  if (hasBeenWrong) return;
  hasBeenWrong = true;
  isWrong = true;
  isAsleep = true;
};
/** @fair */
export const settingIsPutRight = () => {
  if (!isWrong) return;
  isWrong = false;
  isAsleep = true;
};
export const otherJobBreaks = () => {
  isOtherBroken = true;
};
export const publishingBreaks = () => {
  if (publishing === 'works' && post !== 'out') publishing = 'fails for now';
};
export const publishingBreaksForGood = () => {
  if (post !== 'out') publishing = 'fails for good';
};
/** @fair */
export const publishingMends = () => {
  if (publishing !== 'fails for now') return;
  publishing = 'works';
};

/** The platform rings: the alarm is taken out before anything runs. @fair */
export const ring = () => {
  if (alarm === 'none' || (alarm === 'atTime' && post === 'later')) return;
  alarm = 'none';
  isAsleep = false;
  if (isWrong) {
    alarm = 'soon';
    return;
  }
  if (isOtherBroken) alarm = 'soon';
  if (post === 'due') {
    if (publishing === 'works') post = 'out';
    else if (tries >= 2) post = 'told';
    else {
      tries += 1;
      alarm = 'soon';
    }
  }
  if (post === 'later') alarm = 'atTime';
};

export const aPostThatWaitsHasAnAlarm = () => (post !== 'later' && post !== 'due') || alarm !== 'none';

// @ts-expect-error The comment under it asks for it.
const isSettled = () => post === 'out' || post === 'told' || post === 'later';
/** With nobody visiting: it goes out, or somebody is told. @leadsTo isSettled */
export const aDuePostIsNotLeftSilent = () => post === 'due';
