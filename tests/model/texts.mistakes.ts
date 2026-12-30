import type { Mistakes } from '../models.ts';

const BOARDS = 'packages/core/src/server/boards.ts';
const BEFORE = 'packages/core/src/server/board-before.ts';
const UNREAD = 'packages/core/src/server/unread.ts';
const LOST = 'packages/merge/src/lost.ts';
const APART = 'packages/merge/src/reconcile.ts';
const WRITE = 'packages/text/src/yjs.ts';

export default {
  mistakes: [
    // What the agent says of a card is written over what the owner wrote in it and it never saw.
    { model: 'board-agent.tear.ts', file: BOARDS, right: 'const meant = against(knew ?? {}, live, together(drawn.said, live));', wrong: 'const meant = against(wordsOf(live), live, together(drawn.said, live));', finds: 'no-word-of-the-owner-is-lost' },
    // What an earlier change of it learned is taken for what the next one, already sent, was written on.
    { model: 'board-agent.tear.ts', file: BOARDS, right: 'const knew = said === null ? null : had?.(board.id, file) ?? null;', wrong: 'const knew = said === null ? null : reader?.knows(body)(board.id, file) ?? null;', finds: 'no-word-of-the-owner-is-lost' },
    // A card that the agent never read is written over or taken away by it.
    { model: 'board-agent.tear.ts', file: BOARDS, right: 'if (was === undefined) return theirs !== \'\';', wrong: 'if (was === undefined) return false;', finds: 'no-word-of-the-owner-is-lost' },
    // Its right is taken while the picture is made, and nobody asks again.
    { model: 'board-agent.tear.ts', file: BOARDS, right: 'still?.();\n      const old', wrong: 'void still;\n      const old', finds: 'a-right-taken-away-stays' },
    // The view without an agent keeps the picture that shows what it wrote.
    { model: 'board-agent.tear.ts', file: BEFORE, right: 'if (added.length || removed.length || changed.length) node', wrong: 'if (added.length || removed.length) node', finds: 'the-view-shows-its-board' },
    // A card that an agent put there, and the owner then wrote on, goes with what the agent did.
    { model: 'board-agent.tear.ts', file: UNREAD, right: 'if (!then) { if (stands !== made || codes.get(id) !== codeOf(item)) written.add(id); continue; }', wrong: 'if (!then) continue;', finds: 'no-word-of-the-owner-is-lost' },
    // What was written into a paragraph that was thrown out before it came is kept nowhere.
    { model: 'apart.fuzz.ts', file: LOST, right: 'found.unborn = came.some(dead);', wrong: 'found.unborn = false;', finds: 'what-is-not-in-the-text-is-kept' },
    // What one wrote where the other moved the line is taken out there, and not put in anywhere.
    { model: 'apart.fuzz.ts', file: APART, right: 'else { out(place); put(place.unit[side]!, at); }', wrong: 'else out(place);', finds: 'what-was-put-in-stands' },
    // The whole text is laid over the shared one in one go, and what is typed meanwhile lands elsewhere.
    { model: 'apart.fuzz.ts', file: WRITE, right: 'return stops.length > MOST_STEPS ? [node] : [...stops, node];', wrong: 'return [node];', finds: 'what-is-typed-meanwhile-stays-where-it-was' },
  ],
} satisfies Mistakes;
