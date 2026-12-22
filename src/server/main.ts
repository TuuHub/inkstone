import { backUpDaily } from './backup.ts';
import { openDatabase, readConfig, start } from './machine.ts';

const db = openDatabase();
const { app, server } = start(readConfig(), { db });
backUpDaily(db);
console.log(`${app.store.settings.name} is on ${app.config.origin} (port ${server.port})`);
if (!app.auth.passkeys() && !app.auth.passwords()) console.log(`Sign in within ten minutes: ${app.auth.makeLink()}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void server.stop(true);
    db.close();
    process.exit(0);
  });
}
