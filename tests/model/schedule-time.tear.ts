// The owner chooses another time while the run is under way. Fails today: it goes
// out all the same. Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-time', {
  ops: ['run', 'postpone'],
  rules: ['last-time-counts'],
  width: 2,
});
