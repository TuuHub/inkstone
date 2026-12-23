// The owner takes back a post that has something in its way, while the run is
// under way. Fails today: the trouble is written back over it, and brings the
// time back. Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-trouble', {
  untitled: true,
  ops: ['run', 'cancel'],
  rules: ['taken-back-has-no-time'],
  width: 2,
});
