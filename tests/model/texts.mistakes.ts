import type { Mistakes } from '../models.ts';

const LOST = 'packages/merge/src/lost.ts';
const APART = 'packages/merge/src/reconcile.ts';
const WRITE = 'packages/text/src/yjs.ts';

export default {
  mistakes: [
    // What was written into a paragraph that was thrown out before it came is kept nowhere.
    { model: 'apart.fuzz.ts', file: LOST, right: 'found.unborn = came.some(dead);', wrong: 'found.unborn = false;', finds: 'what-is-not-in-the-text-is-kept' },
    // What one wrote where the other moved the line is taken out there, and not put in anywhere.
    { model: 'apart.fuzz.ts', file: APART, right: 'else { out(place); put(place.unit[side]!, at); }', wrong: 'else out(place);', finds: 'what-was-put-in-stands' },
    // The whole text is laid over the shared one in one go, and what is typed meanwhile lands elsewhere.
    { model: 'apart.fuzz.ts', file: WRITE, right: 'return stops.length > MOST_STEPS ? [node] : [...stops, node];', wrong: 'return [node];', finds: 'what-is-typed-meanwhile-stays-where-it-was' },
  ],
} satisfies Mistakes;
