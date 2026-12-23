/**
 * Going back to a copy, `goBack` in live.ts, step by step: the copy is looked
 * at, the server closed, the library put aside, the copy put in its place and
 * opened, and if that fails the library comes back. Any copy can be chosen: a
 * whole one, one that cannot be read, or one that reads but does not open.
 *
 * Bounds: three ways a copy can be, two goes one after the other.
 * Not here: a stop of the server half way (tests/live.test.ts shows what that
 * does today), and a copy that fails only once the port is taken, which is
 * shown there too. What a copy carries over is in tests/drive.test.ts.
 */
type Copy = 'whole' | 'unreadable' | 'unopenable';
type Step = 'idle' | 'look' | 'close' | 'aside' | 'place' | 'open' | 'back' | 'reopen';
let step: Step = 'idle';
let copy: Copy = 'whole';
/** What lies where the library lies, and what is beside it as before.db. */
let file: 'old' | 'new' | 'none' = 'old';
let before: 'old' | 'none' = 'none';
let isOpen = true;
/** What the open server reads. */
let serves: 'old' | 'new' | 'none' = 'old';
let goes = 0;

export const chooseWhole = () => { if (step !== 'idle' || file !== 'old' || goes >= 2) return; copy = 'whole'; goes += 1; step = 'look'; };
export const chooseUnreadable = () => { if (step !== 'idle' || file !== 'old' || goes >= 2) return; copy = 'unreadable'; goes += 1; step = 'look'; };
export const chooseUnopenable = () => { if (step !== 'idle' || file !== 'old' || goes >= 2) return; copy = 'unopenable'; goes += 1; step = 'look'; };

export const look = () => {
  if (step !== 'look') return;
  step = copy === 'unreadable' ? 'idle' : 'close';
};
export const close = () => {
  if (step !== 'close') return;
  isOpen = false;
  step = 'aside';
};
export const putAside = () => {
  if (step !== 'aside') return;
  before = 'old';
  file = 'none';
  step = 'place';
};
export const putCopy = () => {
  if (step !== 'place') return;
  file = 'new';
  step = 'open';
};
export const open = () => {
  if (step !== 'open') return;
  if (copy === 'unopenable') {
    step = 'back';
    return;
  }
  isOpen = true;
  serves = file;
  // It is the library from now on.
  step = 'idle';
};
export const takeBack = () => {
  if (step !== 'back') return;
  file = before;
  before = 'none';
  step = 'reopen';
};
export const reopen = () => {
  if (step !== 'reopen') return;
  isOpen = true;
  serves = file;
  step = 'idle';
};
/** The next go is on what is the library now. */
export const carryOn = () => {
  if (step !== 'idle' || file !== 'new') return;
  file = 'old';
  serves = 'old';
  before = 'none';
};

export const aBrokenCopyLeavesTheLibrary = () => step !== 'idle' || copy === 'whole' || (file === 'old' && serves === 'old');
export const theServerIsUpAfterwards = () => step !== 'idle' || isOpen;
export const itReadsWhatLiesThere = () => !isOpen || serves === file;
export const theLibraryIsNeverLost = () => file === 'old' || before === 'old' || (step === 'idle' && serves !== 'none');
export const nothingBesideItAfterAFailedGo = () => step !== 'idle' || copy === 'whole' || goes > 1 || before === 'none';
