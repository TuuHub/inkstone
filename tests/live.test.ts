// Going back to a copy on a server that runs from a folder. That a whole copy is
// gone back to, and one that is cut off is not, is in drive.test.ts.

import * as sqlite from 'bun:sqlite';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Live } from '#core/server/live.ts';
import { openDatabase, readConfig } from '#core/server/machine.ts';

const houses: { live: Live; folder: string }[] = [];
afterEach(() => {
  for (const { live, folder } of houses.splice(0)) {
    // One that a test left closed or half open.
    try { live.close(); } catch { /* It is closed. */ }
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A port nobody has just now. The server has to keep it, so it cannot ask for any. */
function freePort(): number {
  const one = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = one.port!;
  void one.stop(true);
  return port;
}

/** A server with a post called `Copied` in its copy and `Since` now, and a way to spoil the copy. */
function house(spoil?: string) {
  const folder = mkdtempSync(join(tmpdir(), 'live-'));
  writeFileSync(join(folder, 'index.html'), '<title></title>');
  const port = freePort();
  const live = new Live(() => readConfig({ PORT: String(port), ORIGIN: `http://localhost:${port}` }, folder), folder, { port, dist: folder });
  houses.push({ live, folder });
  // The one made when it came up does not have the post.
  rmSync(join(folder, 'backups'), { recursive: true, force: true });
  live.app.store.add('post', 'one', { title: 'Copied' });
  live.backups.run();
  const { name } = live.backups.list()[0]!;
  const copy = join(folder, 'backups', name);
  if (spoil) {
    const db = new sqlite.Database(copy);
    db.exec(spoil);
    db.close();
  }
  live.app.store.set('post', 'one', { title: 'Since' });
  const goBack = (from = copy) => {
    const path = join(folder, 'backups', 'back.db');
    copyFileSync(from, path);
    (live as unknown as { goBack(path: string): void }).goBack(path);
  };
  const title = () => (live.app.store.get('post', 'one') as { title: string }).title;
  return { folder, port, live, copy, goBack, title };
}

/** It does not open: the settings cannot be read. That is found before the port is taken. */
const EARLY = "UPDATE records SET fields = '{' WHERE model = 'settings'";
/** It does not go on: a release cannot be read. That is found once the port is taken. */
const LATE = "INSERT INTO records VALUES ('release', 'r', '{', '2026-01-01', '2026-01-01')";

const quietly = (does: () => void) => {
  const quiet = spyOn(console, 'error').mockImplementation(() => undefined);
  try { does(); } finally { quiet.mockRestore(); }
};

test('a copy that does not open leaves the library as it was', async () => {
  const at = house(EARLY);
  const id = at.live.app.store.id;
  quietly(() => at.goBack());
  expect([at.title(), at.live.app.store.id]).toEqual(['Since', id]);
  expect((await fetch(`http://localhost:${at.port}/api/backups`)).status).toBe(401);
  at.live.app.store.set('post', 'one', { title: 'And on' });
  const now = openDatabase(join(at.folder, 'inkstone.db'));
  expect(now.query<{ fields: string }, []>("SELECT fields FROM records WHERE id = 'one'").get()!.fields).toContain('And on');
  now.close();
});

// `open` in live.ts leaves the database open when the server does not start
// with it. That file is back.db by then, so until the garbage is collected the
// next copy that is put there can be locked against it: "database is locked".
// It should close the database.
test.failing('the database of a copy that does not open is closed again', () => {
  const at = house(EARLY);
  quietly(() => at.goBack());
  const held = readdirSync('/proc/self/fd').flatMap((fd) => { try { return [readlinkSync(`/proc/self/fd/${fd}`)]; } catch { return []; } });
  expect(held.filter((path) => path.startsWith(join(at.folder, 'backups', 'back.db')))).toEqual([]);
});

// `start` in machine.ts takes the port and then goes on with what a stop cut
// short. When that throws, the port stays taken, `goBack` cannot open the
// library again, and the server that answers is the one of the broken copy. It
// should end that one, and come back with the library.
test.failing('a copy that fails once the port is taken leaves the library as it was', () => {
  const at = house(LATE);
  quietly(() => at.goBack());
  expect(at.title()).toBe('Since');
});

// A stop between the two renames leaves no file where the library lies, and the
// next start makes a new, empty one there. The library is in backups/before.db,
// and it should be taken from there.
test.failing('a server that stopped half way through going back still has its library', () => {
  const at = house();
  at.live.close();
  const stopped = Bun.spawnSync([process.execPath, '-e', `
    import { mock } from 'bun:test';
    import * as fs from 'node:fs';
    const { renameSync } = fs;
    mock.module('node:fs', () => ({ ...fs, renameSync: (from, to) => { renameSync(from, to); if (to.endsWith('before.db')) process.exit(7); } }));
    const { Live } = await import('#core/server/live.ts');
    const { readConfig } = await import('#core/server/machine.ts');
    const folder = ${JSON.stringify(at.folder)};
    const live = new Live(() => readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), folder, { port: 0, dist: folder });
    fs.copyFileSync(${JSON.stringify(at.copy)}, folder + '/backups/back.db');
    live.goBack(folder + '/backups/back.db');
    process.exit(0);
  `], { cwd: join(import.meta.dir, '..') });
  // Not an assertion of its own: without the stop there would be nothing to see.
  if (stopped.exitCode !== 7 || existsSync(join(at.folder, 'inkstone.db'))) return;
  const next = new Live(() => readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, at.folder), at.folder, { port: 0, dist: at.folder });
  houses.push({ live: next, folder: at.folder });
  expect(next.app.store.get('post', 'one')).not.toBeNull();
});
