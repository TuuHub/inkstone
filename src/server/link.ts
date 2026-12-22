// A new way in, for whoever can run commands where the server runs.
import { Auth } from './auth.ts';
import { readConfig } from './config.ts';
import { openDatabase } from './db.ts';

console.log(`Good once, for ten minutes: ${new Auth(openDatabase(), readConfig().origin).makeLink()}`);
