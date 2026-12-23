// Whoever chose the time loses the right while the run is under way. Fails today:
// the post goes out. Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-right', {
  by: 'Press',
  ops: ['run', 'lose'],
  rules: ['nothing-goes-out-without-right'],
  width: 2,
});
