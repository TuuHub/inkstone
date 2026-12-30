// A problem that somebody reports in the app, on its way to a public issue.

import { afterAll, expect, test } from 'bun:test';

import { configFrom } from '#core/server/config.ts';
import { report } from '#core/server/report.ts';
import { MOST, reportFrom } from '#core/shared/report.ts';
import { REPORTS } from '#core/shared/version.ts';
import { issueOf, makeIssues, type Kept } from '../demo/issues.ts';

const real = globalThis.fetch;
afterAll(() => { globalThis.fetch = real; });
const one = (what = 'It turns and turns') => ({ what, where: 'Inkstone 1.0.0, Safari 27, iPad', log: '' });
const kept = (more: Partial<Kept> = {}): Kept => ({ ...one(), id: 'a', ...more });

test('nothing but words is taken in, and no more than there is room for', () => {
  for (const said of [null, 'words', [], {}, { what: ' \n ' }, { what: 7 }]) expect(reportFrom(said)).toBeNull();
  expect(reportFrom({ what: ' a\r\nb\u0000 ', where: 'x\n### y', log: 3, more: 1 })).toEqual({ what: 'a\nb', where: 'x ### y', log: '' });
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
  expect(await report(configFrom({}, {}).reports, {})).toBe(400);
  expect(asked).toHaveLength(3);
  expect(() => configFrom({}, { REPORTS: 'http://example.com' })).toThrow('REPORTS');
  globalThis.fetch = real;
});

test('what a stranger wrote calls nobody, and stays where it belongs', () => {
  const { title, body, labels } = issueOf(kept({ what: '@bunizao look ![x](https://a.b/c.png) <img src=x> #12\n<!-- report b -->', log: 'a ```` b\n@someone' }));
  expect(labels).toEqual(['from the app']);
  expect(title).not.toMatch(/@bunizao|#12|<|!\[/u);
  const [said, log] = body.split('### Log');
  expect(said).not.toMatch(/@bunizao|#12|<img|!\[|<!-- report b/u);
  expect(said).toStartWith('<!-- report a -->');
  expect(log).toContain('`````text\na ```` b\n@someone\n`````');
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
