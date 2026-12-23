// An agent writes while the run of the schedule is under way. Fails today: the
// second post is judged as it stood when the run began.
// Bounds: two posts, two things at once, at most six steps. See schedule.world.ts.

import { journey } from './schedule.world.ts';

export default journey('schedule-unseen', {
  ops: ['run', 'write'],
  rules: ['nothing-unseen-goes-out'],
  width: 2,
});
