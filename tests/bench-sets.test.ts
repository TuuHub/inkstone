import { expect, test } from 'bun:test';

import { followUp, type Task, type Then } from '../bench/board/score.ts';
import { batch, inSet, SETS, TASKS } from '../bench/board/sets.ts';

// Ids and titles only: what the tasks of `unseen` ask is not for whoever changes the product.
test('each task has an id and a title of its own, by which the calls of a run are told apart', () => {
  for (const by of ['id', 'title'] as const) expect(new Set(TASKS.map((task) => task[by])).size).toBe(TASKS.length);
});

test('every task is in one set, and `all` is those written by hand', () => {
  const each = SETS.filter((set) => set !== 'all').map((set) => inSet(set).length);
  expect(each.every(Boolean)).toBe(true);
  expect(each.reduce((sum, one) => sum + one)).toBe(TASKS.length);
  expect(inSet('all')).toEqual([...inSet('small'), ...inSet('hard'), ...inSet('scenes')]);
});

test('the batches of a set have each of its tasks once, and are about as large as each other', () => {
  for (const set of SETS) {
    const all = inSet(set);
    for (const n of [1, 4, all.length]) {
      const shares = Array.from({ length: n }, (_, at) => batch(all, `${at + 1}/${n}`)!);
      expect(shares.flat().map((task) => task.id).toSorted()).toEqual(all.map((task) => task.id).toSorted());
      expect(Math.max(...shares.map((one) => one.length)) - Math.min(...shares.map((one) => one.length))).toBeLessThanOrEqual(1);
    }
  }
  for (const none of ['0/2', '3/2', '1/0', '1', 'a/b', '1/4']) expect(batch([1, 2, 3], none)).toBeNull();
});

test('a follow-up is asked for its own words and those of the first drawing that it does not take away', () => {
  const task: Task & { then: Then } = {
    id: 't', title: 't', ask: '画', words: ['男士快剪', '35', ['爸', '父'], '校招季包 ¥59', '34天', '134天'], links: [['男士快剪', '35']], inside: { 剪发: ['35'] },
    then: { ask: '改', words: ['39', '男士快剪'], absent: ['35', '父', '¥59'], gone: ['34天'] },
  };
  expect(followUp(task)).toEqual({ id: 't', title: 't', set: undefined, loose: undefined, ask: '改', words: ['男士快剪', '134天', '39'], absent: ['35', '父', '¥59'] });
});
