import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, normalize } from 'node:path';

// One of its own, which nobody has told anything.
const own = async (): Promise<typeof import('../src/given.ts')> => await import(`${import.meta.dir}/../src/given.ts?own`) as typeof import('../src/given.ts');

test('a page that was told nothing shows the words of what a board brings, and none of its HTML', async () => {
  const { given } = await own();
  for (const bad of ['<img src=x onerror=a()>Price', '<scr<script>ipt>a()</script>', '<svg/onload=a()', '<b title=">"><i>x</i>', '<!-- <img src=x onerror=a()> -->', '<<img src=x onerror=a()>']) expect(given.html(bad)).not.toMatch(/[<>]/u);
  // What was made harmless before stays as it is.
  expect(given.html('<h3>A &amp; &lt;b&gt;</h3>')).toBe('A &amp; &lt;b&gt;');
  expect(given.code('a < "b"', 'js')).toBe('a &lt; &quot;b&quot;');
});

test('what it is told holds from then on, and the rest stays', async () => {
  const { give, given } = await own();
  const { code } = given;
  give({ html: (said) => said.toUpperCase() });
  expect(given.html('<b>a</b>')).toBe('<B>A</B>');
  expect(given.code).toBe(code);
});

test('it is built on the parts below it, and knows nothing of what holds a board', () => {
  const root = join(import.meta.dir, '..');
  const files = ['src', 'page'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((name) => join(folder, name))).filter((name) => /\.tsx?$/u.test(name));
  const others = files.flatMap((name) => [...readFileSync(join(root, name), 'utf8').matchAll(/(?:from|import)\s*\(?'(\.[^']+)'/gu)]
    .map(([, to]) => normalize(join('board', name, '..', to!)).split('/')[0]!));
  expect([...new Set(others)].filter((part) => part !== 'board' && part !== '..').toSorted()).toEqual(['merge', 'text', 'ui']);
});

test('it is told to what draws: in the package that people install, the rest has a copy of its own', async () => {
  expect(Object.keys(await import('../src/index.ts'))).not.toContain('give');
  expect(readFileSync(join(import.meta.dir, '../src/draw.ts'), 'utf8')).toContain("export { give, type Given } from './given.ts';");
  expect(readFileSync(join(import.meta.dir, '../README.md'), 'utf8')).toContain("import { give } from '@tuuhub/inkstone/board/draw';");
});
