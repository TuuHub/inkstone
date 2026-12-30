import type { Mistakes } from '../models.ts';

const CHANGES = 'packages/widgets/src/changes.ts';
const PLACE = 'src/client/editor/widget-place.ts';

export default {
  mistakes: [
    // All that the screen had is taken for what was done on it, and what others did since is undone.
    { model: 'hand-merge.exhaust.ts', file: CHANGES, right: 'filter((key) => was.get(key) !== now.get(key))', wrong: 'filter((key) => now.has(key))', finds: 'only-what-was-changed-counts' },
    // What was taken back is there again.
    { model: 'hand-merge.exhaust.ts', file: CHANGES, right: 'new Set([...was.keys(), ...now.keys()].filter', wrong: 'new Set([...now.keys()].filter', finds: 'only-what-was-changed-counts' },
    // What another put in at another width goes elsewhere and grows.
    { model: 'hand-merge.exhaust.ts', file: CHANGES, right: '.map(fitted)', wrong: '', finds: 'put-in-stays-where-it-was-put' },
    // A copy of the one that was opened is taken for it.
    { model: 'hand-place.exhaust.ts', file: PLACE, right: 'copied && own === first ? undefined : ', wrong: '', finds: 'never-another' },
    // A widget that was not there before is taken for the one that was opened.
    { model: 'hand-place.exhaust.ts', file: PLACE, right: '(there?.title === title ? there : null)', wrong: '(there ?? all.find((one) => one.name !== own) ?? null)', finds: 'never-another' },
    // Another written over it in one step is taken for it.
    { model: 'hand-place.exhaust.ts', file: PLACE, right: '(there?.title === title ? there : null)', wrong: '(there ?? null)', finds: 'never-another' },
    // Made anew by somebody else it is lost sight of.
    { model: 'hand-place.exhaust.ts', file: PLACE, right: '(there?.title === title ? there : null)', wrong: 'null', finds: 'found-while-it-can-be-told' },
  ],
} satisfies Mistakes;
