// An update takes the old files off the server while people have the old page
// open. What such a page loads only later must be with it already, or bring the
// new page.

import { expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { answerOf, patiently, Refused } from '../src/client/api.ts';
import { halfWritten, late, minds, whenLoaded } from '../src/client/sync/renew.ts';

test('the page names everything it loads later', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'inkstone-late-'));
  try {
    const build = Bun.spawn(['bun', 'x', 'vite', 'build', '--outDir', dist, '--logLevel', 'error'], { cwd: join(import.meta.dir, '..'), stdout: 'ignore', stderr: 'pipe', env: { ...process.env, NODE_ENV: 'production' } });
    expect([await build.exited, await new Response(build.stderr).text()]).toEqual([0, '']);
    const page = readFileSync(join(dist, 'index.html'), 'utf8');
    const code = readdirSync(join(dist, 'assets')).filter((name) => name.endsWith('.js'));
    expect(code.some((name) => name.startsWith('Blocks-'))).toBe(true);
    // Whoever reads the manual gets that and not the editor.
    const reader = readFileSync(join(dist, 'assets', code.find((name) => name.startsWith('reader-'))!), 'utf8');
    const asks = [...reader.matchAll(/from\s*"\.\/([\w-]+\.js)"/gu)].map(([, name]) => name!);
    expect(asks.some((name) => name.startsWith('Docs-'))).toBe(true);
    expect(asks.filter((name) => /^(?:main|library|Writing|embeds|Desk)-/u.test(name))).toEqual([]);
    expect(code.filter((name) => !page.includes(`/assets/${name}`))).toEqual([]);
    expect(page).not.toContain('prefetch');
  } finally { rmSync(dist, { recursive: true, force: true }); }
}, 60_000);

test('what is gone from the server brings the new page, and is only then said to have failed', async () => {
  const gone = () => Promise.reject(new Error('404'));
  let asked = 0;
  const anew = (will: boolean) => () => { asked += 1; return Promise.resolve(will); };
  expect(await late(() => Promise.resolve('here'), anew(true))).toBe('here');
  expect(asked).toBe(0);
  // It is being loaded anew: nothing is shown to have failed meanwhile.
  expect(await Promise.race([late(gone, anew(true)).then(() => 'came', () => 'failed'), Bun.sleep(20).then(() => 'waits')])).toBe('waits');
  // No network, or it was loaded anew just now.
  await expect(late(gone, anew(false))).rejects.toThrow('404');
  expect(asked).toBe(2);
});

test('the app is kept for later also when it comes after the page has loaded', () => {
  const real = { document: globalThis.document, window: globalThis.window };
  const page = { readyState: 'interactive' };
  const waits: (() => void)[] = [];
  let kept = 0;
  Object.assign(globalThis, { document: page, window: { addEventListener: (_: string, run: () => void) => waits.push(run) } });
  try {
    whenLoaded(() => { kept += 1; });
    expect(kept).toBe(0);
    for (const run of waits) run();
    expect(kept).toBe(1);
    page.readyState = 'complete';
    whenLoaded(() => { kept += 1; });
    expect([kept, waits.length]).toEqual([2, 1]);
  } finally { Object.assign(globalThis, real); }
});

test('a question asked while the server is away is asked again, and a no is an answer', async () => {
  const waited: number[] = [];
  const wait = (ms: number) => { waited.push(ms); return Promise.resolve(); };
  const answers = (...said: (Error | string)[]) => () => { const next = said.length > 1 ? said.shift()! : said[0]!; return next instanceof Error ? Promise.reject(next) : Promise.resolve(next); };
  const away = new Refused(502, {});
  expect(await patiently(answers(away, new TypeError('Failed to fetch'), away, 'here'), Infinity, wait)).toBe('here');
  expect(waited).toEqual([500, 1000, 2000]);
  waited.length = 0;
  for (const no of [new Refused(401, { error: 'login' }), new Refused(503, { error: 'full' })]) await expect(patiently(answers(no), Infinity, wait)).rejects.toBe(no);
  expect(waited).toEqual([]);
  await expect(patiently(answers(away), 10_000, wait)).rejects.toBe(away);
  expect(waited.reduce((sum, ms) => sum + ms, 0)).toBeLessThanOrEqual(10_000);
});

test('a line that is not sent yet holds the new page off, but not for ever', () => {
  const page = new EventTarget();
  minds(page);
  const types = (value: string, within: string | null) => {
    const field = Object.assign(new EventTarget(), { value, isConnected: true, closest: () => within });
    page.dispatchEvent(Object.defineProperty(new Event('input'), 'target', { value: field }));
    return field;
  };
  expect(halfWritten(null)).toBe(false);
  const comment = types('Three umbr', 'form');
  // Also while they look something up in the text beside it.
  expect([halfWritten(comment), halfWritten(null)]).toEqual([true, true]);
  expect(halfWritten(comment, Date.now() + 6 * 60_000)).toBe(false);
  comment.value = '';
  expect(halfWritten(comment)).toBe(false);
  const words = types('A cat', 'dialog');
  words.isConnected = false;
  expect(halfWritten(words)).toBe(false);
  // A field of the page itself keeps what it has when it is left.
  const title = types('Rain', null);
  expect([halfWritten(title), halfWritten(null)]).toEqual([true, false]);
});

test('an answer that breaks off on its way is not taken for an empty one', async () => {
  const cut = (status: number) => new Response(new ReadableStream({
    start: (body) => body.enqueue(new TextEncoder().encode('{"choice":')),
    pull: (body) => body.error(new Error('gone')),
  }), { status });
  await expect(answerOf(cut(200))).rejects.toThrow('gone');
  await expect(answerOf(new Response('<!doctype html>'))).rejects.toThrow();
  // A no stands however little of it came.
  await expect(answerOf(cut(403))).rejects.toMatchObject({ status: 403, data: {} });
  await expect(answerOf(Response.json({ error: 'demo' }, { status: 403 }))).rejects.toMatchObject({ status: 403, data: { error: 'demo' } });
  expect(await answerOf<object>(new Response(null, { status: 204 }))).toEqual({});
  expect(await answerOf<object>(Response.json({ choice: 1 }))).toEqual({ choice: 1 });
});
