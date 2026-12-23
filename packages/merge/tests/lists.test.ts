// The rules that tests/model/may_lists.fst proves of what is written down again
// there, held against the real function: every three lists there can be of four
// names, none of them twice.

import { expect, test } from 'bun:test';

import { createMerge } from '../src/index.ts';

const { mergeRecord } = createMerge({ kindOf: () => 'list' });

const lists = (names: string[]): string[][] => [[], ...names.flatMap((name) => lists(names.filter((other) => other !== name)).map((rest) => [name, ...rest]))];

test('a name is there once when both kept it or one put it in, in the order of who changed it', () => {
  const all = lists(['a', 'b', 'c', 'd']);
  const wrong: string[] = [];
  for (const was of all) {
    for (const mine of all) {
      // What both had, as it stands with me: the same order as before, unless I changed it.
      const left = String(was.filter((name) => mine.includes(name)));
      const unmoved = left === String(mine.filter((name) => was.includes(name)));
      for (const theirs of all) {
        const stays = (name: string) => (was.includes(name) ? mine.includes(name) && theirs.includes(name) : mine.includes(name) || theirs.includes(name));
        const got = mergeRecord({ tags: was }, { tags: mine }, { tags: theirs }).set.tags as string[];
        const counts = unmoved ? theirs : mine;
        if (new Set(got).size !== got.length || String([...got].sort()) !== String(['a', 'b', 'c', 'd'].filter(stays))
          || String(got.filter((name) => counts.includes(name))) !== String(counts.filter(stays))) wrong.push(`${was} | ${mine} | ${theirs} → ${got}`);
      }
    }
  }
  expect(wrong.slice(0, 3)).toEqual([]);
});
