// Going back to a copy, on a server that runs from a folder of its own: something
// is written, a copy is made, it is gone back to whole, cut off, or so that the
// server cannot open it.
//
// Bounds: one post, six moves.
// Not here: going back again after a copy that did not open. The server leaves
// the database of that one open, and the next go can then say that it is locked
// (under Tear it always does; tests/live.test.ts shows the open one).
// Nor a stop of the server half way, and a copy that fails only once the
// port is taken (tests/live.test.ts shows what those do today), and copies in a
// drive (tests/drive.test.ts).

import * as sqlite from 'bun:sqlite';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Live } from '#core/server/live.ts';
import { readConfig } from '#core/server/machine.ts';

type Act = { op: 'write' | 'copy' | 'whole' | 'cut-off' | 'unopenable' };
interface Seen { broke: string[] }

function open() {
  // The server says why a copy did not run, every time.
  console.error = () => undefined;
  const folder = mkdtempSync(join(tmpdir(), 'goback-'));
  writeFileSync(join(folder, 'index.html'), '<title></title>');
  const live = new Live(() => readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), folder, { port: 0, dist: folder });
  live.app.store.add('post', 'one', { title: '0' });
  return { folder, live, writes: 0, copied: null as string | null, spent: false, broke: new Set<string>() };
}
type World = ReturnType<typeof open>;

const copies = (world: World) => join(world.folder, 'backups');
const title = (world: World) => (world.live.app.store.get('post', 'one') as { title: string } | null)?.title;
// Not read only: a library that was closed has no log beside it, and SQLite has to make one to look.
const titleIn = (path: string) => {
  const db = new sqlite.Database(path);
  try { return (JSON.parse(db.query<{ fields: string }, []>("SELECT fields FROM records WHERE model = 'post' AND id = 'one'").get()!.fields) as { title: string }).title; } catch { return undefined; } finally { db.close(); }
};

async function move(world: World, { op }: Act): Promise<void> {
  if (op === 'write') {
    world.live.app.store.set('post', 'one', { title: String(world.writes += 1) });
    return;
  }
  if (op === 'copy') {
    for (const name of existsSync(copies(world)) ? readdirSync(copies(world)) : []) if (/^\d/u.test(name)) rmSync(join(copies(world), name));
    world.live.backups.run();
    world.copied = title(world)!;
    return;
  }
  const name = world.live.backups.list()[0]?.name;
  if (!name || world.copied === null || world.spent) return;
  // The one made when the server came up may be older than what was asked for.
  const kept = titleIn(join(copies(world), name));
  const path = join(copies(world), 'back.db');
  copyFileSync(join(copies(world), name), path);
  if (op === 'cut-off') truncateSync(path, 5000);
  if (op === 'unopenable') {
    world.spent = true;
    const db = new sqlite.Database(path);
    db.exec("UPDATE records SET fields = '{' WHERE model = 'settings'");
    db.close();
  }
  const [was, id] = [title(world), world.live.app.store.id];
  // As `restore` does it, without the wait for the answer to be on its way.
  try { (world.live as unknown as { goBack(path: string): void }).goBack(path); } catch (error) {
    if (op === 'whole') world.broke.add('a-whole-copy-is-gone-back-to');
    else if (op === 'unopenable') throw error;
  }
  if (op === 'whole') {
    if (title(world) !== kept) world.broke.add('a-whole-copy-is-gone-back-to');
    if (titleIn(join(copies(world), 'before.db')) !== was) world.broke.add('what-was-there-is-kept');
    if (world.live.app.store.id === id) world.broke.add('it-goes-by-a-new-name');
  } else if (title(world) !== was || world.live.app.store.id !== id) world.broke.add('a-broken-copy-leaves-the-library');
  if (titleIn(join(world.folder, 'inkstone.db')) !== title(world)) world.broke.add('it-reads-what-lies-there');
  if ((await fetch(`http://localhost:${world.live.server.port}/api/backups`)).status !== 401) world.broke.add('the-server-answers');
}

const desk = host<World, Act, null, Seen>({
  open: async () => open(),
  act: async (world, act) => {
    await move(world, act);
    return null;
  },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async (world) => {
    world.live.close();
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'goback',
  maxSteps: 6,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => (['write', 'copy', 'whole', 'cut-off', 'unopenable'] as const).map((op) => choice<Act>({ op }, op === 'write' || op === 'copy' ? 2 : 1)),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { broke } = world.snapshots.desk;
    for (const rule of ['a-whole-copy-is-gone-back-to', 'what-was-there-is-kept', 'it-goes-by-a-new-name', 'a-broken-copy-leaves-the-library', 'it-reads-what-lies-there', 'the-server-answers']) assert(!broke.includes(rule), rule, rule);
  },
});
