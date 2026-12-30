// The tasks of the benchmark, by set, and the batches a set is shared out in.
// `unseen.json` says how the product does with what nobody mended it for: who
// changes the product does not read it.

import type { Task } from './score.ts';
import practice from './practice.json';
import hand from './tasks.json';
import unseen from './unseen.json';

export const TASKS = [hand, practice, unseen].flat() as unknown as Task[];

/** `all`: every task written by hand, of the first three sets. The many kinds of picture are asked for by name. */
export const SETS = ['small', 'hard', 'scenes', 'practice', 'unseen', 'all'] as const;
export type TaskSet = (typeof SETS)[number];

export const inSet = (set: TaskSet): Task[] => TASKS.filter((task) => {
  const its = task.set ?? 'small';
  return set === 'all' ? its !== 'practice' && its !== 'unseen' : its === set;
});

/**
 * Batch `k/n`: every nth task, from the kth. The n of them have each task once, and each a mix of what
 * stands together in the set. Null where there is no such batch.
 */
export function batch<T>(all: T[], which: string): T[] | null {
  const [, k, n] = (/^(\d+)\/(\d+)$/u.exec(which) ?? []).map(Number);
  return k && n && k <= n && n <= all.length ? all.filter((_, at) => at % n === k - 1) : null;
}
