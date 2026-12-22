// A whole copy of the database every so often, beside it. Copy the data folder
// somewhere else and the copies go along.

import * as sqlite from 'bun:sqlite';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import type { Database } from './db.ts';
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

export class Backups {
  /** `most`: how many there is room for, whatever the plan says. */
  constructor(private db: Database, private folder = join(DATA, 'backups'), private most = Infinity) {}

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

  /** Makes one when it is time for it. */
  run(now = new Date()): string | null {
    const { every, keep } = this.plan;
    const today = now.toISOString().slice(0, 10);
    const last = this.names().at(-1)?.slice(0, 10);
    if (every === 'off' || (last && Date.parse(today) - Date.parse(last) < (every === 'week' ? 7 : 1) * DAY_MS)) return null;
    const path = join(this.folder, `${today}.db`);
    mkdirSync(this.folder, { recursive: true });
    this.db.query('VACUUM INTO ?').run(path);
    // Copies go to other places, and a key that costs money does not go along. What was there is written over.
    const copy = new sqlite.Database(path);
    try { copy.exec('PRAGMA journal_mode = DELETE; PRAGMA secure_delete = ON; DELETE FROM speech_keys;'); } finally { copy.close(); }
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
    };
    run();
    // Every hour, for a server that is off at midnight.
    setInterval(run, HOUR_MS).unref();
    return this;
  }
}
