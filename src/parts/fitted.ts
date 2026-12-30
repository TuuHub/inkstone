// Chinese letters for a computer that has no good ones of its own, which is a
// Windows or a Linux without the fonts of Noto. Noto Sans SC is cut to the three
// weights in which it lays down as much ink as PingFang, so that a text looks as heavy
// there as on a Mac. Its size stays: the two are the same within a hundredth.
//
//   bun run parts      into dist/assets and dist/faces/face-han.css, and into dist/theme.js what asks for it
//
// None of it is in `files.json`, or everybody's offline mode would fetch it.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { isMainThread } from 'node:worker_threads';

// @ts-expect-error: it comes without types
import subset from 'subset-font';

import { fitted } from '#core/shared/fitted.ts';

const root = join(import.meta.dir, '../..');
const from = join(root, 'node_modules/@fontsource-variable/noto-sans-sc');
/** To cut them all takes most of a minute. What was cut once is kept, by what it was made of. */
const kept = join(root, 'node_modules/.cache/fitted');

/** Where Noto is as heavy as PingFang's Regular, Medium and Semibold, and what CSS asks for them by (tokens.css). */
export const WEIGHTS = [[380, '1 499'], [505, '500 599'], [585, '600 1000']] as const;

/** Its lines are as high as PingFang's too. Noto asks for more above, and Firefox then takes the middle of a word to be where it is not. */
const LINE = 'ascent-override:106%;descent-override:34%;line-gap-override:0%';

/** The slices of the font, and what is in each. */
export const slices = (css: string) => [...css.matchAll(/url\(\.\/(files\/[^)]+\.woff2)\)[^;]*;\s*unicode-range:\s*([^;}]+)/gu)].map(([, file, range]) => ({ file: file!, range: range!.trim() }));

interface Job { font: string; range: string; weight: number; into: string }

async function cut({ font, range, weight, into }: Job): Promise<void> {
  const letters = range.split(',').flatMap((one) => {
    const [first, last = first] = one.trim().slice(2).split('-').map((code) => Number.parseInt(code, 16));
    return Array.from({ length: last! - first! + 1 }, (_, at) => first! + at);
  });
  const made = await subset(readFileSync(font), letters.map((letter) => String.fromCodePoint(letter)).join(''), { targetFormat: 'woff2', variationAxes: { wght: weight } }) as Uint8Array;
  // Half a file is never taken for a whole one.
  writeFileSync(`${into}.part`, made);
  renameSync(`${into}.part`, into);
}

async function make(): Promise<void> {
  mkdirSync(kept, { recursive: true });
  const jobs: Job[] = [];
  const faces = slices(readFileSync(join(from, 'index.css'), 'utf8')).flatMap(({ file, range }) => {
    const font = join(from, file);
    const hash = createHash('sha256').update(readFileSync(font)).update(range).digest('hex').slice(0, 16);
    return WEIGHTS.map(([weight, asked]) => {
      const into = join(kept, `${weight}-${hash}.woff2`);
      if (!existsSync(into)) jobs.push({ font, range, weight, into });
      return { into, weight, asked, range };
    });
  });

  // One at a time each, and no more of them than there is to do.
  await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise<void>((done, fail) => {
    const worker = new Worker(import.meta.url);
    const next = () => { const job = jobs.pop(); if (job) worker.postMessage(job); else { worker.terminate(); done(); } };
    worker.onmessage = next;
    worker.onerror = ({ message }) => { worker.terminate(); fail(new Error(message)); };
    next();
  })));

  const sheet = faces.map(({ into, weight, asked, range }) => {
    const bytes = readFileSync(into);
    const name = `font-fitted-${weight}-${createHash('sha256').update(bytes).digest('hex').slice(0, 8)}.woff2`;
    writeFileSync(join(root, 'dist/assets', name), bytes);
    return `@font-face{font-family:'Chinese Fitted';font-display:swap;${LINE};font-weight:${asked};src:url(../assets/${name}) format('woff2');unicode-range:${range}}`;
  });
  writeFileSync(join(root, 'dist/faces/face-han.css'), `${sheet.join('\n')}\n`);
  const theme = readFileSync(join(root, 'public/theme.js'), 'utf8').trimEnd();
  writeFileSync(join(root, 'dist/theme.js'), `${theme}\n\n// Chinese letters, where there are none.\n(${fitted.toString()})();\n`);
}

if (!isMainThread) globalThis.addEventListener('message', ({ data }: MessageEvent<Job>) => void cut(data).then(() => postMessage(null)));
else if (import.meta.main) await make();
