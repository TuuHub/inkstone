import { createApp } from './app.ts';
import { backUpDaily } from './backup.ts';
import { readConfig } from './config.ts';

const app = createApp(readConfig());
const server = app.start();
backUpDaily(app.store.db);
console.log(`${app.store.settings.name} is on ${app.config.origin} (port ${server.port})`);
if (!app.auth.passkeys()) console.log(`Sign in within ten minutes: ${app.auth.makeLink()}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void server.stop(true);
    app.store.db.close();
    process.exit(0);
  });
}
