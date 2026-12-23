// Two publishes of a post are put together at once. Fails today: the one that is
// done last wins, not the one that was asked for last.
// Bounds: one post, at most eight steps. See release.world.ts.

import { journey } from './release.world.ts';

export default journey('release-order', {
  slow: true,
  posts: 1,
  ops: ['edit', 'publish', 'arrive-first', 'arrive-last'],
  rules: ['readers-have-what-was-sent-last'],
});
