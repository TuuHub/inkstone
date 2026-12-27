// What CI does not do again has to be the same as when it was done.

import { expect, test } from 'bun:test';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parse } from 'yaml';

import { imports } from '../package.json';
import type { Mistakes } from './models.ts';
import { madeOf, waysOf } from './models.ts';

const ROOT = resolve(import.meta.dir, '..');
const MODELS = readdirSync(join(ROOT, 'tests/model')).filter((file) => /\.(?:(?:tla|tear|proof|exhaust|fuzz)\.ts|fst)$/u.test(file));

test('a model is made again when anything it imports has changed', async () => {
  const seen = new Map(MODELS.map((model) => [model, new Set(madeOf(model))]));
  const missed: string[] = [];
  for (const file of new Set([...seen.values()].flatMap((files) => [...files]))) {
    if (!/\.tsx?$/u.test(file)) continue;
    const loader = file.endsWith('x') ? 'tsx' : 'ts';
    for (const { path } of new Bun.Transpiler({ loader }).scanImports(await Bun.file(join(ROOT, file)).text())) {
      const alias = (imports as Record<string, string>)[`${path.split('/')[0]}/*`];
      if (!alias && !path.startsWith('.')) continue;
      const to = relative(ROOT, alias ? join(ROOT, dirname(alias), path.slice(path.indexOf('/') + 1)) : resolve(ROOT, dirname(file), path));
      for (const [model, files] of seen) if (files.has(file) && !files.has(to)) missed.push(`${model}: ${file} imports ${to}`);
    }
  }
  expect(missed).toEqual([]);
  // By an address that is put together, by the name of what is proved, as a worker, and what holds for all.
  expect(seen.get('order.exhaust.ts')).toContain('cloudflare/get.js');
  expect(seen.get('may.proof.ts')).toContain('packages/core/src/shared/may.ts');
  expect(seen.get('sync.tear.ts')).toContain('packages/core/src/server/avif-worker.ts');
  for (const files of seen.values()) for (const always of ['bun.lock', 'tests/models.ts', 'tests/model/tools.sh']) expect(files).toContain(always);
});

test('and where a mistake is made in it', async () => {
  for (const file of readdirSync(join(ROOT, 'tests/model')).filter((name) => name.endsWith('.mistakes.ts'))) {
    const { default: { mistakes } } = await import(join(ROOT, 'tests/model', file)) as { default: Mistakes };
    for (const { model, file: at } of mistakes) expect(madeOf(model, [at])).toContain(at);
  }
});

test('a model that is gone through in several places goes other ways in each', () => {
  for (const model of ['sync.tear.ts', 'upload.tear.ts', 'alarm.tear.ts']) {
    const ways = waysOf(model);
    expect(new Set(ways.map(({ seed }) => seed)).size).toBe(ways.length);
    expect(ways.reduce((sum, { runs }) => sum + runs, 0)).toBeGreaterThanOrEqual(100);
  }
  expect(waysOf('sync.tear.ts').length).toBeGreaterThan(1);
});

test('nothing passes before every job has', async () => {
  const { jobs } = parse(await Bun.file(join(ROOT, '.github/workflows/ci.yml')).text()) as { jobs: Record<string, { needs?: string[] }> };
  expect(jobs.passed!.needs!.toSorted()).toEqual(Object.keys(jobs).filter((name) => name !== 'passed').toSorted());
});

test('the files that are said to be slow are there', async () => {
  const { files } = await Bun.file(join(ROOT, 'tests/timings.json')).json() as { files: Record<string, number> };
  expect(Object.keys(files).filter((file) => !existsSync(join(ROOT, file)))).toEqual([]);
});
