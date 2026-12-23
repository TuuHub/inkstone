// Going back to a copy, where something goes wrong on the way: the library that
// was there is there again.

import { afterEach, expect, spyOn, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readlinkSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Live, move } from '#core/server/live.ts';
import { openDatabase, readConfig } from '#core/server/machine.ts';

const open: Live[] = [];
afterEach(() => { for (const live of open.splice(0)) live.close(); });

const free = async () => { const server = Bun.serve({ port: 0, fetch: () => new Response('') }); const port = server.port!; await server.stop(true); return port; };
class Home {
  folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
  file = join(this.folder, 'inkstone.db');
  before = join(this.folder, 'backups/before.db');
  going = join(this.folder, 'backups/going');
  live!: Live;
  constructor(readonly port: number) {}
  start(): this {
    this.live = new Live(() => readConfig({ PORT: String(this.port), ORIGIN: `http://localhost:${this.port}` }, this.folder), this.folder, { port: this.port, dist: this.folder });
    open.push(this.live);
    return this;
  }
  stop() { open.splice(open.indexOf(this.live), 1); this.live.close(); }
  write(title: string) { const { store } = this.live.app; if (store.get('post', 'one')) store.set('post', 'one', { title }); else store.add('post', 'one', { title }); }
  title = () => (this.live.app.store.get('post', 'one') as { title?: string } | undefined)?.title;
  /** What the settings do, at once. */
  back(path: string) { (this.live as unknown as { goBack(path: string): void }).goBack(path); }
  /** The library as it is now, in a file of its own that `does` something to. */
  copy(does = ''): string {
    const path = join(this.folder, 'copy.db');
    rmSync(path, { force: true });
    this.live.app.store.db.query('VACUUM INTO ?').run(path);
    if (does) { const db = openDatabase(path); db.exec(does); db.close(); }
    return path;
  }
}
const home = async () => { const it = new Home(await free()).start(); it.write('Then'); return it; };

test('it goes back, and what was there is kept beside it', async () => {
  const it = await home();
  const copy = it.copy();
  it.write('Now');
  it.back(copy);
  expect(it.title()).toBe('Then');
  expect([existsSync(it.before), existsSync(it.going)]).toEqual([true, false]);
  it.stop();
  expect(it.start().title()).toBe('Then');
});

test('a copy that does not run leaves everything as it was, and nothing open', async () => {
  const it = await home();
  // It cannot be read, which is found out after the port has been taken.
  const copy = it.copy("INSERT INTO records VALUES ('release', 'r', '{', '2026-01-01', '2026-01-01')");
  it.write('Now');
  const quiet = spyOn(console, 'error').mockImplementation(() => undefined);
  try { it.back(copy); } finally { quiet.mockRestore(); }
  expect(it.title()).toBe('Now');
  expect((await fetch(`http://localhost:${it.port}/api/backups`)).status).toBe(401);
  expect(existsSync(it.going)).toBe(false);
  if (existsSync('/proc/self/fd')) {
    const held = readdirSync('/proc/self/fd').flatMap((fd) => { try { return [readlinkSync(`/proc/self/fd/${fd}`)]; } catch { return []; } });
    expect(held.filter((path) => path.startsWith(copy))).toEqual([]);
  }
  it.write('And on');
  it.stop();
  expect(it.start().title()).toBe('And on');
});

test('a server that stopped half way has its library when it starts again', async () => {
  const it = await home();
  it.write('Now');
  it.stop();
  writeFileSync(it.going, '');
  move(it.file, it.before);
  expect(it.start().title()).toBe('Now');
  expect([existsSync(it.before), existsSync(it.going)]).toEqual([false, false]);
  // Whoever takes the library away begins anew: what is kept from an earlier time stays where it is.
  it.stop();
  renameSync(it.file, it.before);
  expect(it.start().title()).toBeUndefined();
  expect(existsSync(it.before)).toBe(true);
});

test('what lies beside a library never comes to lie beside another', () => {
  const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
  const [from, to] = [join(folder, 'from.db'), join(folder, 'to.db')];
  for (const name of ['from.db', 'to.db', 'to.db-wal', 'to.db-shm']) writeFileSync(join(folder, name), name);
  move(from, to);
  expect(readdirSync(folder)).toEqual(['to.db']);
});
