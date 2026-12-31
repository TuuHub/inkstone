// A time is taken back while the owner is choosing another for the same
// post. Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-picking', {
  ops: ['postpone', 'cancel'],
  rules: ['taken-back-has-no-time'],
  width: 2,
});
