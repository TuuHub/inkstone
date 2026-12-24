// What makes it safe to try a new version: before it touches the library, a
// copy is made as the one before left it, and there is a way back to that.

import * as sqlite from 'bun:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BLOCKS } from '../shared/protocol.ts';
import { withoutKeys } from './backup.ts';
import { BUILD, lastRun, type Database } from './db.ts';
import { carryOver, isWhole, move } from './live.ts';

/** So many of them stay, beside the daily ones. */
const STAY = 3;
const NAME = /^\d{4}-\d\d-\d\d-\d{6}-from-.+\.db$/u;

const read = <Of>(path: string, ask: (db: Database) => Of): Of => {
  const db = new sqlite.Database(path, { readwrite: true, create: false });
  try { return ask(db as unknown as Database); } finally { db.close(); }
};
const copiesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder).filter((name) => NAME.test(name)).sort() : []);

/**
 * Copies the library if another version had it last. Without room for that nothing is changed at all.
 * To be told once the library is open: a version that does not get that far tries again and
 * again, and must not push out the one good copy with worse ones.
 */
export function keepBefore(data: string, now = new Date()): () => void {
  const [file, folder] = [join(data, 'inkstone.db'), join(data, 'backups')];
  const under = join(folder, 'updating');
  const opened = () => rmSync(under, { force: true });
  if (!existsSync(file)) return opened;
  const last = read(file, lastRun);
  // Nothing in it yet, nothing new, or not for this version to open.
  if (!last || last.build === BUILD || last.needs > BLOCKS) return opened;
  if (existsSync(under) && readFileSync(under, 'utf8') === BUILD) return opened;

  const at = now.toISOString().slice(0, 19).replace('T', '-').replaceAll(':', '');
  const path = join(folder, `${at}-from-${last.version ?? 'earlier'}.db`);
  const half = join(folder, 'half.db');
  mkdirSync(folder, { recursive: true });
  try {
    rmSync(half, { force: true });
    read(file, (db) => db.query('VACUUM INTO ?').run(half));
    withoutKeys(half);
    renameSync(half, path);
  } catch (error) {
    rmSync(half, { force: true });
    throw new Error(`Inkstone was updated, and could not copy the library first, so nothing was changed. Is the disk full? (${error instanceof Error ? error.message : String(error)})`, { cause: error });
  }
  writeFileSync(under, BUILD);
  for (const old of copiesIn(folder).slice(0, -STAY)) rmSync(join(folder, old));
  return opened;
}

/** Puts the library back to how it was before a later version had it. Says which copy that is. */
export function goBackBefore(data: string): string {
  const [file, folder] = [join(data, 'inkstone.db'), join(data, 'backups')];
  if (!existsSync(file)) throw new Error('There is no library here.');
  if ((read(file, lastRun)?.needs ?? 0) <= BLOCKS) throw new Error('This version can open the library as it is. To go back to a copy, use Settings, Data.');
  const name = copiesIn(folder).findLast((one) => isWhole(join(folder, one)) && (read(join(folder, one), lastRun)?.needs ?? 0) <= BLOCKS);
  if (!name) throw new Error('There is no copy from before the update that this version can open.');
  // Only who is alone with it is let do this. It also brings all of it into the one file.
  try {
    read(file, (db) => { db.exec('PRAGMA busy_timeout = 0; PRAGMA journal_mode = DELETE'); });
  } catch { throw new Error('Inkstone still runs on this library. Stop it first.'); }
  const path = join(data, 'back.db');
  copyFileSync(join(folder, name), path);
  carryOver(file, path);
  move(file, join(folder, 'before.db'));
  move(path, file);
  return name;
}
