import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Texts } from '../../text/src/index.ts';
import kit from '../package.json';

const packages = join(import.meta.dir, '../..');
const read = (file: string) => readFileSync(join(packages, file), 'utf8');

test('every part is in the kit, and in its README', () => {
  const parts = readdirSync(packages).filter((name) => existsSync(join(packages, name, 'src/index.ts')) && name !== 'core');
  for (const part of parts) {
    expect(Object.keys(kit.exports)).toContain(`./${part}`);
    expect(read('kit/README.md')).toContain(`@tuuhub/inkstone/${part}\``);
    expect(read(`${part}/README.md`)).toStartWith(`# @tuuhub/inkstone/${part}\n`);
  }
});

test('what the kit is built from is there, and what it shares is optional', () => {
  for (const file of Object.values(kit.exports)) {
    const [, name] = typeof file === 'string' ? file.match(/^\.\/dist\/(.+)\.js$/u) ?? [] : [];
    if (name) expect({ name, there: existsSync(join(packages, `${name}.ts`)) }).toEqual({ name, there: true });
  }
  expect(Object.keys(kit.peerDependenciesMeta)).toEqual(Object.keys(kit.peerDependencies));
});

test('a post and the interface can stand on one page', () => {
  const texts = new Texts();
  const html = texts.html(texts.fromMarkdown(read('../demo/bench/one-of-everything.md')));
  const used = new Set([...html.matchAll(/class="([^"]*)"/gu)].flatMap(([, names]) => names!.split(/\s+/u)));
  const drawn = `${read('ui/src/base.css')}${read('ui/src/parts.css')}`.replace(/\/\*[\s\S]*?\*\//gu, '');
  expect([...drawn.matchAll(/\.([a-z][\w-]*)/giu)].map(([, name]) => name!).filter((name) => used.has(name))).toEqual([]);
});
