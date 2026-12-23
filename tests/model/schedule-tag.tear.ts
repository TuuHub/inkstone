// An agent that may not publish renames a tag of a waiting post. Fails today:
// the new name goes out with it. Bounds: two posts, one thing at a time.

import { journey } from './schedule.world.ts';

export default journey('schedule-tag', {
  ops: ['run', 'rename'],
  rules: ['no-new-name-unseen'],
});
