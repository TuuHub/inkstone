// A new way in, for whoever can run commands where the server runs. Takes how
// many minutes it is good for, up to a day.
import { Auth, LINK_MINUTES } from '#core/server/auth.ts';
import { openDatabase, readConfig } from '#core/server/machine.ts';
import { opened } from './opened.ts';

const minutes = Math.min(24 * 60, Math.max(1, Number(process.argv[2] ?? LINK_MINUTES) || LINK_MINUTES));
console.log(`Good once, for ${minutes} minutes: ${new Auth(opened(openDatabase), readConfig().origin).makeLink(minutes)}`);
