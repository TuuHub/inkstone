import type { Mistakes } from '../models.ts';

const WIDGETS = 'packages/core/src/server/widgets.ts';
const DRAWN = 'packages/board/src/drawn.ts';
const LIVE = 'packages/board/src/live.ts';
const BOARD = 'packages/board/src/board.ts';
const ROWS = 'packages/board/src/rows.ts';
const CANVAS = 'src/client/board/live.ts';
const PICTURE = 'src/client/board/picture.ts';
const KIND = 'packages/board/src/kinds/kind.ts';
const LOOKS = 'packages/board/src/looks.ts';
const SVG = 'packages/board/src/svg.ts';
const PIECES = 'packages/board/src/place/svg.ts';

export default {
  mistakes: [
    // The one that comes last is given to everybody, whoever sent it.
    { model: 'board-drawn.tear.ts', file: WIDGETS, right: ' WHERE drew <> excluded.drew`', wrong: '`', finds: 'it-is-what-was-drawn-first-of-it-now' },
    // What an earlier version drew is taken for what this one draws.
    { model: 'board-drawn.tear.ts', file: WIDGETS, right: 'if (drew && drawn && (said as { drew?: unknown }).drew !== drew) return false;', wrong: '', finds: 'it-is-what-was-drawn-first-of-it-now' },
    { model: 'board-drawn.tear.ts', file: WIDGETS, right: "${anew ? ', sizes = NULL' : ''}", wrong: '', finds: 'it-is-as-tall-as-it-now-is' },
    { model: 'board-safe.fuzz.ts', file: DRAWN, right: "if (called.startsWith('on') || called === 'srcdoc') return false;", wrong: '', finds: 'nothing-in-a-drawing-runs' },
    { model: 'board-safe.fuzz.ts', file: DRAWN, right: 'read.childNodes.length !== 1 || ', wrong: '', finds: 'a-drawing-ends-where-it-began' },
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
    // All of a thing is said again when one thing of it changed, over what the other did meanwhile.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'const item = { ...current, id } as unknown as Record<string, unknown>;\n      for (const field of fields)', wrong: 'const item = { ...current, id } as unknown as Record<string, unknown>;\n      for (const field of Object.keys(now))', finds: 'what-one-did-stays' },
    // What was written here goes over what the other wrote a moment before.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: "if (was && fields.includes('text')) item.text =", wrong: "if (was && fields.includes('words')) item.text =", finds: 'nothing-is-lost' },
    // What the other took away is still seen.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'if (want.has(cell.id) || cell.id === drawing', wrong: 'if (want.size || cell.id === drawing', finds: 'the-canvas-shows-the-board' },
    // What the other did is taken back with one's own.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'trackedOrigins: new Set([HAND])', wrong: "trackedOrigins: new Set([HAND, 'theirs'])", finds: 'taking-back-takes-ones-own' },
    // A turn by the handle is not heard of, and is gone when the board is opened again.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: "'cell:change:angle', ", wrong: '', finds: 'the-canvas-shows-the-board' },
    // Put further out than a board takes, a thing is gone for whoever reads the board next.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'if (said.some((id) => !reads(items.get(id)!, board.parts))) {', wrong: 'if (said.length < 0) {', finds: 'none-of-it-goes' },
    // The board is followed while the hand is still on what was not written, and it is taken for written.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'if (!touched.has(item.id)) had.set(', wrong: 'had.set(', finds: 'the-canvas-shows-the-board' },
    // Taking back a move that another made at the same time leaves the thing without a place, and so without itself.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: '    takenBack(map, back);', wrong: '    back();', finds: 'taking-back-takes-ones-own' },
    // What was written on a thing that was gone by then stays to be seen when that comes back without it.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'if (was && !current) { seen.delete(id); continue; }', wrong: 'if (was && !current) continue;', finds: 'the-canvas-shows-the-board' },
    // A drag of a handle writes all of each thing as it was when it began.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'for (const field of fields) if (to[field] === undefined)', wrong: 'for (const field of Object.keys(to)) if (to[field] === undefined)', finds: 'nothing-is-lost' },
    // Taking back what a finger moved takes back what the other moved meanwhile.
    { model: 'board-canvas.tear.ts', file: CANVAS, right: 'if (following) since.delete(name);\n    else if', wrong: 'if', finds: 'only-ones-own-is-taken-back' },
    // A row is taken by its number, wherever others have pushed it by then.
    { model: 'board-rows.tear.ts', file: 'src/client/board/rows.ts', right: 'const row = stands(then, rows.map((one) => one.textContent ?? \'\'), was);', wrong: 'const row = stands(then, then, was);', finds: 'the-row-that-was-pressed' },
    // Whichever pointer lets go, the row is taken to be let go of.
    { model: 'board-rows.tear.ts', file: 'src/client/board/pointer.ts', right: 'if ((event as PointerEvent).pointerId === pointer) run', wrong: 'if (pointer >= 0) run', finds: 'the-pointer-that-pressed' },
    // It could not be made, and nobody tries again.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'failed = true;\n      owed = true;\n      later(AGAIN_MS);', wrong: 'failed = true;', finds: 'the-text-holds-the-board' },
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'close: () => { closed = true; void take(); return done; },', wrong: 'close: () => { closed = true; void later; return done; },', finds: 'closing-ends' },
    // What came to stand there while the picture was made is gone.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'const found = await find();\n      if (now() !== over) return false;', wrong: 'const found = await find();', finds: 'nothing-put-there-is-lost' },
    // A block that shows something else by now is given the picture all the same.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'found.filter((element) => nameIn(element) === over)', wrong: 'found', finds: 'another-block-keeps-what-was-put-in-it' },
    // A board that only says the id of one that was taken out is given that one's picture.
    { model: 'board-picture.tear.ts', file: PICTURE, right: '(isLast(board.code) ||', wrong: '(true ||', finds: 'no-board-is-put-over-another' },
    // Opened again once the other one is gone, it goes by the id that one had.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'boardIds(some, begun)', wrong: 'boardIds(some)', finds: 'opened-twice-it-is-one' },
    // Moved and written into in one change, it is taken for gone, and put in a second time.
    { model: 'board-picture.tear.ts', file: PICTURE, right: '(moved.includes(board.element) && !others.has(board.name))', wrong: 'false', finds: 'one-board-is-left-one' },
    // One that was moved while this one was taken out is taken for this one.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'moved = beside.some((element) => element._item!.deleted) ? [] : ', wrong: 'moved = ', finds: 'no-board-is-put-over-another' },
    // The picture goes on saying the id of the other.
    { model: 'board-picture.tear.ts', file: PICTURE, right: 'id: board.id ?? id }) === code', wrong: 'id }) === code', finds: 'a-board-says-which-it-is' },
    // A board whose code could not be read counts as none, and the next one takes what it said it is.
    { model: 'board-picture.tear.ts', file: PICTURE, right: "return ''; throw error; };", wrong: "return ''; return ''; };", finds: 'a-board-stays-itself' },
    // One of two blocks was moved, and is left with the old picture.
    { model: 'board-picture.tear.ts', file: PICTURE, right: '[...new Set([...elements, ...widgetsIn(text).filter((element) => nameIn(element) === known)])]', wrong: 'elements', finds: 'two-blocks-of-one-stay-one' },
    // It is put over something that was not read yet.
    { model: 'board-picture.tear.ts', file: PICTURE, right: '      await place.heard();\n', wrong: '', finds: 'the-text-holds-the-board' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: 'if (!now) { if (!before) out.push(item); }', wrong: 'if (!now) { out.push(item); }', finds: 'what-is-taken-is-gone' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: "if (key === 'text') out[key] =", wrong: "if (key === 'words') out[key] =", finds: 'no-words-are-dropped' },
    { model: 'board-merge.exhaust.ts', file: BOARD, right: 'for (const { kind } of out) if (Object.hasOwn(known, kind)) parts[kind] = known[kind]!;', wrong: '', finds: 'what-comes-of-it-is-a-board' },
    // Where a thing lies puts a frame into one that is said to be in it.
    { model: 'board-nest.fuzz.ts', file: 'packages/board/src/place/place.ts', right: '(id) => !holds(one.id, id)', wrong: '() => true', finds: 'what-is-said-to-be-in-a-frame-is' },
    { model: 'board-nest.fuzz.ts', file: 'packages/board/src/place/layout.ts', right: 'if (seen.has(up)) { parents.delete(id); break; }', wrong: 'if (seen.has(up)) break;', finds: 'every-thing-has-a-box' },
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
