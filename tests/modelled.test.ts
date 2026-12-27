// What goes wrong only when things happen in an unlucky order is not found by trying it, and
// nobody thinks of it by themselves. So it is asked for here: code that several change at once,
// that has to be done whole or not at all, or that puts what strangers wrote on the page has a
// model in tests/model, and the model has shown that it notices a mistake in that very file.

import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Mistakes } from './models.ts';

const HERE = join(import.meta.dir, 'model');
const lists = await Promise.all(readdirSync(HERE).filter((file) => file.endsWith('.mistakes.ts')).map(async (file) => (await import(join(HERE, file)) as { default: Mistakes }).default));
/** Every file that a mistake was put into, and a model found it. */
const SHOWN = new Set(lists.flatMap(({ mistakes }) => mistakes.map(({ file }) => file)));

/** What gives such code away, and what to do about it. */
const RISKS: [name: string, sign: RegExp, how: string][] = [
  ['several change it at once', /\.transact\(|\bapplyUpdate\(|new (?:Y\.)?UndoManager\(/u, '*.tear.ts: several copies, each hearing of the others late (board.tear.ts)'],
  ['it is done whole or not at all', /\bdb\.transaction\(|\.transactionSync\(|blockConcurrencyWhile\(|navigator\.locks|\bindexedDB\.open\(|\.setAlarm\(/u, '*.tear.ts: the code itself, stopped at any step (once.tear.ts); or *.tla.ts, where what it talks to is not here (wants.tla.ts)'],
  ['what others wrote becomes a part of the page', /dangerouslySetInnerHTML|\.innerHTML = /u, '*.fuzz.ts: thousands of nasty ones, looked at as a browser reads them (board-safe.fuzz.ts); or a proof'],
];

/** Read, and there is nothing in it that an order of things could break: why, in a sentence. */
const PLAIN: Record<string, string> = {
  'packages/widgets/src/board-draw.ts': 'It puts there what `partHtml` gives, which board-safe.fuzz.ts goes through.',
  'src/client/board/Shelf.tsx': 'It shows what `partHtml` gives, which board-safe.fuzz.ts goes through, of words of its own.',
};

/** From before this was asked for. It only gets shorter: whoever changes one of these gives it its model. */
const OPEN = new Set<string>([
  'packages/core/src/server/agents.ts',
  'packages/core/src/server/board-before.ts',
  'packages/core/src/server/boards.ts',
  'packages/core/src/server/db.ts',
  'packages/core/src/server/home.ts',
  'packages/core/src/server/machine.ts',
  'packages/core/src/server/model.ts',
  'packages/core/src/server/outlets.ts',
  'packages/core/src/server/people.ts',
  'packages/core/src/server/speech/index.ts',
  'packages/core/src/server/unread.ts',
  'packages/core/src/server/words.ts',
  'packages/merge/src/lost.ts',
  'packages/merge/src/reconcile.ts',
  'packages/text/src/yjs.ts',
  'packages/theme/src/scripts/sound.ts',
  'src/client/Desk.tsx',
  'src/client/Docs.tsx',
  'src/client/History.tsx',
  'src/client/board/Canvas.tsx',
  'src/client/board/live.ts',
  'src/client/editor/HtmlBlock.tsx',
  'src/client/editor/Pieces.ts',
  'src/client/editor/Source.tsx',
  'src/client/editor/maths.ts',
  'src/client/editor/piece.ts',
  'src/client/editor/stage.ts',
  'src/client/face/FacePicker.tsx',
  'src/client/guest.ts',
  'src/client/library.tsx',
  'src/client/outside/text.ts',
  'src/client/outside/turn.ts',
  'src/client/speech-anywhere.ts',
  'src/client/sync/disk.ts',
  'src/client/sync/files.ts',
]);

const bare = (code: string) => code.replaceAll(/(?<=^|[\s{(,;])\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, '');
const files = ['packages/*/src/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}', 'cloudflare/**/*.{ts,js}'].flatMap((place) => [...new Bun.Glob(place).scanSync()]).filter((file) => !/node_modules|\/dist\//u.test(file)).toSorted();
const risky = new Map<string, string[]>();
for (const file of files) {
  const code = bare(await Bun.file(file).text());
  const found = RISKS.filter(([, sign]) => sign.test(code)).map(([name, , how]) => `${name}. ${how}`);
  if (found.length) risky.set(file, found);
}

test('what can go wrong by the order of things has a model that has shown it would notice', () => {
  const without = [...risky].filter(([file]) => !SHOWN.has(file) && !Object.hasOwn(PLAIN, file) && !OPEN.has(file));
  if (without.length) {
    throw new Error([
      'No model has shown that it would notice a mistake here:',
      ...without.map(([file, found]) => `  ${file}\n${found.map((one) => `    ${one}`).join('\n')}`),
      'Write one now, before the rest of the change:',
      '  1. `bun run test:models --list` says what there is. One of them may only need a step more.',
      '  2. How: node_modules/@anomaly/tear/skills/tear/SKILL.md for *.tear.ts, node_modules/tla/README.md for *.tla.ts. For sums and comparisons, LemmaScript proves them for all there is: board-order.proof.ts.',
      '  3. Plant a mistake in this very file, in a *.mistakes.ts, and see that it is found: `bun run test:models <name>`.',
      'Do not add it to OPEN. If nothing in it depends on an order, say why in PLAIN.',
    ].join('\n'));
  }
});

test('the list of what has none yet only gets shorter', () => {
  const done = [...OPEN].filter((file) => SHOWN.has(file) || !risky.has(file));
  if (done.length) throw new Error(`Take out of OPEN what has its model now, or needs none any more: ${done.join(', ')}`);
  expect(Object.entries(PLAIN).filter(([file, why]) => !risky.has(file) || SHOWN.has(file) || why.length < 30)).toEqual([]);
});

test('the line that a mistake is planted in is there, once', () => {
  // Else it is found out only when the models are gone through, which takes minutes.
  const root = join(import.meta.dir, '..');
  const often = lists.flatMap(({ mistakes }) => mistakes.flatMap(({ file, right }) => { const times = readFileSync(join(root, file), 'utf8').split(right).length - 1; return times === 1 ? [] : [`${file} has this ${times} times: ${right}`]; }));
  expect(often).toEqual([]);
});
