// Publishing, publishing again, going back and taking back, while publishes are
// still being put together. Readers have one whole version of a post, or none,
// and the post says which.
//
// Bounds: two posts, at most eight steps. What went wrong once when things cross
// is in the `release-*.tear.ts` files, a rule each. See release.world.ts.

import { journey } from './release.world.ts';

export default journey('release', {
  slow: true,
  ops: ['edit', 'publish', 'unpublish', 'restore', 'arrive-first', 'arrive-last'],
  rules: ['readers-have-one-whole-version', 'no-post-is-there-twice', 'the-post-says-what-readers-have', 'one-at-a-time-is-on-its-way'],
});
