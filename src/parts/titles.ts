// The letters for the titles at the door, cut to those that are needed: a whole
// piece of the Chinese font is up to 100 KB, and the letters of one title lie in
// several. So a title is there together with the rest of the page.
//
//   bun run letters    after a title there says something else

import { join } from 'node:path';
// @ts-expect-error: it comes without types
import subset from 'subset-font';

import { zh } from '#core/shared/words/zh.ts';

const root = join(import.meta.dir, '../..');
const OUT = join(root, 'src/client/fonts/font-title.css');
const fonts = join(root, 'node_modules/@fontsource');
/** Everything a Latin title or name is likely to have. */
const LATIN = [...Array.from({ length: 0x7e - 0x20 + 1 }, (_, at) => String.fromCodePoint(0x20 + at)), ...'‘’“”–—…·©éèêëàâäáãåçñöôòóõøüùûúßæœíìîïÉÈÀÄÅÇÑÖØÜ'].join('');

/** The Chinese letters of the titles that are always the same. */
export async function lettersOfTitles(): Promise<string[]> {
  const titles = new Set<string>();
  for (const file of ['Login.tsx', 'GuestDoor.tsx']) {
    const code = await Bun.file(join(root, 'src/client', file)).text();
    for (const [, words] of code.matchAll(/(?:<Title of=|title=)\{t\('([^']+)'\)\}/gu)) titles.add(words!);
  }
  return [...new Set([...titles].flatMap((words) => [...(zh as Record<string, string>)[words]!]))].filter((letter) => letter > '\u2e80').sort();
}

const cut = async (from: string, letters: string) => Buffer.from(await subset(Buffer.from(await Bun.file(from).arrayBuffer()), letters, { targetFormat: 'woff2' })).toString('base64');
const hex = (letter: string) => `U+${letter.codePointAt(0)!.toString(16).toUpperCase()}`;
const face = (family: string, data: string, letters: string[]) => `@font-face { font-family: '${family}'; font-weight: 500; src: url(data:font/woff2;base64,${data}) format('woff2'); unicode-range: ${letters.map(hex).join(', ')}; }`;

export async function make(): Promise<string> {
  const faces = [face('Title Serif', await cut(join(fonts, 'source-serif-4/files/source-serif-4-latin-500-normal.woff2'), LATIN), [...LATIN])];
  // Each piece of the font says which letters are in it.
  const pieces = [...(await Bun.file(join(fonts, 'noto-serif-sc/500.css')).text()).matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)[^;]*;\s*unicode-range:\s*([^;}]+)/gu)].map(([, file, ranges]) => ({
    file: file!, spans: ranges!.split(',').map((one) => one.trim().slice(2).split('-').map((end) => Number.parseInt(end, 16))),
  }));
  const left = new Set(await lettersOfTitles());
  for (const { file, spans } of pieces) {
    const here = [...left].filter((letter) => spans.some(([from, to = from]) => letter.codePointAt(0)! >= from! && letter.codePointAt(0)! <= to!));
    if (!here.length) continue;
    here.forEach((letter) => left.delete(letter));
    faces.push(face('Title Serif Chinese', await cut(join(fonts, 'noto-serif-sc', file), here.join('')), here));
  }
  if (left.size) throw new Error(`Not in the font: ${[...left].join('')}`);
  return `/* Made by \`bun run letters\`: see src/parts/titles.ts. */\n${faces.join('\n')}\n`;
}

if (import.meta.main) await Bun.write(OUT, await make());
