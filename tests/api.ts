// Whether what scripts and agents ask of `/v1` still works for those who wrote them before a change:
//   bun tests/api.ts HEAD^1
// Takes oasdiff. What is broken on purpose is told in tests/api.broken.txt, a line for each as oasdiff has it.

import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const HOME = resolve(import.meta.dir, '..');
const at = join(HOME, 'build/api');

/** The whole document of the code that lies there, as the owner of an Inkstone with everything switched on gets it. */
async function documentOf(root: string): Promise<object> {
  const from = (path: string) => import(join(root, 'packages/core/src', path));
  const [{ createApp, NO_PAGES }, { configFrom }, { Folder, openDatabase }, { Backups }, { openApi }, { OWNER }, { MAIN }] = await Promise.all(['server/app.ts', 'server/config.ts', 'server/machine.ts', 'server/backup.ts', 'server/openapi.ts', 'server/auth.ts', 'shared/model.ts'].map(from));
  const db = openDatabase(':memory:');
  const app = createApp(configFrom({}, { UNSPLASH_ACCESS_KEY: 'x' }), { db, ground: new Folder(join(at, 'media')), backups: new Backups(db, at), pages: NO_PAGES });
  const set = (model: string, record: string, fields: object) => app.store.apply({ id: crypto.randomUUID(), model, record, op: 'update', set: fields, at: new Date().toISOString() }, OWNER);
  set('settings', 'settings', { languages: ['en', 'zh'], music: true, credits: true, comments: true });
  set('space', MAIN, { fields: [{ key: 'rating', label: '', type: 'number' }] });
  const document = openApi(app.agents.offers(app.auth.addAgent('api', 'publish').agent), { name: 'Inkstone', version: '1', origin: 'http://localhost' });
  app.close();
  db.close();
  return document;
}

if (import.meta.main) {
  const [ref = 'HEAD^1'] = process.argv.slice(2);
  const before = join(at, 'before');
  rmSync(before, { recursive: true, force: true });
  mkdirSync(at, { recursive: true });
  // In here it finds the packages of this one.
  await Bun.$`git worktree prune && git worktree add --detach ${before} ${ref}`.cwd(HOME).quiet();
  try {
    await Bun.write(join(at, 'before.json'), JSON.stringify(await documentOf(before)));
    await Bun.write(join(at, 'after.json'), JSON.stringify(await documentOf(HOME)));
  } finally { await Bun.$`git worktree remove --force ${before}`.cwd(HOME).quiet(); }
  const { exitCode } = Bun.spawnSync(['oasdiff', 'breaking', '--fail-on', 'ERR', '--err-ignore', join(HOME, 'tests/api.broken.txt'), join(at, 'before.json'), join(at, 'after.json')], { stdio: ['ignore', 'inherit', 'inherit'] });
  process.exit(exitCode);
}
