// The canvas and the shared map, kept the same by `keepLive` (client/board/live.ts): two people
// have one board open, each on a graph of their own, and move, write in, put in, join, take away
// and bring to the front what is on it, a hand still down or not, and take it back and do it again.
// Some move one further out than a board takes.
// In a test of its own one takes a thing away and brings it back while the other writes on it, or both move it at once
// and one takes that back.
// In a second test one also turns a thing, drags a handle of all of them, or moves one by finger
// and takes that back. They hear of each other late.
//
// Covers: once all is quiet each graph shows what the map says, both maps say the same, and what
// only one of them did is as they left it; taking back takes nothing of the other's words.
// What would leave a thing that no board takes is not done at all, and nothing goes missing for it.
// A drag of a handle writes only what it changes (`gesture`), and a finger that takes its move
// back takes nothing of the other's (`mark`).
// Bounds: two people, four things, journeys of fourteen steps. The graph is X6's own, with its
// cells and what it tells of them, but nothing is drawn: the ways of lines, how tall words are and
// the pointer itself are not here (tests/browser/board*.ts). A thing taken away and brought back
// while another works in it is a new one to Yjs, as in board.tear.ts.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { Graph, Model, type Cell, type Node as CellNode } from '@antv/x6';
import * as Y from 'yjs';

import { edgeOf, itemOf, itemsOf, nodeOf, redraw, shapes } from '#board/draw.ts';
import { joinLive, liveName, readLive } from '#board/live.ts';
import { scaled } from '#board/shape.ts';
import type { Item, Node } from '#board/board.ts';
import { gesture, keepLive } from '../../src/client/board/live.ts';

/** A clock that only goes on when it is told to. The beats of the canvas go by it. */
const waits = new Map<number, () => void>();
let count = 0;
const heard = new Map<string, Set<() => void>>();
Object.assign(globalThis, {
  addEventListener: (name: string, run: () => void) => { heard.set(name, (heard.get(name) ?? new Set()).add(run)); },
  removeEventListener: (name: string, run: () => void) => { heard.get(name)?.delete(run); },
  // Every thing is as tall as it says.
  document: { createElement: () => ({ style: {}, offsetHeight: 0, remove: () => undefined }), body: { append: () => undefined } },
  window: { setTimeout: (run: () => void) => { waits.set(count += 1, run); return count; }, clearTimeout: (id: number) => { waits.delete(id); } },
});
const beat = () => { const due = [...waits]; for (const [id, run] of due) if (waits.delete(id)) run(); return due.length > 0; };

shapes({ parts: {}, fill: () => undefined });

/** X6's graph without what draws it. */
function graphOf(): Graph {
  const model = new Model();
  const graph = Object.create(Graph.prototype) as Graph & { model: Model };
  const known: Record<string, unknown> = { model, findViewByCell: () => null, startBatch: (name: string) => { model.startBatch(name as never); return graph; }, stopBatch: (name: string) => { model.stopBatch(name as never); return graph; } };
  for (const name of ['getCells', 'getNodes', 'getEdges', 'removeCell', 'addCell', 'resetCells', 'on', 'off'] as const) known[name] = (...said: unknown[]) => (model[name] as (...given: unknown[]) => unknown).apply(model, said);
  known.getCellById = (id: string) => model.getCell(id);
  known.createNode = (node: object) => model.createNode(node as never);
  known.createEdge = (edge: object) => model.createEdge(edge as never);
  for (const [name, value] of Object.entries(known)) Object.defineProperty(graph, name, { value, configurable: true });
  return graph;
}

const BOTH = ['ada', 'lin'] as const;
type Who = (typeof BOTH)[number];
type Act = { op: 'move' | 'write' | 'take' | 'front' | 'finger' | 'crossed' | 'both'; who: Who; at: number } | { op: 'put' | 'link' | 'undo' | 'redo' | 'down' | 'up' | 'hear' | 'turn' | 'stretch' | 'back'; who: Who } | { op: 'far'; who: Who; at: number; down: boolean } | { op: 'beat' | 'quiet' };
/** A drag of a handle of all the things, from when it began. */
interface Held { was: Item[]; over: ReturnType<typeof gesture>; far: number }

