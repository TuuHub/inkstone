// One board that two people and an agent work on at once, on the code that keeps it
// (widgets/board-live.ts): each has a copy of the document and hears of the others only when a
// line is up. They write in things, move them, put them in and take them away, join them, drag
// cards from column to column, take back what they did, and take the picture that readers get.
//
// Covers: once everybody has heard of everything all have the same board, and it is whole; no word
// is gone that nobody took away, and none stands twice; what only one of them changed is as they
// left it; an outline is all of one of them; taking back takes nothing of the others; the picture says the board.
// Bounds: two columns and a card to begin with, three who write, journeys of fourteen steps.
// Not here: the canvas itself (tests/browser/board*.ts), the line to the server (sync.tear.ts), when
// a picture is taken (board-picture.tear.ts), code that somebody puts into the text past the map.
// A card that two drag at once, each to another place, may stand in both: which of them is meant is
// for people to say, and nothing is lost by it. A thing taken away and brought back is a new one to
// Yjs: what others did in the old one before they heard of it is not in it, or stands in both.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { joinLive, liveName, moveRow, readLive, tookLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom, type Board, type Item, type Line, type Node } from '#widgets/board.ts';

const WHO = ['ada', 'lin', 'agent'] as const;
type Who = (typeof WHO)[number];
type Act =
  | { op: 'write' | 'move' | 'take' | 'front' | 'drag' | 'bend'; who: Who; at: number; to: number }
  | { op: 'put' | 'link' | 'undo' | 'redo' | 'picture'; who: Who }
  | { op: 'hear'; who: Who; from: Who }
  | { op: 'quiet' };

const NAME = liveName('b');
const HAND = Symbol('hand');
const FIRST = JSON.stringify({ board: 1, id: 'b', items: [
  { id: 'todo', kind: 'kanban', x: 0, y: 0, w: 240, h: 240, text: 'Todo\nk001\nk002' },
  { id: 'done', kind: 'kanban', x: 300, y: 0, w: 240, h: 240, text: 'Done\nk003' },
  { id: 'card', kind: 'card', x: 600, y: 0, w: 240, h: 96, text: 'k004' },
  { id: 'line', kind: 'line', from: 'todo', to: 'card' },
  { id: 'shape', kind: 'path', x: 900, y: 0, w: 10, h: 10, d: 'M0 0L1 1L10 10', view: [10, 10] },
] });

function open() {
  const desks = Object.fromEntries(WHO.map((who, index) => {
    const doc = new Y.Doc();
    // The same every time, or no journey could be gone again.
    doc.clientID = index + 1;
    const map = doc.getMap(NAME);
    doc.transact(() => { joinLive(map, FIRST); doc.getMap('text').set('src', boardCode(readLive(map)!)); });
    return [who, { doc, map, undo: new Y.UndoManager(map, { trackedOrigins: new Set([HAND]), captureTimeout: Infinity }) }];
  })) as Record<Who, { doc: Y.Doc; map: Y.Map<unknown>; undo: Y.UndoManager }>;
  return {
    desks,
    count: 0,
    /** Every word there ever was. */
    words: new Set(['k001', 'k002', 'k003', 'k004']),
    /** Who wrote it. */
    by: new Map<string, Who>(),
    /** Those that somebody took away, with their thing or by taking back that they wrote them. */
    gone: new Set<string>(),
    /** In which things each word was put, by whoever wrote or dragged it. With one that is taken away goes what others put there meanwhile. */
    lay: new Map<string, Set<string>>([['k001', new Set(['todo'])], ['k002', new Set(['todo'])], ['k003', new Set(['done'])], ['k004', new Set(['card'])]]),
    /** Who dragged each card, while others may not have heard of it. */
    dragged: new Map<string, Set<Who>>(),
    /** Who moved each thing, and where to. */
    moved: new Map<string, { by: Set<Who>; x: number }>(),
    wrong: [] as [string, string][],
  };
}
type World = ReturnType<typeof open>;

const board = (world: World, who: Who): Board => readLive(world.desks[who].map)!;
const nodes = (world: World, who: Who) => board(world, who).items.filter((item): item is Node => item.kind !== 'line').toSorted((a, b) => (a.id < b.id ? -1 : 1));
const wordsIn = (items: readonly Item[]) => items.flatMap(({ text = '' }) => text.match(/\w\d{3}/gu) ?? []);
const next = (world: World, who: Who) => { const word = `w${String(world.count += 1).padStart(3, '0')}`; world.words.add(word); world.by.set(word, who); return word; };
/** Whether it lay in a thing that somebody took away, be it that they thought better of it. */
const lostWith = (world: World, word: string) => [...world.lay.get(word) ?? []].some((id) => world.gone.has(id));
const put = (world: World, word: string, into: string) => world.lay.set(word, (world.lay.get(word) ?? new Set()).add(into));

