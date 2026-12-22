import { Backups } from './backup.ts';
import type { Config } from './config.ts';
import { openDatabase, readConfig, start } from './machine.ts';

/** What is wrong with the settings is said in a line, and not with where in the code it was found. */
function settled(): Config {
  try {
    return readConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

const config = settled();
const db = openDatabase();
const { app, server } = start(config, { db, backups: new Backups(db).begin() });
console.log(`${app.store.settings.name} is on ${app.config.origin} (port ${server.port})`);
if (!app.auth.passkeys() && !app.auth.passwords()) console.log(`Sign in within ten minutes: ${app.auth.makeLink()}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void server.stop(true);
    db.close();
    process.exit(0);
  });
}
