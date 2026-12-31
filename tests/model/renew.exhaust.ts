// A browser counts once, by where to reach it or by its session.
// Try both changing, one, or neither, on either side of the limit.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp, NO_PAGES } from '#core/server/app.ts';
import { OWNER } from '#core/server/auth.ts';
import { Folder, openDatabase, readConfig } from '#core/server/machine.ts';
import { to64 } from '#core/server/push.ts';

const ORIGIN = 'https://write.example.com';
const folder = mkdtempSync(join(tmpdir(), 'renew-'));
const here = { zone: 'UTC', tongue: 'en' };
const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
const p256dh = to64(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
const auth = to64(crypto.getRandomValues(new Uint8Array(16)));
const wrong = new Set<string>();
let tried = 0;
try {
  for (const n of [0, 8, 9]) for (const same of [true, false]) for (const moved of [true, false]) {
    const app = createApp(readConfig({ ORIGIN }, folder), { db: openDatabase(':memory:'), ground: new Folder(folder), pages: NO_PAGES });
    try {
      const session = () => app.auth.sessionOf(new Request(ORIGIN, { headers: { cookie: app.auth.startSession(new Request(ORIGIN), OWNER).split(';')[0]! } }))!;
      const first = session();
      const add = (from: string, name: string) => app.reminders.addBrowser(OWNER, from, name, { endpoint: `https://push.example.com/${name}`, p256dh, auth }, here);
      for (let i = 0; i < n; i += 1) app.reminders.addHook(OWNER, `https://example.com/${i}`, here);
      await add(first, 'one');
      const another = !same && moved;
      const full = n === 9 && another;
      const result = await add(same ? first : session(), moved ? 'two' : 'one');
      if (full ? result !== 'many' : !result || result === 'many') wrong.add('a-browser-keeps-its-place');
      if (app.reminders.all(OWNER, first).length !== n + 1 + Number(another && !full)) wrong.add('one-per-browser');
      tried += 1;
    } finally { app.close(); }
  }
} finally { rmSync(folder, { recursive: true, force: true }); }
console.log(`${tried} pairs of subscriptions, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