const NAME = liveName('b');
const FIRST = JSON.stringify({ board: 1, id: 'b', items: [
  { id: 'a', kind: 'box', x: 0, y: 0, w: 100, h: 50, text: 'a' }, { id: 'b', kind: 'box', x: 200, y: 0, w: 100, h: 50, text: 'b' },
  { id: 'c', kind: 'oval', x: 400, y: 0, w: 100, h: 50, text: 'c' }, { id: 'l', kind: 'line', from: 'a', to: 'b' },
] });

function open() {
  waits.clear();
  const areas: Record<string, Map<string, () => void>> = {};
  const desks = Object.fromEntries(BOTH.map((who, index) => {
    const doc = new Y.Doc();
    doc.clientID = index + 1;
    const map = doc.getMap(NAME);
    doc.transact(() => joinLive(map, FIRST));
    const graph = graphOf();
    const area = areas[who] = new Map();
    const wrong: string[] = [];
    const live = keepLive(graph, map, { addEventListener: (name: string, run: () => void) => area.set(name, run), removeEventListener: () => undefined } as never, {
      done: () => undefined, followed: () => undefined, parted: () => undefined, can: () => undefined, refused: () => undefined, failed: (error) => { wrong.push(String(error)); },
    });
    return [who, { doc, map, graph, live, area, wrong }];
  })) as unknown as Record<Who, { doc: Y.Doc; map: Y.Map<unknown>; graph: Graph; live: ReturnType<typeof keepLive>; area: Map<string, () => void>; wrong: string[] }>;
  return { desks, count: 0, gone: new Set<string>(), moved: new Map<string, { by: Set<string>; x: number }>(), words: new Map<string, { id: string; by: Who }>(), undone: false, wrong: [] as [string, string][], own: { ada: new Set<string>(), lin: new Set<string>() }, held: {} as Partial<Record<Who, Held>>, fingers: {} as Partial<Record<Who, { back: () => void; moved: Set<string> }>> };
}
type World = ReturnType<typeof open>;

