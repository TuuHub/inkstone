// A right that is lost before the run: what was chosen by it stays in. One thing
// at a time. Bounds: two posts, at most six steps. See schedule.world.ts.

import { journey } from './schedule.world.ts';

export default journey('schedule-lost', {
  by: 'Press',
  ops: ['run', 'lose'],
  rules: ['nothing-goes-out-without-right', 'what-is-due-goes-out'],
});
