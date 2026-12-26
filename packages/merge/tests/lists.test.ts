// The rules that tests/model/may_lists.fst proves of `mixLists`, asked of the function itself:
// of every two changes to a list of three names, with two new ones.

import { expect, test } from 'bun:test';

import { createMerge } from '../src/index.ts';

const { mergeRecord } = createMerge({ kindOf: () => 'list' });

/** All lists of these in which no name is twice. */
const lists = (names: string[]): string[][] => [[], ...names.flatMap((name) => lists(names.filter((other) => other !== name)).map((rest) => [name, ...rest]))];

test('of two changes to one list nothing is lost, doubled, made up or moved about', () => {
  const was = ['a', 'b', 'c'];
  const all = lists([...was, 'x', 'y']);
  let count = 0;
  for (const mine of all) for (const theirs of all) {
    const mixed = mergeRecord({ tags: was }, { tags: mine }, { tags: theirs }, () => false).set.tags as string[];
    const stays = [...was, 'x', 'y'].filter((name) => (was.includes(name) ? mine.includes(name) && theirs.includes(name) : mine.includes(name) || theirs.includes(name)));
    const both = (list: string[]) => list.filter((name) => was.includes(name) && mine.includes(name)).join('');
    const lead = both(was) === both(mine) ? theirs : mine;
    const isGood = mixed.length === new Set(mixed).size && [...mixed].sort().join('') === stays.join('')
      && mixed.filter((name) => lead.includes(name)).join('') === lead.filter((name) => stays.includes(name)).join('');
    if (!isGood) expect({ mine, theirs, mixed }).toBeNull();
    count += 1;
  }
  expect(count).toBe(326 ** 2);
}, 30_000);
