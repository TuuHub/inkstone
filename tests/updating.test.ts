// A new version, and the way back from it: nothing is changed before there is a
// copy, and an earlier version leaves alone what it would damage.

import * as sqlite from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BUILD, lastRun, prepare, TooNew } from '#core/server/db.ts';
import { goBackBefore, keepBefore } from '#core/server/earlier.ts';
import { Live } from '#core/server/live.ts';
import { openDatabase, readConfig } from '#core/server/machine.ts';
import { BLOCKS } from '#core/shared/protocol.ts';
import { Browser, Place, until } from './fakes.ts';

const open: Live[] = [];
afterEach(() => { for (const live of open.splice(0)) live.close(); });

class Home {
  folder = mkdtempSync(join(tmpdir(), 'inkstone-update-'));
  file = join(this.folder, 'inkstone.db');
  live!: Live;
  start(): this {
    this.live = new Live(() => readConfig({ ORIGIN: 'http://localhost:4681' }, this.folder), this.folder, { port: 0, dist: this.folder });
    open.push(this.live);
    return this;
  }
  stop(): this { open.splice(open.indexOf(this.live), 1); this.live.close(); return this; }
  write(title: string): this { const { store } = this.live.app; if (store.get('post', 'one')) store.set('post', 'one', { title }); else store.add('post', 'one', { title }); return this; }
  title = () => (this.live.app.store.get('post', 'one') as { title?: string } | undefined)?.title;
  /** Something done to it while nothing runs, as by another version. */
  as(sql: string, file = this.file): this { const db = new sqlite.Database(file); db.exec(sql); db.close(); return this; }
  copies = () => readdirSync(join(this.folder, 'backups')).filter((name) => name.includes('-from-')).sort();
  read = <Row>(name: string, sql: string) => { const db = new sqlite.Database(join(this.folder, 'backups', name)); try { return db.query(sql).get() as Row; } finally { db.close(); } };
}
const past = (version: string) => `UPDATE about SET ran = '${version} abc'`;
const future = `UPDATE about SET ran = '9.0.0 abc', needs = ${BLOCKS + 1}`;

test('a new version copies the library before it touches it, also on a day that has its copy', () => {
  const it = new Home();
  writeFileSync(it.file, Bun.gunzipSync(readFileSync(join(import.meta.dir, 'older/2026-12-22.db.gz'))));
  mkdirSync(join(it.folder, 'backups'));
  writeFileSync(join(it.folder, 'backups', `${new Date().toISOString().slice(0, 10)}.db`), 'made this morning');
  it.start().stop();
  const [copy, ...more] = it.copies();
  expect(copy).toEndWith('-from-earlier.db');
  expect(more).toEqual([]);
  const has = "SELECT count(*) AS n FROM pragma_table_info('log') WHERE name = 'had'";
  expect(it.read(copy!, has)).toEqual({ n: 0 });
  expect(it.read('../inkstone.db', has)).toEqual({ n: 1 });
  // The same version again has nothing to be careful about.
  it.start().stop();
  expect(it.copies()).toHaveLength(1);
});

test('a link to sign in, asked for before the new server ran, copies as well', () => {
  const it = new Home().start().stop().as(past('1.1.0'));
  const { exitCode, stdout } = Bun.spawnSync([process.execPath, join(import.meta.dir, '../src/server/link.ts')], { env: { ...process.env, DATA_DIR: it.folder, ORIGIN: 'http://localhost:4681' } });
  expect([exitCode, stdout.toString()]).toEqual([0, expect.stringContaining('http://localhost:4681/')]);
  expect(it.copies()).toEqual([expect.stringMatching(/-from-1\.1\.0\.db$/u)]);
  it.start().stop();
  expect(it.copies()).toHaveLength(1);
});

test('a new library is not copied, and three copies stay', () => {
  const it = new Home().start().stop();
  expect(it.copies()).toEqual([]);
  for (const n of [1, 2, 3, 4]) { it.as(past(`1.${n}.0`)); keepBefore(it.folder, new Date(Date.UTC(2027, 0, n)))(); }
  expect(it.copies()).toEqual([2, 3, 4].map((n) => `2027-01-0${n}-000000-from-1.${n}.0.db`));
});

test('a version that does not come up copies once, however often it tries', () => {
  const it = new Home().start().stop().as(past('1.1.0'));
  keepBefore(it.folder, new Date(Date.UTC(2027, 0, 1)));
  keepBefore(it.folder, new Date(Date.UTC(2027, 0, 2)));
  expect(it.copies()).toHaveLength(1);
  // The one before is started again, writes on, and later the same new one is tried once more.
  it.start().stop().as(past('1.1.0'));
  keepBefore(it.folder, new Date(Date.UTC(2027, 0, 3)));
  expect(it.copies()).toHaveLength(2);
});

test('without a copy nothing is changed', () => {
  const it = new Home().start().stop().as(past('1.1.0'));
  // Nothing can be written over a folder.
  mkdirSync(join(it.folder, 'backups/half.db/in'), { recursive: true });
  expect(() => it.start()).toThrow();
  const db = new sqlite.Database(it.file);
  expect(db.query('SELECT ran FROM about').get()).toEqual({ ran: '1.1.0 abc' });
  db.close();
});

