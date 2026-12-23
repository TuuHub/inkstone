// The owner takes a post back while the run is under way. Fails today: it goes
// out all the same. Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-back', {
  ops: ['run', 'cancel'],
  rules: ['taken-back-stays-in'],
  width: 2,
});
