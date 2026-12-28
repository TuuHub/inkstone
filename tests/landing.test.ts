import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { openFront } from '../demo/landing/front.ts';
import { serif, WORDS, type Tongue } from '../demo/landing/words.ts';

const HERE = join(import.meta.dir, '../demo/landing');
const front = await openFront({ index: async () => '<script type="module" src="/assets/index-1.js"></script>', file: async () => new Response('import("assets/main-2.js")') });
const page = async (tongue: Tongue) => new TextDecoder().decode(Bun.gunzipSync(await (await front.page(tongue, '<title>Inkstone</title>')).bytes()));
const pageOf = { zh: await page('zh'), ja: await page('ja'), en: await page('en') };

test('the serif has every letter that is set in it', () => {
  // Run `python demo/landing/letters.py` when this fails.
  for (const tongue of ['zh', 'ja'] as const) for (const [kind, text] of Object.entries(serif(WORDS[tongue]))) expect(readFileSync(join(HERE, `letters-${kind}-${tongue}.txt`), 'utf8').trim(), `${kind}, ${tongue}`).toBe([...new Set(text)].filter((letter) => letter >= '\u2E80' || '“”'.includes(letter)).sort().join(''));
  for (const text of Object.values(serif(WORDS.en))) expect(text).toMatch(/^[\x20-\x7F\xA0·’]*$/u);
});

test('whoever writes over the headline has the letters for it', async () => {
  for (const [tongue, most, words] of [['zh', 6600, '今天下雨了，我和淼淼炖一锅馄饨'], ['ja', 3000, '今日は雨。ラーメンを食べて、猫と昼寝した「夢」の話']] as const) {
    const css = await front.file(pageOf[tongue].match(/data-write="([^?"]+)/u)![1]!)!.text();
    const has = [...css.matchAll(/unicode-range:([^;]+)/gu)].flatMap(([, range]) => range!.split(',').map((code) => String.fromCodePoint(parseInt(code.slice(2), 16))));
    expect(has.length).toBeGreaterThan(most);
    for (const letter of words) expect(has.includes(letter) || serif(WORDS[tongue]).large.includes(letter), letter).toBe(true);
    for (const [, address] of css.matchAll(/url\(([^?)]+)/gu)) expect(front.file(address!)?.status, address).toBe(200);
  }
});

test('the first page comes whole, in one answer that is small', async () => {
  for (const tongue of ['zh', 'ja', 'en'] as const) {
    const html = pageOf[tongue];
    expect(html).toContain(`<html lang="${tongue}"`);
    for (const line of [...WORDS[tongue].title, ...Object.values(WORDS[tongue].acts).flatMap(({ title, facts }) => [...title, ...facts.flat()])]) expect(html).toContain(line);
    // Nothing that it needs to be read is fetched, and what is seen first never changes its face: only the letters further down come later.
    expect(html).not.toContain('rel="stylesheet"');
    for (const [, address] of html.matchAll(/src:url\(([^)]{1,60})/gu)) expect(address).toMatch(tongue !== 'en' ? /^(?:data:|\/welcome\/(?:text-(?:zh|ja)|latin-text|latin-large)\.)/u : /^(?:data:|\/welcome\/latin-text\.)/u);
    expect(Bun.gzipSync(html).byteLength).toBeLessThan(50_000);
    // What an image takes is known before it is there.
    for (const [image] of html.matchAll(/<img[^>]*>/gu)) expect(image).toMatch(/width="\d+" height="\d+"/u);
  }
});

test('the window of the app comes with what moves it, not in the page', async () => {
  for (const tongue of ['zh', 'ja', 'en'] as const) {
    const code = await front.file(pageOf[tongue].match(/src="([^"?]+)[^"]*" defer/u)![1]!)!.text();
    const { tree } = WORDS[tongue].library;
    for (const said of [WORDS[tongue].me, tree[0]![0] as string, WORDS[tongue].advice, WORDS[tongue].yours]) expect(code, said).toContain(said);
    expect(code).toMatch(/^const DESK=\{"html":"<div class=\\"desk/u);
    expect(pageOf[tongue]).not.toContain('desk-top');
    // Whoever sees no script run reads the text all the same.
    expect(pageOf[tongue]).toContain(WORDS[tongue].text.title);
  }
});

test('every file it names is there', async () => {
  const named = new Set(Object.values(pageOf).flatMap((html) => [...html.matchAll(/\/welcome\/([\w.-]+)\?/gu)].map(([, name]) => name!)));
  for (const name of named) expect(front.file(`/welcome/${name}`)?.status, name).toBe(200);
  // And none lies there that is not named.
  for (const name of [...readdirSync(HERE), ...readdirSync(join(import.meta.dir, '../src/client/ui/stone'))].filter((one) => /\.(?:webp|avif)$/u.test(one))) expect(named.has(name), name).toBe(true);
  expect(front.file('/welcome/words.ts')).toBeNull();
  // The stone says whose it is wherever its picture goes.
  for (const name of named) if (name.endsWith('.avif')) expect(await front.file(`/welcome/${name}`)!.text(), name).toContain('© TuuHub');
  for (const name of named) expect((await front.file(`/welcome/${name}`)!.bytes()).byteLength, name).toBeLessThan(120_000);
});

test('what is passed on with its address shows the headline that it has', async () => {
  // Run `bun demo/landing/card.ts` when this fails.
  const bytes = readFileSync(join(HERE, 'card.jpg'));
  expect(bytes.subarray(6, 6 + bytes.readUInt16BE(4) - 2).toString('utf8')).toBe(`${WORDS.en.title.join(' ')} © TuuHub`);
  // WhatsApp shows nothing larger.
  expect(bytes.byteLength).toBeLessThan(300_000);
});

test('no graphics card draws dots where the shadow of the stone ends', async () => {
  // Past a branch it is not said how fast anything changes from one point to the next, and some cards then take the picture at its smallest.
  const drawn = (await Bun.file(join(import.meta.dir, '../src/client/ui/water.ts')).text()).match(/void main\(\)\{\n[^`]+/u)![0];
  const [before, ...after] = drawn.split(/^ *if\(/mu);
  expect(before).toContain('dFdx(');
  expect(after.length).toBeGreaterThan(1);
  for (const part of after) expect(part).not.toMatch(/\b(?:texture|dFdx|dFdy|fwidth)\(/u);
});

test('nobody who runs Inkstone for themselves gets it', async () => {
  for await (const path of new Bun.Glob('{src,packages/*/src}/**/*.{ts,tsx}').scan(join(import.meta.dir, '..'))) expect(await Bun.file(join(import.meta.dir, '..', path)).text(), path).not.toContain('demo/landing/');
});