const things = (graph: Graph) => graph.getNodes().toSorted((a, b) => (a.id < b.id ? -1 : 1));
function act(world: World, step: Act): void {
  if (step.op === 'quiet') return;
  if (step.op === 'beat') { beat(); return; }
  if (!('who' in step)) return;
  const { who } = step;
  const { doc, map, graph, live, area } = world.desks[who];
  if (step.op === 'hear') { const other = world.desks[who === 'ada' ? 'lin' : 'ada'].doc; Y.applyUpdate(doc, Y.encodeStateAsUpdate(other, Y.encodeStateVector(doc)), 'theirs'); return; }
  // The pointer goes down on one canvas, and is let go anywhere.
  if (step.op === 'down') { live.step(); area.get('pointerdown')?.(); return; }
  if (step.op === 'up') { for (const run of heard.get('pointerup') ?? []) run(); return; }
  // A handle of all that is there is taken hold of, and pulled on for as long as the journey goes (Hold.tsx).
  if (step.op === 'stretch') {
    let held = world.held[who];
    if (!held) { const was = things(graph).map((cell) => itemOf(cell as Cell)); held = world.held[who] = { was, over: gesture(was), far: 0 }; live.step(); }
    const from = { x: 0, y: 0, w: 500, h: 50 };
    // Higher alone, which moves nothing sideways.
    const next = scaled(held.was, from, { ...from, h: from.h + (held.far += 10) });
    for (const item of held.over(next, things(graph).map((cell) => itemOf(cell as Cell)))) redraw(graph.getCellById(item.id), item);
    live.flush();
    return;
  }
  // A finger takes back what it moved, as a second one comes down (touch.ts).
  if (step.op === 'back') {
    const finger = world.fingers[who];
    if (!finger) return;
    const spots = () => new Map(things(graph).map((cell) => [cell.id, `${cell.getPosition().x} ${cell.getPosition().y}`]));
    const before = spots();
    finger.back();
    for (const [id, spot] of spots()) if (!finger.moved.has(id) && spot !== before.get(id)) world.wrong.push(['only-ones-own-is-taken-back', `${who} put back ${id}`]);
    // Where it stood before the finger is not followed here.
    for (const id of finger.moved) world.moved.set(id, { by: new Set(BOTH), x: 0 });
    delete world.fingers[who];
    return;
  }
  // The other takes one thing away and brings it back, and what is written on it in between is on nothing: it is gone by then, and still in sight.
  if (step.op === 'crossed') {
    const other = who === 'ada' ? 'lin' : 'ada';
    live.catchUp();
    world.desks[other].live.catchUp();
    const cell = things(graph)[step.at % (things(graph).length || 1)];
    if (!cell || !world.desks[other].graph.getCellById(cell.id)) return;
    world.desks[other].live.step();
    world.desks[other].graph.removeCell(cell.id);
    world.desks[other].live.flush();
    act(world, { op: 'hear', who });
    live.step();
    const item = itemOf(cell as Cell) as Node;
    redraw(cell, { ...item, text: `${item.text ?? ''} unseen` });
    live.flush();
    world.desks[other].live.undo();
    world.undone = true;
    return;
  }
  // Both move one thing unaware of one another, and one of them takes it back.
  if (step.op === 'both') {
    const other = who === 'ada' ? 'lin' : 'ada';
    const id = things(graph)[step.at % (things(graph).length || 1)]?.id;
    const x = 2000 + (world.count += 1);
    for (const one of [other, who] as const) {
      const cell = world.desks[one].graph.getCellById(id ?? '') as CellNode | null;
      world.desks[one].live.step();
      cell?.setPosition(x + BOTH.indexOf(one), 0);
      cell?.setSize(200 + BOTH.indexOf(one), 90);
      world.desks[one].live.flush();
    }
    if (id) world.moved.set(id, { by: new Set(BOTH), x });
    act(world, { op: 'hear', who });
    act(world, { op: 'undo', who });
    // It is as large as somebody made it, and not as one that says nothing of it.
    const now = readLive(map)!.items.find((item) => item.id === id) as Node | undefined;
    if (now && ![100, 200, 201].includes(now.w)) world.wrong.push(['taking-back-takes-ones-own', `${id} is ${now.w} wide, which nobody made it`]);
    return;
  }
  // One thing goes further out than a board takes, and another a little along with it, by a key or under a hand that the board is followed beneath.
  if (step.op === 'far') {
    live.catchUp();
    const all = things(graph);
    if (all.length < 2) return;
    const [one, two] = [all[step.at % all.length]!, all[(step.at + 1) % all.length]!];
    live.step();
    const spots = () => (readLive(map)!.items as Node[]).filter(({ id }) => id === one.id || id === two.id).map(({ id, x, y }) => `${id} ${x} ${y}`).toSorted().join();
    const before = spots();
    if (step.down) area.get('pointerdown')?.();
    one.setPosition(200_000, 0);
    two.setPosition(two.getPosition().x + 5, two.getPosition().y);
    live.flush();
    if (spots() !== before) world.wrong.push(['none-of-it-goes', `${who}: ${before}, then ${spots()}`]);
    // Followed while the hand is still on it, and then let go.
    live.catchUp();
    for (const run of heard.get('pointerup') ?? []) run();
    beat();
    // Nor does it stay out there on the canvas, which would show what the board does not say.
    if ([one, two].some((cell) => graph.getCellById(cell.id) && (cell.getPosition().x > 100_000))) world.wrong.push(['the-canvas-shows-the-board', `${who} still has ${one.id} far out`]);
    return;
  }
  if (step.op === 'undo' || step.op === 'redo') {
    live.catchUp();
    const before = new Set(graph.getCells().map(({ id }) => id));
    const nodes = things(graph).map(({ id }) => id);
    const had = new Set(readLive(map)!.items.flatMap(({ text }) => text?.split(' ') ?? []));
    live[step.op]();
    for (const [word, { id, by }] of world.words) {
      const cell = graph.getCellById(id);
      // The thing itself is gone by rights only where the one who takes back had put it there, or taken it away.
      const lost = cell ? !(cell.getData<Item>().text ?? '').includes(word) : !world.own[who].has(id);
      if (by !== who && had.has(word) && lost) world.wrong.push(['taking-back-takes-ones-own', `${who} took back ${word} of ${by}`]);
    }
    for (const id of nodes) if (!graph.getCellById(id) && !world.own[who].has(id)) world.wrong.push(['taking-back-takes-ones-own', `${who} took ${id} away`]);
    for (const id of before) if (!graph.getCellById(id)) world.gone.add(id);
    world.undone = true;
    return;
  }
  const n = world.count += 1;
  live.step();
  if (step.op === 'put') world.own[who].add(`n${n}`);
  if (step.op === 'put') graph.addCell(graph.createNode(nodeOf({ id: `n${n}`, kind: 'box', x: 0, y: 300, w: 100, h: 50, text: `n${n}` }, live.top())));
  else {
    const all = things(graph);
    if (step.op === 'link') { if (all.length > 1) graph.addCell(graph.createEdge(edgeOf({ id: `l${n}`, kind: 'line', from: all[0]!.id, to: all.at(-1)!.id }, live.top()))); return; }
    if (step.op === 'turn') { all[0]?.rotate(n, { absolute: true }); return; }
    if (!('at' in step)) return;
    const cell: CellNode | undefined = all[step.at % (all.length || 1)];
    if (!cell) return;
    if (step.op === 'move' || step.op === 'finger') {
      if (step.op === 'finger') world.fingers[who] ??= { back: live.mark(), moved: new Set() };
      const x = 1000 + n;
      cell.setPosition(x, 0);
      world.moved.set(cell.id, { by: new Set([...world.moved.get(cell.id)?.by ?? [], who]), x });
      world.fingers[who]?.moved.add(cell.id);
    }
    else if (step.op === 'write') { const item = itemOf(cell as Cell) as Node; world.words.set(`w${n}`, { id: cell.id, by: who }); redraw(cell, { ...item, text: `${item.text ?? ''} w${n}` }); }
    else if (step.op === 'front') cell.setZIndex(live.top());
    else { world.own[who].add(cell.id); world.gone.add(cell.id); graph.removeCell(cell); }
  }
}

