import { Live } from './live.ts';
import { readConfig } from './machine.ts';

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
const live = new Live(readConfig);
const { app, server } = live;
console.log(`${app.store.settings.name} is on ${app.config.origin} (port ${server.port})`);
if (!app.auth.passkeys() && !app.auth.passwords()) console.log(`Sign in within ten minutes: ${app.auth.makeLink()}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    live.close();
    process.exit(0);
  });
}
