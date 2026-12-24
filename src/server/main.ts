import { join } from 'node:path';

import { Live } from '#core/server/live.ts';
import { readConfig } from '#core/server/machine.ts';
import { opened } from './opened.ts';

/** What is wrong with the settings is said in a line, and not with where in the code it was found. */
function settled(): void {
  try {
    readConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

settled();
// Built or not, it lies two folders deep.
const live = opened(() => new Live(readConfig, undefined, { dist: join(import.meta.dir, '../../dist') }));
const { app, server } = live;
console.log(`${app.store.settings.name} is on ${app.config.origin} (port ${server.port})`);
if (!app.auth.passkeys() && !app.auth.passwords()) console.log(`Sign in within ten minutes: ${app.auth.makeLink()}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    live.close();
    process.exit(0);
  });
}
