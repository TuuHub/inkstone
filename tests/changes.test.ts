import { expect, test } from 'bun:test';

import { countEdits, findEdits } from '../src/client/editor/changes.ts';
import { Texts } from '../src/server/text.ts';

const texts = new Texts([]);
const told = (was: string, now: string) => {
  const [before, after] = [texts.piece(was), texts.piece(now)];
  const edits = findEdits(before, after);
  return {
    count: countEdits(after, edits),
    edits: edits.map(({ from, to, gone, inline, restyled }) => ({ came: after.textBetween(from, to, '|'), went: gone.textBetween(0, gone.size, '|'), inline, restyled })),
  };
};

test('tells what came and went in a line, at its place in the later text', () => {
  expect(told('早上七点，雨没有停。', '早上六点半，雨没有停，我走了。')).toEqual({
    count: { added: 7, removed: 2 },
    edits: [
      { came: '六点半', went: '七点', inline: true, restyled: false },
      { came: '，我走了', went: '', inline: true, restyled: false },
    ],
  });
});

test('tells whole blocks apart from edited ones', () => {
  expect(told('One line stays.\n\nThis one goes away.', '## New\n\nOne line stays.').edits).toEqual([
    { came: 'New', went: '', inline: false, restyled: false },
    { came: '', went: 'This one goes away.', inline: false, restyled: false },
  ]);
});

test('counts no letters when only the look of words changed', () => {
  expect(told('A quiet morning in the rain.', 'A **quiet** morning in the rain.')).toEqual({
    count: { added: 0, removed: 0 },
    edits: [{ came: 'quiet', went: 'quiet', inline: true, restyled: true }],
  });
});

test('finds nothing between a text and itself', () => {
  expect(told('- one\n- two', '- one\n- two').edits).toEqual([]);
});
