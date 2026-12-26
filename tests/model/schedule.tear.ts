// One thing at a time: the run of the schedule is over before anybody does
// anything else. Then what is due goes out, and nothing that was taken back,
// given another time, written by an agent since it was chosen, or chosen by
// somebody who has lost the right.
//
// Bounds: two posts, at most six steps. What is done while the run is under way
// is in the `schedule-*.tear.ts` files, a rule each. See schedule.world.ts.

import { journey } from './schedule.world.ts';

export default journey('schedule', {
  ops: ['run', 'write', 'cancel', 'postpone', 'agree'],
  rules: ['nothing-unseen-goes-out', 'taken-back-stays-in', 'taken-back-has-no-time', 'last-time-counts', 'what-is-due-goes-out'],
});
