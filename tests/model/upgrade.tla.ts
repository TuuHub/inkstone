/**
 * An update at Cloudflare, one that is rolled back, and the way back that
 * bookmarks.ts and /back in edge.ts add. A library, the version that is
 * deployed, what was written, and what is kept of how it was.
 *
 * Version 1 is the one that ran. The new one is good or bad, and may or may not
 * put something in the library that version 1 would damage (BLOCKS). A bad one
 * damages what is written when it first opens the library.
 *
 * What the docs promise, taken as given: a bookmark is the whole database as it
 * was, for 30 days; going back takes a restart and answers with a bookmark to
 * undo it; only the database goes back.
 *
 * Bounds: two writes, two deploys (the new one and one more), two restores, two
 * places in the list where the code has five, age in three steps (the last is
 * past 30 days). The owner keeps the line that undoes a restore.
 * Not here: files and secrets (they do not go back), alarms, the object stopping
 * half way (the change and its note are one transaction), a bookmark that
 * cannot be had (the update goes on without).
 */
type Way = 'none' | 'restore' | 'copy';
/** 'none': Cloudflare as before. 'copy': a machine, where earlier.ts copies. 'restore': with bookmarks.ts. */
const WAY = 'restore' as Way;
/** How long what is kept lasts: from this age on it is gone. A machine's copy does not age. */
const GONE = 2;
const DEPLOYS = 2;

let kind: 'unreleased' | 'good' | 'bad' = 'unreleased';
let raises = false;
let deployed = 1;
let ran = 1;
let deploys = 0;
let restores = 0;
/** What is written, as bits: 1 the first, 2 the second. The library, which of them are damaged in it, and what it needs. */
let written = 0;
let lib = 0;
let need = 0;
let hurt = 0;
/** The newest kept, and the one before it. -1: nothing there. */
let one = -1;
let oneNeed = 0;
let oneHurt = 0;
let two = -1;
let twoNeed = 0;
let twoHurt = 0;
/** What is whole in any of what a restore can be undone with, as bits. */
let undo = 0;
let age = 0;
/** What there was when the bad one came to it. */
let atUpdate = -1;

const blocks = (version: number) => (version === 2 && raises ? 1 : 0);

export const releaseGood = () => { if (kind !== 'unreleased') return; kind = 'good'; };
export const releaseBad = () => { if (kind !== 'unreleased') return; kind = 'bad'; };
export const itRaises = () => { if (kind === 'unreleased' || raises || deploys > 0) return; raises = true; };
export const deployNew = () => { if (kind === 'unreleased' || deployed === 2 || deploys >= DEPLOYS) return; deployed = 2; deploys += 1; };
export const rollBack = () => { if (deployed === 1 || deploys >= DEPLOYS) return; deployed = 1; deploys += 1; };

/** The object starts with another version than had the library last, and may open it. */
export const open = () => {
  if (deployed === ran || need > blocks(deployed)) return;
  if (WAY === 'restore' || WAY === 'copy') {
    two = one; twoNeed = oneNeed; twoHurt = oneHurt;
    one = lib; oneNeed = need; oneHurt = hurt;
    age = 0;
  }
  if (deployed === 2) {
    if (blocks(2) > need) need = blocks(2);
    if (kind === 'bad') { hurt = lib; if (atUpdate === -1) atUpdate = lib; }
  }
  ran = deployed;
};

export const write = () => {
  if (deployed !== ran || need > blocks(deployed) || written >= 3) return;
  const bit = written % 2 === 0 ? 1 : 2;
  if (written >= 2 && bit === 2) return;
  written += bit;
  lib += bit;
};

export const timePasses = () => { if (WAY !== 'restore' || age >= GONE || (one === -1 && undo === 0)) return; age += 1; };

const union = () => {
  const first = has(undo, 1) || whole(lib, hurt, 1);
  const second = has(undo, 2) || whole(lib, hurt, 2);
  undo = (first ? 1 : 0) + (second ? 2 : 0);
};
/** POST /back?to= the newest, or the one before. The list is in the library, so it goes back too. */
export const goBack = () => {
  if (WAY === 'none' || one === -1 || age >= GONE || restores >= 2) return;
  union();
  lib = one; need = oneNeed; hurt = oneHurt;
  ran = need > 0 ? 2 : 1;
  one = two; oneNeed = twoNeed; oneHurt = twoHurt;
  two = -1;
  restores += 1;
};
export const goBackFurther = () => {
  if (WAY === 'none' || two === -1 || age >= GONE || restores >= 2) return;
  union();
  lib = two; need = twoNeed; hurt = twoHurt;
  ran = need > 0 ? 2 : 1;
  one = -1; two = -1;
  restores += 1;
};

const has = (kept: number, bit: number) => kept !== -1 && (bit === 1 ? kept % 2 === 1 : kept >= 2);
const whole = (kept: number, damaged: number, bit: number) => has(kept, bit) && !has(damaged, bit);
const isKept = (bit: number) => whole(lib, hurt, bit) || (age < GONE && (has(undo, bit) || whole(one, oneHurt, bit) || whole(two, twoHurt, bit)));
/** Version 1 can run: on the library as it is, or on something that can be gone back to. */
const oneCanRun = () => (hurt === 0 && need === 0) || (age < GONE && ((one !== -1 && oneHurt === 0 && oneNeed === 0) || (two !== -1 && twoHurt === 0 && twoNeed === 0)));
const newCanRun = () => kind === 'good';

/** Within the 30 days: after them there is nothing to hold anyone to. */
export const nothingWrittenIsLost = () => age >= GONE || ((!has(written, 1) || isKept(1)) && (!has(written, 2) || isKept(2)));
export const thereIsAlwaysAWayToRun = () => age >= GONE || oneCanRun() || newCanRun();
export const aBadUpdateCanBeUndone = () => age >= GONE || atUpdate === -1 || oneCanRun();