function quiet(world: World): [string, string][] {
  for (const run of heard.get('pointerup') ?? []) run();
  for (let turns = 0, still = 0; still < 2; turns += 1) {
    if (turns > 60) return [['it-comes-to-rest', 'each goes on telling the other']];
    const before = BOTH.map((who) => String(Y.encodeStateVector(world.desks[who].doc))).join();
    for (const who of BOTH) act(world, { op: 'hear', who });
    const had = beat();
    still = !had && before === BOTH.map((who) => String(Y.encodeStateVector(world.desks[who].doc))).join() ? still + 1 : 0;
  }
  const wrong: [string, string][] = [...world.wrong];
  wrong.push(...BOTH.flatMap((who) => world.desks[who].wrong.map((said): [string, string] => ['the-canvas-shows-the-board', said])));
  const plain = (items: readonly Item[]) => JSON.stringify(items.map((item) => Object.fromEntries(Object.entries(item).toSorted(([a], [b]) => (a < b ? -1 : 1)))));
  const [ada, lin] = BOTH.map((who) => {
    const { map, graph } = world.desks[who];
    const said = plain(readLive(map)!.items);
    const shown = plain(itemsOf(graph));
    if (shown !== said) wrong.push(['the-canvas-shows-the-board', `${who} sees ${shown}, and it is ${said}`]);
    return said;
  });
  if (ada !== lin) wrong.push(['all-sides-agree', `${ada} / ${lin}`]);
  const { items } = readLive(world.desks.ada.map)!;
  if (!world.undone) {
    for (const id of ['a', 'b', 'c', ...world.own.ada, ...world.own.lin]) if (!world.gone.has(id) && !items.some((one) => one.id === id)) wrong.push(['nothing-goes-out-of-reach', id]);
    for (const [id, { by, x }] of world.moved) { const item = items.find((one) => one.id === id) as Node | undefined; if (by.size === 1 && !world.gone.has(id) && item?.x !== x) wrong.push(['what-one-did-stays', `${id} at ${item?.x}, put at ${x}`]); }
    for (const [word, { id }] of world.words) if (!world.gone.has(id) && !items.some(({ text }) => text?.includes(word))) wrong.push(['nothing-is-lost', `${word}: ${JSON.stringify(items.map(({ text }) => text))}`]);
  }
  return wrong;
}

