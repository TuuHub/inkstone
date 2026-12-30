// What `collect` of the drawing benchmark keeps of a run, asked of a stand-in for
// the demo, and what `replay` leaves alone.

import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const dirs: string[] = [];
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const BOARD = JSON.stringify({ board: 1, id: 'one', items: [] });
const widgets = ['one', 'two'].map((name) => `:::widget {src="/media/${name}.html"}\n:::`).join('\n\n');
const said = (text: string, isError = false) => Response.json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }], isError } });

/** Collects from a post with two widgets, of which the second is answered so. */
async function collect(second: () => Response) {
  using server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { params } = await request.json() as { params: { arguments: { widget?: string } } };
      const { widget } = params.arguments;
      if (!widget) return said(JSON.stringify({ markdown: widgets }));
      return widget.endsWith('one.html') ? said(BOARD) : second();
    },
  });
  const dir = mkdtempSync(join(tmpdir(), 'inkstone-collect-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ origin: `http://localhost:${server.port}`, key: 'k', posts: { architecture: 'p' } }));
  const run = Bun.spawn([process.execPath, 'bench/board/bench.ts', 'collect', dir], { cwd: ROOT, stdout: 'ignore', stderr: 'ignore' });
  const code = await run.exited;
  const kept = join(dir, 'boards', 'architecture.json');
  return { code, kept: existsSync(kept) ? JSON.parse(readFileSync(kept, 'utf8')) as unknown[] : null };
}

test('a replay into the folder that holds its run is refused before anything is thrown away', async () => {
  const out = mkdtempSync(join(tmpdir(), 'inkstone-replay-'));
  dirs.push(out);
  const of = join(out, 'run');
  mkdirSync(of);
  writeFileSync(join(out, 'replay.json'), '{}');
  writeFileSync(join(of, 'run.json'), JSON.stringify({ origin: '', key: 'k', posts: {} }));
  writeFileSync(join(of, 'calls.jsonl'), '');
  const run = Bun.spawn([process.execPath, 'bench/board/bench.ts', 'replay', of, '--out', out], { cwd: ROOT, stdout: 'ignore', stderr: 'pipe' });
  const [code, why] = await Promise.all([run.exited, new Response(run.stderr).text()]);
  expect(code).not.toBe(0);
  expect(why).toContain('holds the run');
  expect(existsSync(join(of, 'calls.jsonl'))).toBe(true);
});

test('a widget that is refused is no board, and the others are kept', async () => {
  expect(await collect(() => said('There is no widget at that address.', true))).toEqual({ code: 0, kept: [JSON.parse(BOARD)] });
});

test('a board that could not be fetched fails the collecting, and nothing is kept as if it were all', async () => {
  for (const failed of [() => new Response('no', { status: 500 }), () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32603, message: 'broke' } })]) {
    const { code, kept } = await collect(failed);
    expect(code).not.toBe(0);
    expect(kept).toBeNull();
  }
});
