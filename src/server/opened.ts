// A library that cannot be opened is said in a few lines, and not with where in the code it was found.

import { TooNew } from '#core/server/db.ts';

export function opened<Of>(open: () => Of): Of {
  try {
    return open();
  } catch (error) {
    if (!(error instanceof TooNew)) {
      console.error(error instanceof Error && error.cause ? error.message : error);
      process.exit(1);
    }
    console.error(`${error.message}
Start ${error.version ?? 'the later version'} again, or go back to how it was before the update. With Docker:
  docker compose stop
  docker compose run --rm inkstone bun build/server/back.js
  docker compose up -d`);
    process.exit(1);
  }
}
