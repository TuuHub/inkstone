// The site says no to a release that another has taken the place of. Fails
// today: it is failed then, and no longer replaced.
// Bounds: two posts, at most eight steps. See release.world.ts.

import { journey } from './release.world.ts';

export default journey('release-replaced', {
  deaf: true,
  ops: ['publish', 'unpublish', 'refuse'],
  rules: ['what-was-replaced-stays-replaced'],
});
