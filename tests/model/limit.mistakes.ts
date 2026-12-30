import type { Mistakes } from '../models.ts';

const LIMIT = 'packages/speech/src/limit.ts';

export default {
  mistakes: [
    // The place is given up before the next one has it, and whoever comes in between takes it too.
    { model: 'limit.exhaust.ts', file: LIMIT, right: 'if (next) next();\n      else running -= 1;', wrong: 'running -= 1;\n      if (next) queueMicrotask(() => { running += 1; next(); });', finds: 'no-more-than-may' },
    // The last to come goes first.
    { model: 'limit.exhaust.ts', file: LIMIT, right: 'waiting.shift()', wrong: 'waiting.pop()', finds: 'each-in-its-turn' },
    // What was let go of begins all the same.
    { model: 'limit.exhaust.ts', file: LIMIT, right: 'waiting.length = 0;', wrong: '', finds: 'each-in-its-turn' },
  ],
} satisfies Mistakes;
