// A problem that somebody reports in the app, on its way to a public issue.

import { afterAll, expect, test } from 'bun:test';

import type { House } from '#core/server/app.ts';
import { configFrom } from '#core/server/config.ts';
import { report, runsOn } from '#core/server/report.ts';
import { masked, MOST, reportFrom } from '#core/shared/report.ts';
import { REPORTS } from '#core/shared/version.ts';
import { issueOf, makeIssues, type Kept } from '../demo/issues.ts';

const real = globalThis.fetch;
afterAll(() => { globalThis.fetch = real; });
const one = (what = 'It turns and turns') => ({ what, where: 'Inkstone 1.0.0, Safari 27, iPad', log: '' });
const kept = (more: Partial<Kept> = {}): Kept => ({ ...one(), id: 'a', ...more });

test('nothing but words is taken in, and no more than there is room for', () => {
  for (const said of [null, 'words', [], {}, { what: ' \n ' }, { what: 7 }]) expect(reportFrom(said)).toBeNull();
  expect(reportFrom({ what: ' a\r\nb\u0000 ', where: 'x  y\n\n z', log: 3, more: 1 })).toEqual({ what: 'a\nb', where: 'x y\nz', log: '' });
  const long = reportFrom({ what: 'a'.repeat(9999), log: `${'old '.repeat(9999)}new` })!;
  expect([long.what.length, long.log.length, long.log.endsWith('new')]).toEqual([MOST.what, MOST.log, true]);
});

test('this server hands it on, unless it was told not to', async () => {
  const asked: { url: string; body: unknown }[] = [];
  let status = 200;
  globalThis.fetch = (async (url: string, init: RequestInit) => { asked.push({ url, body: JSON.parse(init.body as string) }); return new Response('{}', { status }); }) as unknown as typeof fetch;
  expect(await report(configFrom({}, {}).reports, { ...one(), secret: 'x' })).toBe(200);
  expect(asked).toEqual([{ url: REPORTS, body: one() }]);
  expect(await report(configFrom({}, { REPORTS: 'https://example.com/in' }).reports, one())).toBe(200);
  expect(asked[1]!.url).toBe('https://example.com/in');
  status = 429;
  expect(await report(configFrom({}, {}).reports, one())).toBe(429);
  expect(await report(configFrom({}, { REPORTS: 'off' }).reports, one())).toBe(404);
  for (const said of [{}, null, { ...one(), what: ' ' }]) expect(await report(configFrom({}, {}).reports, said)).toBe(400);
  expect(asked).toHaveLength(3);
  expect(() => configFrom({}, { REPORTS: 'http://example.com' })).toThrow('REPORTS');
  globalThis.fetch = real;
});

test('how a server runs is told by its kind, without a name or an address', () => {
  const on = (env: Record<string, string>, kept: 'disk' | 'bucket' | 'r2' = 'disk', atEdge = false) => runsOn({ config: configFrom({}, env), files: { kept } as House['files'], atEdge });
  const here = `${process.platform} ${process.arch}, Bun ${Bun.version}`;
  expect(on({ INKSTONE_IMAGE: '1', ORIGIN: 'https://secret.example' }, 'bucket')).toBe(`Docker, ${here}, HTTPS, files in a bucket`);
  expect(on({ ORIGIN: 'http://10.0.0.7:4680' })).toBe(`Without Docker, ${here}, HTTP, files on disk`);
  expect(on({}, 'r2', true)).toBe('Cloudflare, files in R2');
});

test('what a stranger wrote calls nobody, and stays where it belongs', () => {
  const { title, body, labels } = issueOf(kept({ what: '@bunizao look ![x](https://a.b/c.png) <img src=x> #12\n<!-- report b -->', log: 'a ```` b\n@someone' }));
  expect(labels).toEqual(['from the app']);
  expect(title).not.toMatch(/@bunizao|#12/u);
  expect(issueOf(kept({ what: 'A & <b>' })).title).toBe('A & <b>');
  const [said, log] = body.split('### Log');
  expect(said).not.toMatch(/@bunizao|#12|<img|!\[|<!-- report b/u);
  expect(said).toStartWith('<!-- report a -->');
  expect(log).toContain('```text\na `` b\n@someone\n```');
  // GitHub turns away what is longer.
  expect(issueOf(kept({ what: '&'.repeat(MOST.what), log: '`'.repeat(MOST.log) })).body.length).toBeLessThan(65_536);
  expect([...issueOf(kept({ what: '长'.repeat(200) })).title]).toHaveLength(80);
});

test('stopped anywhere, each report becomes one issue', async () => {
  // It stops at every single step there is, before that step was done or right after.
  for (const done of [false, true]) for (let stop = 0; stop < 8; stop += 1) {
    const waiting = new Map(['a', 'b', 'c'].map((id) => [id, kept({ id })]));
    const issues: { body: string }[] = [];
    let step = 0;
    const at = <T>(work: () => T) => { const stops = step++ === stop; if (stops && !done) throw new Error('stopped'); const got = work(); if (stops) throw new Error('stopped'); return got; };
    const run = () => makeIssues(
      { waiting: async () => at(() => [...waiting.values()]), drop: async (id) => { at(() => waiting.delete(id)); } },
      async (_, init) => at(() => (init ? issues.unshift(JSON.parse(init.body)) : [...issues])),
    );
    await run().catch(() => undefined);
    await run();
    expect([waiting.size, issues.map(({ body }) => body.match(/report (\w)/u)![1]).toSorted()]).toEqual([0, ['a', 'b', 'c']]);
  }
});

test('one that says nothing, and one GitHub does not take, hold up none behind them', async () => {
  const waiting = new Map([kept({ id: 'a', what: '' }), kept({ id: 'b', what: 'no' }), kept({ id: 'c' })].map((one) => [one.id, one]));
  const made: string[] = [];
  const run = makeIssues({ waiting: async () => [...waiting.values()], drop: async (id) => { waiting.delete(id); } }, async (_, init) => {
    if (!init) return [];
    if (init.body.includes('report b')) throw new Error('422');
    return made.push(init.body);
  });
  await expect(run).rejects.toThrow('1 of 3 failed');
  expect([[...waiting.keys()], made.length]).toEqual([['b'], 1]);
});

test('what tells who or where somebody is does not come out', () => {
  const said = 'Ada <ada.l@example.co.uk> at 192.168.1.20:4000, 2001:db8::7 and 13812345678: https://blog.example.com/p/x?y=1，key sk-proj-a1b2c3d4e5f6g7h8i9j0k1l2, see https://github.com/TuuHub/inkstone/issues/3';
  expect(masked(said)).toBe('Ada <[email]> at [ip], [ip] and [phone]: [link]，key [key], see https://github.com/TuuHub/inkstone/issues/3');
  const log = '2026-12-30T14:12:31.384Z ERROR 2fc error TypeError x is undefined\n    at read (/assets/main-DQrM5zN_.js:2:345)\n2026-12-30T14:12:31.384Z INFO  2fc at /p/k3j9x2\nChrome 159, 1180x760 at 2, Inkstone 1.0.0-beta.12';
  expect(masked(log)).toBe(log);
  expect(masked(masked(said))).toBe(masked(said));
});
