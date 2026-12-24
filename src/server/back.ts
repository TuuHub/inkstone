// The way back after an update, for an earlier version that a later one's
// library is too new for. What was written since is kept beside it.
import { DATA } from '#core/server/machine.ts';
import { goBackBefore } from '#core/server/earlier.ts';

try {
  console.log(`The library is as it was in ${goBackBefore(DATA)}. The one that was here is backups/before.db.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
