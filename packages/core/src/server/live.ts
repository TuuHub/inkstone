// The server as it runs on a machine: with copies of its library, and able to
// go back to one of them without being started again by hand.

import * as sqlite from 'bun:sqlite';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { App } from './app.ts';
import { Backups } from './backup.ts';
import type { Config } from './config.ts';
import { Drive } from './drive.ts';
import { keepBefore } from './earlier.ts';
import { DATA, openDatabase, start } from './machine.ts';

const FILES = ['', '-wal', '-shm'];
const bring = (from: string, to: string) => { for (const end of FILES) if (existsSync(from + end)) renameSync(from + end, to + end); };
/** All of what was there goes first: what SQLite keeps beside a library must never lie beside another. */
export const move = (from: string, to: string) => { for (const end of FILES) rmSync(to + end, { force: true }); bring(from, to); };

/** Whether it is a library at all, and in one piece. */
export function isWhole(path: string): boolean {
  try {
    const db = new sqlite.Database(path, { readonly: true });
    try { return db.query<{ quick_check: string }, []>('PRAGMA quick_check(1)').get()?.quick_check === 'ok' && Boolean(db.query('SELECT id FROM about').get()); } finally { db.close(); }
  } catch { return false; }
}

/**
 * What belongs to this server and is in no copy, so that nobody is sent away for having gone back.
 * And a new name: a browser gives a library it knows whatever that has lost, and would undo all of this.
 * One it does not know it asks about first.
 */
export function carryOver(from: string, to: string): void {
  openDatabase(to).close();
  const db = new sqlite.Database(to);
  try {
    db.query('ATTACH ? AS old').run(from);
    db.exec(`INSERT OR IGNORE INTO speech_keys (maker, key) SELECT maker, key FROM old.speech_keys;
      INSERT OR IGNORE INTO locked_keys (name, key) SELECT name, key FROM old.locked_keys;
      INSERT OR IGNORE INTO model_keys (maker, key, locked) SELECT maker, key, locked FROM old.model_keys;
      INSERT OR IGNORE INTO ways SELECT * FROM old.ways WHERE person = 'owner';
      INSERT INTO push_key SELECT key FROM old.push_key;
      DELETE FROM link_key;
      INSERT INTO link_key SELECT key FROM old.link_key;
      INSERT OR REPLACE INTO reminded (person, zone, tongue) SELECT person, zone, tongue FROM old.reminded WHERE person = 'owner';
      INSERT OR IGNORE INTO sessions (hash, expires_at, device, created_at, seen_at, person) SELECT hash, expires_at, device, created_at, seen_at, person FROM old.sessions WHERE person = 'owner';
      UPDATE about SET id = lower(hex(randomblob(8)));`);
  } finally { db.close(); }
}

export class Live {
  app!: App;
  server!: Bun.Server<unknown>;
  backups!: Backups;
  private db!: ReturnType<typeof openDatabase>;
  private file: string;
  private before: string;
  /** Lies there while the library is on its way from one place to the other. */
  private going: string;

  constructor(private config: () => Config, private folder = DATA, private rest: { port?: number; dist?: string | null } = {}) {
    this.file = join(folder, 'inkstone.db');
    mkdirSync(join(folder, 'backups'), { recursive: true });
    this.before = join(folder, 'backups', 'before.db');
    this.going = join(folder, 'backups', 'going');
    // It stopped while it went back, before the copy was in its place.
    if (existsSync(this.going) && !existsSync(this.file)) bring(this.before, this.file);
    rmSync(this.going, { force: true });
    this.open();
  }

  private open(): void {
    const opened = keepBefore(this.folder);
    this.db = openDatabase(this.file);
    opened();
    const drive = Drive.able() ? new Drive(this.db, this.folder, (path) => this.goBack(path)) : undefined;
    this.backups = new Backups(this.db, join(this.folder, 'backups'), Infinity, drive, (path) => this.goBack(path));
    try {
      const { app, server } = start(this.config(), { folder: this.folder, db: this.db, backups: this.backups, ...this.rest });
      this.app = app;
      this.server = server as Bun.Server<unknown>;
    } catch (error) {
      this.db.close();
      throw error;
    }
    this.backups.begin();
  }

  close(): void {
    this.backups.close();
    this.app.close();
    void this.server.stop(true);
    this.db.close();
  }

  /** What was there until now is kept in the copies, as `before.db`. */
  private goBack(path: string): void {
    if (!isWhole(path)) throw new Error('This copy cannot be read');
    carryOver(this.file, path);
    this.close();
    mkdirSync(join(this.folder, 'backups'), { recursive: true });
    writeFileSync(this.going, '');
    move(this.file, this.before);
    move(path, this.file);
    try {
      this.open();
      rmSync(this.going, { force: true });
      // A picture in a bucket may have been made smaller since.
      void this.app.files.mend(true).catch((error: unknown) => console.error('files', error));
    } catch (error) {
      console.error('Went back to a copy that does not run:', error);
      move(this.file, path);
      move(this.before, this.file);
      rmSync(this.going, { force: true });
      this.open();
    }
  }
}