test('keys are in no copy', () => {
  const it = new Home().start().stop().as(`INSERT INTO speech_keys VALUES ('one', 'secret'); ${past('1.1.0')}`).start().stop();
  expect(it.read(it.copies()[0]!, 'SELECT count(*) AS n FROM speech_keys')).toEqual({ n: 0 });
});

test('an earlier version leaves a later library alone, and goes back to the copy when it is told to', () => {
  const it = new Home().start().write('Before').stop();
  expect(() => goBackBefore(it.folder)).toThrow('can open the library as it is');
  // What the later one did when it came.
  it.as(past('1.1.0')).start().write('After').stop();
  it.as(`${future}; INSERT INTO speech_keys VALUES ('one', 'secret')`);
  const before = readFileSync(it.file);
  expect(() => it.start()).toThrow(TooNew);
  expect(() => openDatabase(it.file)).toThrow('last opened by Inkstone 9.0.0');
  expect(readFileSync(it.file).equals(before)).toBe(true);
  expect(it.copies()).toHaveLength(1);

  // Somebody has it open.
  const other = new sqlite.Database(it.file);
  other.query('SELECT * FROM about').get();
  expect(() => goBackBefore(it.folder)).toThrow('still runs');
  other.close();

  const id = (path: string) => { const db = new sqlite.Database(path); try { return (db.query('SELECT id FROM about').get() as { id: string }).id; } finally { db.close(); } };
  const was = id(it.file);
  expect(goBackBefore(it.folder)).toBe(it.copies()[0]!);
  expect(it.start().title()).toBe('Before');
  // A new name, or browsers would give it all back. And keys that are in no copy.
  expect(id(it.file)).not.toBe(was);
  expect(it.live.app.store.db.query('SELECT key FROM speech_keys').get()).toEqual({ key: 'secret' });
  expect(existsSync(join(it.folder, 'backups/before.db'))).toBe(true);
  expect(it.read<{ fields: string }>('before.db', "SELECT fields FROM records WHERE id = 'one'").fields).toContain('After');
});

test('a daily copy of a later version is not gone back to', () => {
  const it = new Home().start();
  const [name] = readdirSync(join(it.folder, 'backups')).filter((one) => /^[\d-]+\.db$/u.test(one));
  it.as(future, join(it.folder, 'backups', name!));
  expect(it.live.backups.restore(name!)).toBe(false);
});

test('what is remembered', () => {
  const db = openDatabase(':memory:');
  expect(lastRun(db)).toEqual({ build: BUILD, version: BUILD.split(' ')[0]!, needs: BLOCKS });
  db.close();
});

test('a browser that saw a later version writes on with this one, and keeps what it had for later', async () => {
  const place = await new Place().start();
  try {
    place.store.add('post', 'post-one', { title: 'Here' });
    const browser = new Browser(place);
    const first = await browser.open();
    await until(() => first.sync.status === 'synced');
    const mine = first.sync as any;
    // It was served by the later one, and has writing the server never got.
    browser.online = false; first.cut();
    const doc = await first.text('post-body');
    doc.getXmlFragment('default').insert(0, [new (await import('yjs')).XmlElement('fromTheFuture')]);
    await until(() => mine.disk.writing === false);
    await mine.disk.set('blocks', BLOCKS + 1);
    first.kill();

    browser.online = true;
    const second = await browser.open();
    await until(() => second.sync.status === 'synced' && second.sync.trouble === null);
    expect(second.sync.list('post').map(({ title }: any) => title)).toEqual(['Here']);
    const { disk } = second.sync as any;
    while (await disk.get('blocks') !== BLOCKS) await Bun.sleep(5);
    // Not offered by a page that would damage it, and not thrown away by it either.
    expect((await disk.asides()).map(({ blocks }: any) => blocks)).toEqual([BLOCKS + 1]);
    expect(await second.sync.aside()).toBeNull();
    await second.sync.leaveBehind();
    expect(await disk.asides()).toHaveLength(1);
    // And it can be written with.
    second.sync.update('post', 'post-one', { title: 'And on' });
    await until(() => place.store.get('post', 'post-one').title === 'And on');
    second.kill();
  } finally { place.stop(); }
});

test('a page of a later version is sent for the one that runs', async () => {
  const place = await new Place().start();
  try {
    const said = await new Promise((resolve) => {
      const socket = new WebSocket(`${place.origin.replace('http', 'ws')}/sync`, { headers: { cookie: place.cookie } } as never);
      socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS + 1 }));
      socket.onmessage = ({ data }) => resolve(JSON.parse(String(data)));
    });
    expect(said).toEqual({ type: 'old' });
  } finally { place.stop(); }
});

test('nothing is made in a library that the name of the build does not tell of', () => {
  // Where the build is the same none of it is looked at again, so what is made has to be part of that name.
  expect(prepare.toString()).not.toMatch(/CREATE/u);
});
