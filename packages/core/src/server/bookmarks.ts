// What makes it safe to try a new version at Cloudflare, as `earlier.ts` does on a
// machine: before it changes the library, the point in time is noted, and there is
// a way back to it. Cloudflare keeps every change to the database for 30 days, so
// no copy has to be made. Only the database goes back: not the files in the
// bucket, the settings and secrets of the Worker, or which version runs.

import about from '../../../../package.json' with { type: 'json' };
import { BLOCKS } from '../shared/protocol.ts';
import { BUILD, lastRun, type Database } from './db.ts';

/** As long as Cloudflare keeps what was. */
const KEPT_MS = 30 * 24 * 3_600_000;
/** So many of the last updates stay noted. */
const STAY = 5;

export interface Before { at: number; was: string | null; becomes: string; bookmark: string }

/** Which version had the library last, if this one is about to change what it left. */
export function changing(db: Database): { was: string | null } | null {
  const last = lastRun(db);
  return last && last.build !== BUILD && last.needs <= BLOCKS ? { was: last.version } : null;
}

/** To be noted in one with the change, so that neither is there without the other. */
export function note(db: Database, was: string | null, bookmark: string, at = Date.now()): void {
  db.exec('CREATE TABLE IF NOT EXISTS before_updates (at INTEGER NOT NULL, was TEXT, becomes TEXT NOT NULL, bookmark TEXT NOT NULL)');
  db.query('INSERT INTO before_updates (at, was, becomes, bookmark) VALUES (?, ?, ?, ?)').run(at, was, about.version, bookmark);
  db.query('DELETE FROM before_updates WHERE rowid NOT IN (SELECT rowid FROM before_updates ORDER BY rowid DESC LIMIT ?)').run(STAY);
}

/** Those there is still a way back to, the newest first. */
export function noted(db: Database, now = Date.now()): Before[] {
  if (!db.query<{ name: string }, []>("SELECT name FROM pragma_table_info('before_updates')").all().length) return [];
  return db.query<Before, [number]>('SELECT at, was, becomes, bookmark FROM before_updates WHERE at > ? ORDER BY rowid DESC').all(now - KEPT_MS);
}
