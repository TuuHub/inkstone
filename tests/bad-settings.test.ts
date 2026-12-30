// Whatever stands in `CONFIG`, `config.json` or a variable, Inkstone either runs or says what is wrong.

import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Inkstone } from '#core/server/edge.ts';
import { readConfig } from '#core/server/machine.ts';

const LINK_KEY = 'rain on the roof';

/** What the object at Cloudflare answers on its page. */
async function says(env: Record<string, unknown>): Promise<[number, string]> {
  const db = new Database(':memory:', { strict: true });
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined, get: async () => undefined, put: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  const object = new Inkstone(state as never, { INKSTONE: {}, MEDIA: { list: async () => ({ objects: [], truncated: false }) }, ASSETS: { fetch: async () => new Response('<html></html>') }, LINK_KEY, ...env } as never);
  const answer = await object.fetch(new Request('https://ink.example.workers.dev/'));
  return [answer.status, await answer.text()];
}

const source = { key: 'bili', label: 'B', address: 'b', lookup: 'https://x/{id}' };

test('a CONFIG that will not do is named', async () => {
  for (const [CONFIG, named] of [
    ['{', 'CONFIG is not JSON'], ['{nope', 'CONFIG is not JSON'], ['null', 'all of it'], ['[]', 'all of it'], [null, 'all of it'], [5, 'all of it'],
    ['{"songSources":"x"}', 'songSources'], ['{"site":5}', 'site'], [{ site: 5 }, 'site'], [{ songSources: 5 }, 'songSources'],
    [{ songSources: [null] }, 'songSources[0]'], [{ songSources: [{ ...source, address: '(' }] }, 'songSources[0].address'],
    [{ songSources: [{ ...source, lookup: undefined }] }, 'songSources[0].lookup'], [{ preview: 5 }, 'preview'], [{ draft: false }, 'draft'], [{ site: { post: 5 } }, 'site.post'],
    [{ directives: { poem: null } }, 'directives.poem'], [{ directives: { poem: { attributes: { by: { pattern: '(' } } } } }, 'directives.poem.attributes.by.pattern'], [{ directives: { poem: { exactlyOneOf: 5 } } }, 'exactlyOneOf'], [{ code: 'x' }, 'code'],
  ] as const) expect(await says({ CONFIG })).toEqual([503, expect.stringContaining(named)]);
});

test('a variable that holds no text is named', async () => {
  for (const name of ['UNSPLASH_ACCESS_KEY', 'UNSPLASH_ACCESS_KEY_BASE64', 'UNSPLASH_ADDRESS', 'ASK_INSIDE', 'ASK_URL', 'SITE_HOOK', 'SITE_TOKEN', 'S3_ENDPOINT', 'S3_BUCKET', 'UPDATES', 'UPDATE_HOOK', 'UPDATE_TOKEN', 'SPEECH_GEMINI_URL', 'SPEECH_OPENAI_URL', 'SPEECH_INSIDE', 'LINK_KEY', 'ORIGIN', 'PORT']) {
    expect(await says({ [name]: { a: 1 } })).toEqual([503, expect.stringContaining(`${name} has to be text`)]);
  }
});

test('what is left out, empty or in order runs', async () => {
  for (const env of [{}, { CONFIG: '' }, { CONFIG: '{}' }, { UNSPLASH_ADDRESS: null, SPEECH_GEMINI_URL: null }, { PORT: 1 }, { CONFIG: { preview: null, songSources: [source], site: { post: 'https://example.com/{slug}' }, directives: { poem: { kind: 'block', attributes: { by: { pattern: '.+' } } } } } }]) {
    expect((await says(env))[0]).toBe(200);
  }
});

test('on a machine config.json is held to the same', () => {
  const folder = mkdtempSync(join(tmpdir(), 'config-'));
  const reads = (text: string) => { writeFileSync(join(folder, 'config.json'), text); return () => readConfig({}, folder); };
  try {
    expect(reads('{nope')).toThrow('config.json is not JSON');
    expect(reads('{"songSources":"x"}')).toThrow('songSources has to be a list');
    expect(reads('{"site":5}')).toThrow('site has to be an object');
    expect(reads('{"site":{"post":"https://example.com/{slug}"}}')().site!.post).toBe('https://example.com/{slug}');
  } finally { rmSync(folder, { recursive: true }); }
});

test('how much of the bucket it may fill is a number, or no end', async () => {
  for (const MEDIA_GB of ['lots', '-1', '10 GB', '']) expect([MEDIA_GB, ...await says({ MEDIA_GB })]).toEqual([MEDIA_GB, MEDIA_GB ? 503 : 200, MEDIA_GB ? expect.stringContaining('MEDIA_GB') : expect.anything()]);
  for (const MEDIA_GB of ['off', '0.5', '100']) expect((await says({ MEDIA_GB }))[0]).toBe(200);
});

test('the address of the bucket is one that readers can open', async () => {
  for (const MEDIA_URL of ['media.example.com', 'http://media.example.com', 'https://media.example.com/?a=b']) expect([MEDIA_URL, ...await says({ MEDIA_URL })]).toEqual([MEDIA_URL, 503, expect.stringContaining('MEDIA_URL')]);
  for (const MEDIA_URL of ['', 'https://media.example.com', 'https://media.example.com/', 'https://media.example.com/?', 'https://media.example.com/#']) expect((await says({ MEDIA_URL }))[0]).toBe(200);
});