const desk = host<World, Act, [string, string][] | null, null>({
  open: async () => open(),
  // What taking back may not do is seen at once.
  act: async (world, step) => { act(world, step); return step.op === 'quiet' ? quiet(world) : step.op === 'back' ? world.wrong : null; },
  observe: async () => null,
  close: async (world) => { for (const { live, doc } of Object.values(world.desks)) { live.stop(); doc.destroy(); } heard.clear(); },
});

const STEPS = 14;
export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-canvas',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'beat' }, 6), choice<Act>({ op: 'quiet' }, 3),
    ...BOTH.flatMap((who) => [
      choice<Act>({ op: 'hear', who }, 4), ...(['put', 'link', 'undo', 'redo', 'down', 'up'] as const).map((op) => choice<Act>({ op, who }, op === 'undo' ? 4 : 1)),
      ...(['move', 'write', 'take', 'front'] as const).flatMap((op) => [0, 1, 2].map((at) => choice<Act>({ op, who, at }, op === 'write' ? 2 : 1))),
    ]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});

/**
 * The same two, with a hand on a handle: one turns a thing, drags a handle of all of them, or moves
 * one by finger and takes that back, while the other draws. A test of its own, as among all of the
 * above these would seldom come in the order that goes wrong.
 */
export const hands = test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-hands',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'beat' }, 6), choice<Act>({ op: 'quiet' }, 4),
    ...BOTH.flatMap((who) => [
      choice<Act>({ op: 'hear', who }, 6), ...(['turn', 'stretch'] as const).map((op) => choice<Act>({ op, who }, 2)), choice<Act>({ op: 'back', who }, 6),
      ...[1, 2].flatMap((at) => (['move', 'write', 'finger'] as const).map((op) => choice<Act>({ op, who, at }))),
    ]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});

/** And with things that are put further out than a board takes, among all else. A test of its own, or the rest would seldom come in its order. */
export const far = test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-far',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'beat' }, 6), choice<Act>({ op: 'quiet' }, 3),
    ...BOTH.flatMap((who) => [
      choice<Act>({ op: 'hear', who }, 4), ...(['put', 'link', 'down', 'up'] as const).map((op) => choice<Act>({ op, who })),
      ...[0, 1, 2].flatMap((at) => [choice<Act>({ op: 'move', who, at }), choice<Act>({ op: 'take', who, at }), ...[false, true].map((down) => choice<Act>({ op: 'far', who, at, down }, 2))]),
    ]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});

/** And where one takes a thing away and brings it back at once, while the other writes on it unaware, and where both move one and one of them takes that back. A test of its own, for the same reason. */
export const crossed = test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-crossed',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'beat' }, 6), choice<Act>({ op: 'quiet' }, 4),
    ...BOTH.flatMap((who) => [
      choice<Act>({ op: 'hear', who }, 6), choice<Act>({ op: 'undo', who }),
      ...[0, 1, 2].flatMap((at) => (['move', 'write', 'crossed', 'both'] as const).map((op) => choice<Act>({ op, who, at }))),
    ]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
