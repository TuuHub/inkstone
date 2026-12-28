// A way in for whoever is on the server: for the first of all, or with a name for somebody who lost their passkey.

import { join } from 'node:path';

import { Members } from './members.ts';
import { settings } from './settings.ts';

const name = process.argv[2];
const members = new Members(join(process.env.DATA_DIR ?? 'data/previews', 'door.db'));
const person = name ? members.list().find((one) => one.name === name) : null;
if (name && !person) throw new Error(`Nobody is called ${name}. There are: ${members.list().map((one) => one.name).join(', ') || 'none'}`);
console.log(`${settings().door}/join#${members.makeLink(person?.id ?? null)}`);
members.close();
