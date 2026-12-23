// An agent writes while a time is being chosen. Fails today: choosing waits for
// others first, and then counts what came meanwhile as agreed with.
// Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-choosing', {
  by: null,
  ops: ['choose', 'write', 'run'],
  rules: ['nothing-unseen-goes-out'],
  width: 2,
});
