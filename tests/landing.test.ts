import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { openFront } from '../demo/landing/front.ts';
import { serif, WORDS, type Tongue } from '../demo/landing/words.ts';

const HERE = join(import.meta.dir, '../demo/landing');
const front = await openFront({ index: async () => '<script type="module" src="/assets/index-1.js"></script>', file: async () => new Response('import("assets/main-2.js")') });
const page = async (tongue: Tongue) => new TextDecoder().decode(Bun.gunzipSync(await (await front.page(tongue, '<title>Inkstone</title>')).bytes()));
const pageOf = { zh: await page('zh'), en: await page('en') };

test('the serif has every letter that is set in it', () => {
  // Run `python demo/landing/letters.py` when this fails.
  for (const [tongue, words] of Object.entries(WORDS)) {
    for (const [kind, text] of Object.entries(serif(words))) expect(readFileSync(join(HERE, `letters-${kind}-${tongue}.txt`), 'utf8').replace(/\n$/u, ''), `${kind} ${tongue}`).toBe([...new Set(text)].sort().join(''));
  }
});

test('the first page comes whole, in one answer that is small', async () => {
  for (const tongue of ['zh', 'en'] as const) {
    const html = pageOf[tongue];
    expect(html).toContain(`<html lang="${tongue}" data-theme="light">`);
    for (const line of [...WORDS[tongue].title, ...WORDS[tongue].yours.title]) expect(html).toContain(line);
    // Nothing that it needs to be read is fetched, and what is large never changes its face: only the letters of the text further down come later.
    expect(html).not.toContain('rel="stylesheet"');
    for (const [, address] of html.matchAll(/url\("?([^")]{1,60})/gu)) expect(address).toMatch(/^(?:data:|\/welcome\/(?:han|latin)-text-)/u);
    expect(Bun.gzipSync(html).byteLength).toBeLessThan(30_000);
    // What an image takes is known before it is there.
    for (const [image] of html.matchAll(/<img[^>]*>/gu)) expect(image).toMatch(/width="\d+" height="\d+"/u);
  }
});

test('every file it names is there', async () => {
  const named = new Set(Object.values(pageOf).flatMap((html) => [...html.matchAll(/\/welcome\/([\w.-]+)\?/gu)].map(([, name]) => name!)));
  for (const name of named) expect(front.file(`/welcome/${name}`)?.status, name).toBe(200);
  // And none lies there that is not named.
  for (const name of readdirSync(HERE).filter((one) => one.endsWith('.webp'))) expect(named.has(name), name).toBe(true);
  expect(front.file('/welcome/words.ts')).toBeNull();
  for (const name of named) expect(statSync(join(HERE, name)).size, name).toBeLessThan(120_000);
});

test('nobody who runs Inkstone for themselves gets it', async () => {
  for await (const path of new Bun.Glob('{src,packages/*/src}/**/*.{ts,tsx}').scan(join(import.meta.dir, '..'))) expect(await Bun.file(join(import.meta.dir, '..', path)).text(), path).not.toContain('demo/landing/');
});