/** As the canvas writes what was done on it, and boards.ts what an agent said. */
function change(world: World, who: Who, does: (items: Item[]) => Item[]): void {
  const { doc, map, undo } = world.desks[who];
  undo.stopCapturing();
  const now = board(world, who);
  doc.transact(() => writeLive(map, { ...now, items: does(now.items) }), HAND);
}

function hear(world: World, who: Who, from: Who): void {
  const [to, its] = [world.desks[who].doc, world.desks[from].doc];
  Y.applyUpdate(to, Y.encodeStateAsUpdate(its, Y.encodeStateVector(to)));
}

function act(world: World, step: Act): void {
  if (step.op === 'quiet') return;
  const { who } = step;
  const { doc, map, undo } = world.desks[who];
  if (step.op === 'hear') { hear(world, who, step.from); return; }
  if (step.op === 'picture') {
    doc.transact(() => { const code = boardCode({ ...board(world, who), id: 'b' }); doc.getMap('text').set('src', code); tookLive(map, code); });
    return;
  }
  if (step.op === 'undo' || step.op === 'redo') {
    const before = board(world, who);
    undo.stopCapturing();
    undo[step.op]();
    const after = board(world, who);
    const [had, has] = [new Set(wordsIn(before.items)), new Set(wordsIn(after.items))];
    const there = new Set(after.items.map(({ id }) => id));
    for (const { id } of before.items) if (!there.has(id)) world.gone.add(id);
    for (const word of had.difference(has)) {
      // With a thing that is taken away again goes what others wrote in it. Else only what was one's own.
      const lay = before.items.find(({ text }) => text?.includes(word))!;
      if (there.has(lay.id) && world.by.get(word) !== who && !world.dragged.get(word)?.has(who)) world.wrong.push(['taking-back-takes-ones-own', word]);
      world.gone.add(word);
    }
    for (const word of has.difference(had)) world.gone.delete(word);
    // Whose place it is now is not to be told any more.
    for (const { by } of world.moved.values()) if (by.has(who)) by.add('agent').add('ada').add('lin');
    return;
  }
  const all = nodes(world, who);
  if (step.op === 'put') {
    const word = next(world, who);
    put(world, word, `n${word}`);
    change(world, who, (items) => [...items, { id: `n${word}`, kind: 'card', x: 0, y: 400, w: 240, h: 96, text: word }]);
    return;
  }
  if (step.op === 'link') {
    if (all.length < 2) return;
    const id = `l${next(world, who)}`;
    world.words.delete(id.slice(1));
    change(world, who, (items) => [...items, { id, kind: 'line', from: all[0]!.id, to: all.at(-1)!.id }]);
    return;
  }
  if (!('at' in step)) return;
  if (step.op === 'bend') {
    const n = 20 + (world.count += 1);
    // A point at the edge, with which the outline is larger, or one inside it.
    change(world, who, (items) => items.map((one) => { const { view: [wide, high] = [1, 1] } = one as Node; return one.kind !== 'path' ? one : step.at ? { ...one, d: `M0 0L1 ${n}L${wide} ${high}` } as Item : { ...one, w: n, h: n, d: `M0 0L1 1L${n} ${n}`, view: [n, n] } as Item; }));
    return;
  }
  const item = all[step.at % (all.length || 1)];
  if (!item) return;
  if (step.op === 'write') {
    const word = next(world, who);
    put(world, word, item.id);
    change(world, who, (items) => items.map((one) => (one.id === item.id ? { ...one, text: `${one.text ?? ''}${item.kind === 'kanban' ? '\n' : ' '}${word}` } : one)));
  } else if (step.op === 'move') {
    const x = 1000 + (world.count += 1);
    change(world, who, (items) => items.map((one) => (one.id === item.id ? { ...one, x } as Item : one)));
    const was = world.moved.get(item.id);
    world.moved.set(item.id, { by: new Set([...was?.by ?? [], who]), x });
  } else if (step.op === 'take') {
    for (const word of wordsIn([item])) world.gone.add(word);
    world.gone.add(item.id);
    change(world, who, (items) => items.filter((one) => one.id !== item.id));
  } else if (step.op === 'front') {
    change(world, who, (items) => [...items.filter((one) => one.id !== item.id), item]);
  } else {
    const columns = all.filter(({ kind }) => kind === 'kanban');
    const [from, to] = [columns[step.at % (columns.length || 1)], columns[step.to % (columns.length || 1)]];
    if (!from || !to) return;
    const cards = from.text!.split('\n').slice(1).filter((line) => line.trim());
    const row = step.at % (cards.length || 1);
    undo.stopCapturing();
    if (!doc.transact(() => moveRow(map, { id: from.id, row }, { id: to.id, row: step.to }), HAND)) return;
    for (const word of cards[row]?.match(/\w\d{3}/gu) ?? []) { world.dragged.set(word, (world.dragged.get(word) ?? new Set()).add(who)); put(world, word, to.id); }
  }
}

