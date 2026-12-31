// Two requests arrive before the first copy is taken back. Each can name
// either of two days or a missing day. The next request comes after the handoff.

import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Backups } from '#core/server/backup.ts';
import { openDatabase } from '#core/server/machine.ts';
import { until } from '../fakes.ts';

const folder = mkdtempSync(join(tmpdir(), 'restore-'));
const db = openDatabase(':memory:');
const days = ['2026-03-01.db', '2026-03-02.db'];
const choices = [...days, '2026-03-03.db'];
const wrong = new Set<string>();
try {
  const saved = new Backups(db, folder);
  for (const name of days) {
    db.query('UPDATE about SET id = ?').run(name);
    saved.run(new Date(name.slice(0, 10)));
  }
  for (const first of choices) for (const next of choices) {
    const taken: string[] = [];
    const backups = new Backups(db, folder, Infinity, undefined, (path) => {
      const copy = new Database(path, { readonly: true });
      try { taken.push(copy.query<{ id: string }, []>('SELECT id FROM about').get()!.id); } finally { copy.close(); }
    });
    const answers = [backups.restore(first), backups.restore(next)];
    const count = answers.filter(Boolean).length;
    await until(() => taken.length === count, 'the copies asked for');
    if (answers[0] !== days.includes(first) || answers[1] !== (!days.includes(first) && days.includes(next))) wrong.add('wrong-request');
    if (taken[0] !== [first, next].find((name) => days.includes(name))) wrong.add('wrong-copy');
    if (!backups.restore(days[0]!)) wrong.add('cannot-try-again');
    else await until(() => taken.length === count + 1, 'another copy');
  }
} finally { db.close(); rmSync(folder, { recursive: true, force: true }); }
console.log(`9 pairs of restore requests, ${wrong.size} wrong`, [...wrong]);
process.exit(wrong.size ? 1 : 0);
