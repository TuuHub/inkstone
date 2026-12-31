// A whole copy of the database every so often, beside it, and with the files in
// a drive elsewhere, if there is one: drive.ts.

import * as sqlite from 'bun:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { BLOCKS } from '../shared/protocol.ts';
import { lastRun, NOT_COPIED, type Database } from './db.ts';
import type { Away } from './drive.ts';
import { DATA } from './machine.ts';

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const NAME = /^\d{4}-\d\d-\d\d\.db$/u;

export interface Plan {
  every: 'day' | 'week' | 'off';
  /** How many stay. Null for all of them. */
  keep: number | null;
}
export interface Copy { name: string; bytes: number; at: string }
const USUAL: Plan = { every: 'day', keep: 14 };
const isPlan = ({ every, keep }: Partial<Plan>): boolean =>
  ['day', 'week', 'off'].includes(every!) && (keep === null || (Number.isInteger(keep) && keep! >= 1 && keep! <= 3650));

/** Copies go to other places, and a key that costs money does not go along. What was there is written over. */
export function withoutKeys(path: string): void {
  const copy = new sqlite.Database(path);
  try {
    copy.exec('PRAGMA journal_mode = DELETE; PRAGMA secure_delete = ON;');
    // One made by an earlier version may lack a table.
    for (const table of NOT_COPIED) if (copy.query("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(table)) copy.exec(`DELETE FROM ${table}`);
  } finally { copy.close(); }
}

/** Whether this version may have it. */
function canOpen(path: string): boolean {
  const db = new sqlite.Database(path, { readonly: true });
  try {
    // An old library may not say which version it needs, but it has a name.
    const named = db.query("SELECT 1 FROM pragma_table_info('about') WHERE name = 'id'").get();
    if (!named || !db.query('SELECT id FROM about').get()) return false;
    return (lastRun(db as unknown as Database)?.needs ?? 0) <= BLOCKS;
  } catch (error) {
    if (error instanceof sqlite.SQLiteError && (error.code === 'SQLITE_CORRUPT' || error.code === 'SQLITE_NOTADB')) return false;
    throw error;
  } finally { db.close(); }
}

export class Backups {
  private clock?: Timer;
  private restoring = false;
  /** Tells one library from the one that took its place. */
  private readonly since = Date.now();

  /** `most`: how many there is room for, whatever the plan says. `takeBack`: puts that database in the place of the one in use, and does away with the file. */
  constructor(private db: Database, private folder = join(DATA, 'backups'), private most = Infinity, readonly drive?: Away, private takeBack?: (path: string) => void) {}

  get plan(): Plan {
    const kept = this.db.query<{ copies: string | null }, []>('SELECT copies FROM about').get()?.copies;
    return kept ? JSON.parse(kept) as Plan : USUAL;
  }

  /** Whether it is a plan that can be kept to. */
  set(change: Partial<Plan>): boolean {
    const { every, keep } = { ...this.plan, ...change };
    if (!isPlan({ every, keep })) return false;
    this.db.query('UPDATE about SET copies = ?').run(JSON.stringify({ every, keep }));
    return true;
  }

  private names = (): string[] => (existsSync(this.folder) ? readdirSync(this.folder).filter((name) => NAME.test(name)).sort() : []);

  /** The last one first. */
  list(): Copy[] {
    return this.names().reverse().map((name) => {
      const { size, mtime } = statSync(join(this.folder, name));
      return { name, bytes: size, at: mtime.toISOString() };
    });
  }

  /** One of them, or nothing when there is none of that name. */
  open = (name: string): Blob | null => (this.names().includes(name) ? Bun.file(join(this.folder, name)) : null);

  /** How all of it stands, for whoever asks. */
  now = () => ({ ...this.plan, copies: this.list(), since: this.since, restores: Boolean(this.takeBack), drive: this.drive?.state() ?? null });

  /** Takes the library back to one of them, once the answer is on its way. The files stay as they are. Whether it began. */
  restore(name: string): boolean {
    if (this.restoring || !this.takeBack || !this.names().includes(name) || this.drive?.state().busy) return false;
    const path = join(this.folder, 'back.db');
    copyFileSync(join(this.folder, name), path);
    // Made by a later version, for one.
    if (!canOpen(path)) { rmSync(path); return false; }
    // Until it is taken back, another request would write over back.db.
    this.restoring = true;
    setTimeout(() => {
      try { this.takeBack!(path); } catch (error) { console.error('Going back failed:', error); }
      finally { this.restoring = false; }
    }, 100);
    return true;
  }

  /** Makes one when it is time for it. */
  run(now = new Date()): string | null {
    const { every, keep } = this.plan;
    const today = now.toISOString().slice(0, 10);
    const last = this.names().at(-1)?.slice(0, 10);
    if (every === 'off' || (last && Date.parse(today) - Date.parse(last) < (every === 'week' ? 7 : 1) * DAY_MS)) return null;
    const path = join(this.folder, `${today}.db`);
    mkdirSync(this.folder, { recursive: true });
    this.db.query('VACUUM INTO ?').run(path);
    withoutKeys(path);
    const stay = Math.min(keep ?? Infinity, this.most);
    if (stay !== Infinity) for (const old of this.names().slice(0, -stay)) rmSync(join(this.folder, old));
    return path;
  }

  /** From now on, for as long as the server is up. */
  begin(): this {
    const run = () => {
      try {
        this.run();
      } catch (error) {
        // A full disk should not take the editor down with it.
        console.error('Backup failed:', error);
      }
      this.drive?.keepTime(new Date(), this.plan.every, this.plan.keep);
    };
    run();
    // Every hour, for a server that is off at midnight.
    this.clock = setInterval(run, HOUR_MS);
    this.clock.unref();
    return this;
  }

  close(): void {
    clearInterval(this.clock);
    this.drive?.close();
  }
}