/** What has to hold in every copy at any moment. */
function glance(world: World): [string, string][] {
  const wrong = [...world.wrong];
  for (const who of WHO) {
    const now = board(world, who);
    const there = new Set(now.items.filter(({ kind }) => kind !== 'line').map(({ id }) => id));
    if (new Set(now.items.map(({ id }) => id)).size !== now.items.length) wrong.push(['a-board-is-whole', `${who}: an id twice`]);
    for (const item of now.items) if (item.kind === 'line' && [(item as Line).from, (item as Line).to].some((end) => !there.has(end as string))) wrong.push(['a-board-is-whole', `${who}: ${item.id} leads nowhere`]);
    if (boardCode(boardFrom(boardCode(now))) !== boardCode(now)) wrong.push(['a-board-is-whole', `${who}: its code says another`]);
    for (const item of now.items as Node[]) if (item.kind === 'path' && !item.d!.endsWith(`L${item.view!.join(' ')}`)) wrong.push(['an-outline-is-of-one-hand', `${who}: ${item.d} drawn at ${String(item.view)}`]);
    const words = wordsIn(now.items);
    for (const word of new Set(words)) if (words.filter((one) => one === word).length > 1 && (world.dragged.get(word)?.size ?? 0) < 2 && !lostWith(world, word)) wrong.push(['no-word-stands-twice', `${who}: ${word} in ${JSON.stringify(now.items.map(({ text }) => text))}`]);
  }
  return wrong;
}

/** Everybody hears of everything, and nobody does anything more. */
function quiet(world: World): [string, string][] {
  for (let round = 0; round < 2; round += 1) for (const who of WHO) for (const from of WHO) if (who !== from) hear(world, who, from);
  const wrong = glance(world);
  const [ada, ...others] = WHO.map((who) => boardCode(board(world, who)));
  for (const other of others) if (other !== ada) wrong.push(['all-sides-agree', `${ada} / ${other}`]);
  const { items } = board(world, 'ada');
  const words = new Set(wordsIn(items));
  for (const word of world.words) if (!words.has(word) && !world.gone.has(word) && !lostWith(world, word)) wrong.push(['nothing-is-lost', `${word}: ${JSON.stringify(items.map(({ text }) => text))}`]);
  for (const [id, { by, x }] of world.moved) {
    const item = items.find((one) => one.id === id) as Node | undefined;
    if (item && by.size === 1 && !world.gone.has(id) && item.x !== x) wrong.push(['what-one-did-stays', `${id} at ${item.x}, put at ${x} by ${[...by]}`]);
  }
  // Somebody looks once more, as keepPicture does, and then the text says the board.
  act(world, { op: 'picture', who: 'ada' });
  for (const who of ['lin', 'agent'] as const) hear(world, who, 'ada');
  for (const who of WHO) {
    const { doc, map } = world.desks[who];
    const code = doc.getMap('text').get('src') as string;
    const before = boardCode({ ...board(world, who), id: 'b' });
    if (code !== before) wrong.push(['the-picture-says-the-board', `${code} / ${before}`]);
    if (boardCode({ ...doc.transact(() => joinLive(map, code)), id: 'b' }) !== before) wrong.push(['the-picture-says-the-board', `opening it changes it: ${before}`]);
  }
  return wrong;
}

const desk = host<World, Act, [string, string][] | null, [string, string][]>({
  open: async () => open(),
  act: async (world, step) => { act(world, step); return step.op === 'quiet' ? quiet(world) : null; },
  observe: async (world) => glance(world),
  close: async (world) => { for (const { doc } of Object.values(world.desks)) doc.destroy(); },
});

const STEPS = 14;
const found = (wrong: [string, string][]) => { for (const [rule, said] of wrong) assert(false, rule, said); };
export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  // Every journey ends with everybody having heard of everything.
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'quiet' }),
    ...WHO.flatMap((who) => [
      ...WHO.filter((from) => from !== who).map((from) => choice<Act>({ op: 'hear', who, from }, 2)),
      ...(['put', 'link', 'undo', 'redo', 'picture'] as const).map((op) => choice<Act>({ op, who }, op === 'undo' ? 2 : 1)),
      ...[0, 1].map((at) => choice<Act>({ op: 'bend', who, at, to: 0 }, 2)),
      ...(['write', 'move', 'take', 'front', 'drag'] as const).flatMap((op) => [0, 1, 2].flatMap((at) => (op === 'drag' ? [0, 1] : [0]).map((to) => choice<Act>({ op, who, at, to })))),
    ]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { if (said) found(said as [string, string][]); },
  check: (world) => { found(world.snapshots.desk); },
});
