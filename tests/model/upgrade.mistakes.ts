import type { Mistakes } from '../models.ts';

const FILE = 'tests/model/upgrade.tla.ts';

export default {
  mistakes: [
    // Nothing is noted before an update, as it was.
    { model: 'upgrade.tla.ts', file: FILE, right: "const WAY = 'restore' as Way;", wrong: "const WAY: Way = 'none';", finds: 'thereIsAlwaysAWayToRun' },
    // It is noted once the new version has had the library.
    { model: 'upgrade.tla.ts', file: FILE, right: 'one = lib; oneNeed = need; oneHurt = hurt;', wrong: "one = lib; oneNeed = need; oneHurt = kind === 'bad' && deployed === 2 ? lib : hurt;", finds: 'nothingWrittenIsLost' },
    // Whoever goes back is not given the way to undo that.
    { model: 'upgrade.tla.ts', file: FILE, right: 'union();\n  lib = one;', wrong: 'lib = one;', finds: 'nothingWrittenIsLost' },
    // A finished one that comes before its own trials.
    { model: 'version_order.fst', file: 'tests/model/version_order.fst', right: '    | [], _ -> 1\n', wrong: '    | [], _ -> -1\n', finds: 'version_order.fst(41,' },
    // Only the first part of a trial is looked at.
    { model: 'version_order.fst', file: 'tests/model/version_order.fst', right: 'else steps xs ys', wrong: 'else 0', finds: 'version_order.fst(34,' },
  ],
} satisfies Mistakes;
