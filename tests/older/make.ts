// Puts by the demo as an old version of Inkstone keeps it, for older.test.ts to
// open with the one of today. One is worth making whenever a version goes out:
//   git worktree add --detach ../old v1.2.0 && (cd ../old && bun install)
//   bun tests/older/make.ts ../old 2027-01-10

import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { readAll } from './read.ts';

const [where, name] = process.argv.slice(2);
if (!where || !name) throw new Error('bun tests/older/make.ts <the old version> <name>');
const tree = resolve(where);
await Bun.$`bun demo/run.ts --fresh --only`.cwd(tree).quiet();
const data = mkdtempSync(join(tmpdir(), 'inkstone-older-'));
await Bun.write(join(data, 'inkstone.db'), Bun.file(join(tree, 'data/demo/inkstone.db')));
process.env.DATA_DIR = data;
process.env.ORIGIN = 'http://localhost:4681';

// Where it lies since there is a core, and where it lay before.
const machine = ['packages/core/src/server/machine.ts', 'src/server/machine.ts'].map((path) => join(tree, path)).find((path) => existsSync(path))!;
const { openDatabase, readConfig, start } = await import(machine);
const db = openDatabase();
const { app, server } = start(readConfig(), { db, port: 0 });
// What the demo leaves out, as far as that version has it.
if (app.store.trash) app.store.apply({ id: 'change-thrown', model: 'post', record: 'demo-long-title', op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
const said = readAll(app, db, await import(Bun.resolveSync('yjs', tree)));
await server.stop(true);
db.exec("UPDATE people SET password = NULL; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE; VACUUM");
db.close();
const put = async (file: string, bytes: Uint8Array) => { await Bun.write(join(import.meta.dir, file), Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, { level: 9 })); };
await put(`${name}.db.gz`, new Uint8Array(await Bun.file(join(data, 'inkstone.db')).arrayBuffer()));
await put(`${name}.json.gz`, new TextEncoder().encode(JSON.stringify(said)));
rmSync(data, { recursive: true, force: true });
console.log(`${name}: ${Object.keys(said.records).length} records, ${Object.keys(said.texts).length} texts`);
process.exit(0);
