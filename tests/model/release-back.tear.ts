// A post is taken back while it is being published again. Fails today: it comes
// back out. Bounds: one post, at most eight steps. See release.world.ts.

import { journey } from './release.world.ts';

export default journey('release-back', {
  slow: true,
  posts: 1,
  ops: ['publish', 'unpublish', 'arrive-first'],
  rules: ['taken-back-stays-back'],
});
