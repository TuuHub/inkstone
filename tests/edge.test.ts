// What runs on Cloudflare is built there and nowhere here, so nobody would see
// that it cannot be. It has no disk, no programs beside it, and nothing of Bun's.

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { join } from 'node:path';

import { Inkstone, opened } from '#core/server/edge.ts';

const root = join(import.meta.dir, '..');

test('what goes to the edge asks for nothing that is only on a machine', async () => {
  const asked: string[] = [];
  let files = 0;
  const { success } = await Bun.build({
    entrypoints: [join(root, 'packages/core/src/server/edge.ts')], root, target: 'node', packages: 'external',
    // What nothing is used of falls away in here in the end. There it has to be found first.
    plugins: [{ name: 'asked', setup(build) {
      build.onLoad({ filter: /\/src\/.*\.tsx?$/u }, async ({ path }) => {
        files += 1;
        const text = await Bun.file(path).text();
        for (const one of new Bun.Transpiler({ loader: path.endsWith('x') ? 'tsx' : 'ts' }).scanImports(text)) if (/^bun(?::|$)|^node:(?:fs|child_process|worker_threads)/u.test(one.path)) asked.push(`${path.slice(root.length + 1)}: ${one.path}`);
        return { contents: text, loader: path.endsWith('x') ? 'tsx' : 'ts' };
      });
    } }],
  });
  expect([success, asked]).toEqual([true, []]);
  expect(files).toBeGreaterThan(50);
});

/** What Cloudflare hands to the object, as far as it is asked for here. The library outlasts the object. */
function at(db: Database, env: Record<string, string>) {
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async () => undefined, put: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  const page = new Response('<html></html>');
  const object = new Inkstone(state as never, { INKSTONE: {}, MEDIA: { list: async () => ({ objects: [], truncated: false }) }, ASSETS: { fetch: async () => page.clone() }, ...env } as never);
  return async (address: string, body?: unknown, headers: Record<string, string> = {}) => {
    const answer = await object.fetch(new Request(address, body === undefined ? { headers } : { method: 'POST', body: JSON.stringify(body), headers }));
    const text = await answer.text();
    return { status: answer.status, text, data: (text.startsWith('{') ? JSON.parse(text) : {}) as any, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
}
const LINK_KEY = 'rain on the roof';

test('the address is the one that was opened, with HTTPS', () => {
  expect(['http://write.example.com/a?b', 'https://write.example.com', 'http://localhost:8787/', 'http://127.0.0.1:8787/'].map(opened))
    .toEqual(['https://write.example.com', 'https://write.example.com', 'http://localhost:8787', 'http://127.0.0.1:8787']);
});

test('it needs no address, and keeps the one its owner made an account at', async () => {
  const db = new Database(':memory:', { strict: true });
  const first = at(db, { LINK_KEY });
  // Somebody who tries addresses is there before the owner.
  expect((await first('http://probe.example.com/api/me')).data).toMatchObject({ in: false, key: true });
  expect((await first('https://ink.example.workers.dev/api/login/key', { key: 'rain on the road' })).status).toBe(401);
  const { status, cookie } = await first('https://ink.example.workers.dev/api/login/key', { key: LINK_KEY });
  expect(status).toBe(200);
  expect((await first('https://ink.example.workers.dev/api/me', undefined, { cookie })).data.origin).toBe('https://ink.example.workers.dev');
  await first('https://ink.example.workers.dev/api/account', { name: 'Lin', email: 'lin@example.com' }, { cookie });
  expect((await first('https://ink.example.workers.dev/api/account/password', { password: 'correct horse' }, { cookie })).status).toBe(200);

  for (const ask of [first, at(db, { LINK_KEY })]) {
    expect((await ask('https://other.example.com/api/me', undefined, { cookie })).data.origin).toBe('https://ink.example.workers.dev');
    // The key is for the first day, and for whoever asks by hand.
    expect((await ask('https://other.example.com/api/me')).data.key).toBeUndefined();
    // Whoever cannot get in is told of the way that there is here.
    expect((await ask('https://other.example.com/api/me')).data.edge).toBe(true);
    expect((await ask('https://ink.example.workers.dev/api/me', undefined, { cookie })).data.edge).toBeUndefined();
    expect((await ask('https://other.example.com/api/login/key', { key: LINK_KEY })).status).toBe(401);
    expect((await ask('https://ink.example.workers.dev/link', {}, { authorization: `Bearer ${LINK_KEY}` })).text).toContain('https://ink.example.workers.dev/login#');
  }
  const moved = at(db, { LINK_KEY, ORIGIN: 'https://write.example.com' });
  expect((await moved('https://ink.example.workers.dev/api/me', undefined, { cookie })).data.origin).toBe('https://write.example.com');
  expect((await at(db, { LINK_KEY })('https://ink.example.workers.dev/api/me', undefined, { cookie })).data.origin).toBe('https://write.example.com');
});

test('what is missing or wrong is said on the page', async () => {
  const says = async (env: Record<string, string>) => { const { status, text } = await at(new Database(':memory:', { strict: true }), env)('https://ink.example.workers.dev/'); return [status, text]; };
  expect(await says({})).toEqual([503, expect.stringContaining('Add a secret named LINK_KEY')]);
  expect(await says({ LINK_KEY: 'short' })).toEqual([503, expect.stringContaining('LINK_KEY has to be 12 characters or more')]);
  expect(await says({ LINK_KEY, ORIGIN: 'write.example.com' })).toEqual([503, expect.stringContaining('ORIGIN has to be the whole address')]);
  expect((await says({ LINK_KEY }))[0]).toBe(200);
  const marked = (mark: object) => says({ LINK_KEY, CONFIG: JSON.stringify({ directives: { title: mark } }) });
  expect(await marked({ kind: 'meta' })).toEqual([503, expect.stringContaining('directives.title.kind has to be block or inline')]);
  // It is taken out of every text, so nothing asks for its kind, and what ran before has to start again.
  expect((await marked({ kind: 'meta', moves: { en: 'title:en' } }))[0]).toBe(200);
});

test('no smaller pictures are spoken of, as nothing makes them there', async () => {
  const db = new Database(':memory:', { strict: true });
  const ask = at(db, { LINK_KEY, ORIGIN: 'https://ink.example.workers.dev' });
  const { cookie } = await ask('https://ink.example.workers.dev/api/login/key', { key: LINK_KEY });
  const { data: { key } } = await ask('https://ink.example.workers.dev/api/agents', { name: 'Writer', may: 'publish' }, { cookie });
  const call = (name: string, input: object) => ask(`https://ink.example.workers.dev/v1/${name}`, input, { authorization: `Bearer ${key}` });
  const { data: { id } } = await call('create_post', { title: 'Rain', slug: 'rain', markdown: 'It rains.', share_image: `https://ink.example.workers.dev/media/${'a'.repeat(32)}.jpg` });
  expect((await call('publish_post', { post: id })).data).toMatchObject({ published: true });
  const page = await ask('https://ink.example.workers.dev/read/rain');
  expect(page.text.includes('class="cover"')).toBe(true);
  expect(page.text.includes('srcset')).toBe(false);
  expect((await call('connect_storage', { shrink: true })).text).toContain('Nothing here can make pictures smaller');
});
