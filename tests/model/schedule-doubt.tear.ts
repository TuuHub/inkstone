// The owner takes back their yes to what an agent wrote while the run is under
// way, or while a time is being chosen. Once so: it goes out all the same.
// Bounds: two posts, two things at once, at most six steps.

import { journey } from './schedule.world.ts';

export default journey('schedule-doubt', {
  ops: ['run', 'doubt', 'choose', 'agree'],
  rules: ['nothing-doubted-goes-out'],
  width: 2,
});
