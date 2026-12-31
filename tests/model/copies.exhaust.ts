// Take away the end of a copy, one SQLite page at a time. None of those
// copies should start a restore or throw. The whole one still has to work.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Backups } from '#core/server/backup.ts';
import { openDatabase } from '#core/server/machine.ts';

const folder = mkdtempSync(join(tmpdir(), 'copies-'));
const db = openDatabase(':memory:');
const wrong = new Set<string>();
let tried = 0;
try {
  const name = '2026-03-01.db';
  const path = join(folder, name);
  new Backups(db, folder).run(new Date('2026-03-01'));
  const all = readFileSync(path);
  const size = db.query<{ page_size: number }, []>('PRAGMA page_size').get()!.page_size;
  for (let end = 0; end <= all.length; end += size) {
    writeFileSync(path, all.subarray(0, end));
    const copies = new Backups(db, folder, Infinity, undefined, () => undefined);
    try {
      if (copies.restore(name) !== (end === all.length)) wrong.add(end === all.length ? 'lost-copy' : 'short-copy');
    } catch { wrong.add('could-not-read'); }
    tried += 1;
  }
} finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
console.log(`${tried} lengths of a copy, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
