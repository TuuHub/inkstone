// An update takes the old files off the server while people have the old page
// open. What such a page loads only later must be with it already, or bring the
// new page.

import { expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { late } from '../src/client/sync/renew.ts';

test('the page names everything it loads later', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'inkstone-late-'));
  try {
    const build = Bun.spawn(['bun', 'x', 'vite', 'build', '--outDir', dist, '--logLevel', 'error'], { cwd: join(import.meta.dir, '..'), stdout: 'ignore', stderr: 'pipe', env: { ...process.env, NODE_ENV: 'production' } });
    expect([await build.exited, await new Response(build.stderr).text()]).toEqual([0, '']);
    const page = readFileSync(join(dist, 'index.html'), 'utf8');
    const code = readdirSync(join(dist, 'assets')).filter((name) => name.endsWith('.js'));
    expect(code.some((name) => name.startsWith('Blocks-'))).toBe(true);
    expect(code.filter((name) => !page.includes(`/assets/${name}`))).toEqual([]);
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
