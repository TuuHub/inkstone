/**
 * One thing an agent asked for, from wants.ts: the owner says yes or no, at any
 * moment and as often as they like, the server stops and comes back, the agent
 * is sent away, and what came of it is forgotten after a while and asked anew.
 * A yes takes the row in one statement, so that is one step here. Doing it and
 * writing down what came of it are two, and the server may stop in between.
 *
 * Bounds: one row, one agent, two yeses that were taken, one stop.
 * Not here: what is done (tests/model/wants.tear.ts takes the class itself on
 * journeys), several rows, the limit of twenty, what the agent hears.
 *
 * A stop between doing and writing down puts it to the owner again, as wants.ts
 * says it does. Their second yes then does it a second time.
 */
type State = 'none' | 'waits' | 'doing' | 'done' | 'failed' | 'no';
let row: State = 'none';
let isAgentThere = true;
/** Whether the server has a run of it under way, and how far that got. */
let isRunning = false;
let hasDone = false;
let yeses = 0;
let effects = 0;
let stops = 0;
/** Of this row since it was put: whether the owner agreed, or said no. */
let agreed = false;
let refused = false;

let doneUnasked = false;
let doneAfterNo = false;
let ranTwice = false;

export const ask = () => {
  if (!isAgentThere || row !== 'none') return;
  row = 'waits';
  agreed = false;
  refused = false;
};
export const yes = () => {
  if (row !== 'waits' || !isAgentThere || yeses >= 2) return;
  row = 'doing';
  if (isRunning) ranTwice = true;
  isRunning = true;
  hasDone = false;
  agreed = true;
  yeses += 1;
};
export const no = () => {
  if (row !== 'waits') return;
  row = 'no';
  refused = true;
};
/** The run does what was asked. */
export const act = () => {
  if (!isRunning || hasDone) return;
  hasDone = true;
  effects += 1;
  if (!agreed) doneUnasked = true;
  if (refused) doneAfterNo = true;
};
/** And writes down how it went. A run that fails ends here too, having done nothing. */
export const worked = () => {
  if (!isRunning || !hasDone) return;
  isRunning = false;
  if (row === 'doing') row = 'done';
};
export const failed = () => {
  if (!isRunning || hasDone) return;
  isRunning = false;
  if (row === 'doing') row = 'failed';
};
export const restart = () => {
  if (stops >= 1) return;
  stops += 1;
  isRunning = false;
  if (row === 'doing') row = 'waits';
};
export const sendAway = () => {
  isAgentThere = false;
  row = 'none';
};
export const forget = () => {
  if (row === 'done' || row === 'failed' || row === 'no') row = 'none';
};

export const nothingWithoutAYes = () => !doneUnasked;
export const nothingAfterANo = () => !doneAfterNo;
export const oneRunAtATime = () => !ranTwice;
export const onceForEachYes = () => effects <= yeses;
export const twiceOnlyAfterAStop = () => stops > 0 || effects <= yeses;
export const nothingStaysDoing = () => row !== 'doing' || isRunning;
