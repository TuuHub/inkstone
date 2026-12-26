// Whether the server has come to cost more than it did, on the same machine and with the same library:
//   bun tests/load/compare.ts <ref> [--more 1.5] [--only read,site]
// Both are asked in turn, and of each the best counts: only what the server needs itself says something here,
// for how long it takes hangs on what else the machine does. Takes wrk, and a build of what is here.

import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { hash } from '#core/server/auth.ts';

const HOME = resolve(import.meta.dir, '../..');
const { values, positionals: [ref] } = parseArgs({ allowPositionals: true, options: { more: { type: 'string', default: '1.5' }, only: { type: 'string', default: 'read,site,media,come,write,agent' }, posts: { type: 'string', default: '1000' }, times: { type: 'string', default: '2' } } });
if (!ref) throw new Error('Compared with what?');
/** Less more than this says nothing, in milliseconds of the processor. */
const little = (was: number) => (was < 0.5 ? 0.05 : was < 3 ? 1 : 5);
const at = join(HOME, 'build/load');
const before = join(at, 'before');
const library = join(at, 'library');
type Said = { what: string; 'cpu ms each'?: number; step?: number; bad?: number }[];

if (!existsSync(join(HOME, 'build/server/main.js'))) throw new Error('First: bun run build');
rmSync(at, { recursive: true, force: true });
mkdirSync(at, { recursive: true });
await Bun.$`git worktree prune && git worktree add --detach ${before} ${ref}`.cwd(HOME).quiet();
const best = new Map<string, [number, number]>();
/** What one step of the clock comes to, for what is only asked for a few times. */
const steps = new Map<string, number>();
let isBad = false;

/** Up to 1.0.0-beta.10 fill.ts signed people in with tokens shorter than the app ever gives, which it turns away unread now. */
async function lengthen(): Promise<void> {
  const file = join(library, 'load.json');
  const load = await Bun.file(file).json() as { cookies: string[] };
  const db = new Database(join(library, 'inkstone.db'));
  const session = db.query('UPDATE sessions SET hash = ? WHERE hash = ?');
  load.cookies = load.cookies.map((cookie) => {
    const token = cookie.slice('inkstone='.length);
    const whole = token.padEnd(43, '_');
    session.run(hash(whole), hash(token));
    return `inkstone=${whole}`;
  });
  db.close();
  await Bun.write(file, JSON.stringify(load));
}

try {
  await Bun.$`bun install --frozen-lockfile && bun run build`.cwd(before).quiet();
  // By the older one: the newer one can open what that wrote, and not the other way round.
  await Bun.$`bun tests/load/fill.ts ${library} ${values.posts}`.cwd(before).quiet();
  await lengthen();
  for (let time = 0; time < Number(values.times); time += 1) for (const [index, cwd] of [before, HOME].entries()) {
    const file = join(at, `${index}-${time}.json`);
    await Bun.$`bun tests/load/ask.ts ${library} --cwd ${cwd} --only ${values.only} --seconds 2 --json ${file}`.cwd(HOME).quiet();
    for (const { what, 'cpu ms each': cost, step = 0, bad } of await Bun.file(file).json() as Said) {
      if (bad && index) { isBad = true; console.log(`${what}: ${bad} were refused`); }
      if (cost === undefined) continue;
      const each = best.get(what) ?? [Infinity, Infinity];
      each[index] = Math.min(each[index]!, cost);
      best.set(what, each);
      steps.set(what, Math.max(step, steps.get(what) ?? 0));
    }
  }
} finally { await Bun.$`git worktree remove --force ${before}`.cwd(HOME).quiet(); }

console.log(`${'ms of the processor for each'.padEnd(36)}${ref.padEnd(16)}now`);
for (const [what, [was, is]] of best) {
  const isMore = is > was * Number(values.more) && is - was > Math.max(little(was), 2 * steps.get(what)!);
  isBad ||= isMore;
  console.log(`${what.padEnd(36)}${was.toPrecision(3).padEnd(16)}${is.toPrecision(3)}${isMore ? '   <- more' : ''}`);
}
process.exit(isBad ? 1 : 0);
