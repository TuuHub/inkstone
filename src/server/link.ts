// A new way in, for whoever can run commands where the server runs. Takes how
// many minutes it is good for, up to a day.
import { Auth, LINK_MINUTES } from './auth.ts';
import { readConfig } from './config.ts';
import { openDatabase } from './db.ts';

const minutes = Math.min(24 * 60, Math.max(1, Number(process.argv[2] ?? LINK_MINUTES) || LINK_MINUTES));
console.log(`Good once, for ${minutes} minutes: ${new Auth(openDatabase(), readConfig().origin).makeLink(minutes)}`);
