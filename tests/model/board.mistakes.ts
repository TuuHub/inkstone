import type { Mistakes } from '../models.ts';

const LIVE = 'packages/widgets/src/board-live.ts';
const BOARD = 'packages/widgets/src/board.ts';
const ROWS = 'packages/widgets/src/board-rows.ts';
const KIND = 'packages/widgets/src/board-kinds/kind.ts';
const LOOKS = 'packages/widgets/src/board-looks.ts';
const SVG = 'packages/widgets/src/board-svg.ts';
const PIECES = 'packages/core/src/server/board-svg.ts';

export default {
  mistakes: [
    // One put between two others gets the number of the lower, and lies wherever its id puts it.
    { model: 'board-order.proof.ts', file: LIVE, right: 'Number.isFinite(top) ? Math.floor(top) + 1 : 0;', wrong: 'Number.isFinite(top) ? Math.floor(top) : 0;', finds: 'TheyLieAsGiven' },
    // Two with one number are both given another, each time the board is written.
    { model: 'board-order.proof.ts', file: LIVE, right: '(was.z > top || (was.z === top && item.id > under));', wrong: '(was.z > top);', finds: 'NothingIsWrittenTwice' },
    { model: 'board-room.proof.ts', file: BOARD, right: 'one.x >= x + w + CLEAR ||', wrong: 'one.x >= x + CLEAR ||', finds: 'ItTouchesNothing' },
    { model: 'board-room.proof.ts', file: BOARD, right: 'const [APART, CLEAR] = [24, 12];', wrong: 'const [APART, CLEAR] = [14, 12];', finds: 'ThereIsAlwaysRoom' },
    // The words of a thing are written anew, and what another writes in them at the same time goes.
    { model: 'board.tear.ts', file: LIVE, right: "if (next === now.slice(0, WORDS)) return;\n    for (const { at, gone, put } of edits(now, next)) { held.delete(at, gone); held.insert(at, put); }", wrong: 'if (next === now.slice(0, WORDS)) return;\n    void edits; map.set(key, new Y.Text(next));', finds: 'nothing-is-lost' },
    // A line whose thing another took away meanwhile.
    { model: 'board.tear.ts', file: LIVE, right: "every((end) => typeof end !== 'string' || there.has(end)));", wrong: "every((end) => typeof end !== 'string' || there.size >= 0));", finds: 'a-board-is-whole' },
    // Everything is put into the map again, over what others moved.
    { model: 'board.tear.ts', file: LIVE, right: 'else if (!same(map.get(key), value)) map.set(key, value); };', wrong: 'else map.set(key, value); };', finds: 'what-one-did-stays' },
    // The outline of one, and the size that another drew theirs at.
    { model: 'board.tear.ts', file: LIVE, right: ", ['outline', 'd', 'view']]", wrong: ']', finds: 'an-outline-is-of-one-hand' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: 'if (!now) { if (!before) out.push(item); }', wrong: 'if (!now) { out.push(item); }', finds: 'what-is-taken-is-gone' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: "if (key === 'text') out[key] =", wrong: "if (key === 'words') out[key] =", finds: 'no-words-are-dropped' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: 'for (const { kind } of out) if (Object.hasOwn(known, kind)) parts[kind] = known[kind]!;', wrong: '', finds: 'what-comes-of-it-is-a-board' },
    // Where a thing lies puts a frame into one that is said to be in it.
    { model: 'board-nest.fuzz.ts', file: 'packages/core/src/server/board-place.ts', right: '(id) => !holds(one.id, id)', wrong: '() => true', finds: 'what-is-said-to-be-in-a-frame-is' },
    { model: 'board-nest.fuzz.ts', file: 'packages/core/src/server/board-layout.ts', right: 'if (seen.has(up)) { parents.delete(id); break; }', wrong: 'if (seen.has(up)) break;', finds: 'every-thing-has-a-box' },
    { model: 'board-merge.exhaust.ts', file: ROWS, right: 'const row = same && to.row > from.row ? to.row - 1 : to.row;', wrong: 'const { row } = to;', finds: 'a-row-goes-where-it-is-put' },
    { model: 'board-safe.fuzz.ts', file: BOARD, right: ".replace(/</gu, '\\\\u003c');", wrong: ';', finds: 'the-code-ends-no-tag' },
    { model: 'board-safe.fuzz.ts', file: KIND, right: "text.replace(/[&<>\"]/gu,", wrong: "text.replace(/[&>\"]/gu,", finds: 'nothing-runs' },
    { model: 'board-safe.fuzz.ts', file: LOOKS, right: "color: [isColour, 'a CSS colour'],", wrong: "color: [(said) => typeof said === 'string', 'a CSS colour'],", finds: 'nothing-is-fetched' },
    // Copies that name one another are drawn until there is no end of them.
    { model: 'board-safe.fuzz.ts', file: SVG, right: 'if (work > MOST_WORK) throw SPENT;', wrong: '', finds: 'a-picture-holds-nothing-up' },
    // Tags within tags, thousands deep, end the stack.
    { model: 'board-safe.fuzz.ts', file: PIECES, right: 'deep > DEEPEST ? tooDeep() :', wrong: '', finds: 'it-is-refused-in-words' },
  ],
} satisfies Mistakes;
