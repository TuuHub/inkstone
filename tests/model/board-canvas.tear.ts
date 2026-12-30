// The canvas and the shared map, kept the same by `keepLive` (client/board/live.ts): two people
// have one board open, each on a graph of their own, and move, write in, put in, join, take away
// and bring to the front what is on it, a hand still down or not, and take it back and do it again.
// They hear of each other late.
//
// Covers: once all is quiet each graph shows what the map says, both maps say the same, and what
// only one of them did is as they left it; taking back takes nothing of the other's words.
// Bounds: two people, four things, journeys of fourteen steps. The graph is X6's own, with its
// cells and what it tells of them, but nothing is drawn: the ways of lines, how tall words are and
// the pointer itself are not here (tests/browser/board*.ts). A thing taken away and brought back
// while another works in it is a new one to Yjs, as in board.tear.ts.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { Graph, Model, type Cell, type Node as CellNode } from '@antv/x6';
import * as Y from 'yjs';

import { edgeOf, itemOf, itemsOf, nodeOf, redraw, shapes } from '#widgets/board-draw.ts';
import { joinLive, liveName, readLive } from '#widgets/board-live.ts';
import type { Item, Node } from '#widgets/board.ts';
import { keepLive } from '../../src/client/board/live.ts';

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
type Act = { op: 'move' | 'write' | 'take' | 'front'; who: Who; at: number } | { op: 'put' | 'link' | 'undo' | 'redo' | 'down' | 'up' | 'hear'; who: Who } | { op: 'beat' | 'quiet' };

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
      done: () => undefined, followed: () => undefined, parted: () => undefined, can: () => undefined, failed: (error) => { wrong.push(String(error)); },
    });
    return [who, { doc, map, graph, live, area, wrong }];
  })) as unknown as Record<Who, { doc: Y.Doc; map: Y.Map<unknown>; graph: Graph; live: ReturnType<typeof keepLive>; area: Map<string, () => void>; wrong: string[] }>;
  return { desks, count: 0, gone: new Set<string>(), moved: new Map<string, { by: Set<string>; x: number }>(), words: new Map<string, { id: string; by: Who }>(), undone: false, wrong: [] as [string, string][] };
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
  if (step.op === 'undo' || step.op === 'redo') {
    const before = new Set(graph.getCells().map(({ id }) => id));
    const had = new Set(readLive(map)!.items.flatMap(({ text }) => text?.split(' ') ?? []));
    live[step.op]();
    for (const [word, { id, by }] of world.words) {
      const cell = graph.getCellById(id);
      if (by !== who && had.has(word) && cell && !(cell.getData<Item>().text ?? '').includes(word)) world.wrong.push(['taking-back-takes-ones-own', `${who} took back ${word} of ${by}`]);
    }
    for (const id of before) if (!graph.getCellById(id)) world.gone.add(id);
    world.undone = true;
    return;
  }
  const n = world.count += 1;
  live.step();
  if (step.op === 'put') graph.addCell(graph.createNode(nodeOf({ id: `n${n}`, kind: 'box', x: 0, y: 300, w: 100, h: 50, text: `n${n}` }, live.top())));
  else {
    const all = things(graph);
    if (step.op === 'link') { if (all.length > 1) graph.addCell(graph.createEdge(edgeOf({ id: `l${n}`, kind: 'line', from: all[0]!.id, to: all.at(-1)!.id }, live.top()))); return; }
    if (!('at' in step)) return;
    const cell: CellNode | undefined = all[step.at % (all.length || 1)];
    if (!cell) return;
    if (step.op === 'move') { const x = 1000 + n; cell.setPosition(x, 0); world.moved.set(cell.id, { by: new Set([...world.moved.get(cell.id)?.by ?? [], who]), x }); }
    else if (step.op === 'write') { const item = itemOf(cell as Cell) as Node; world.words.set(`w${n}`, { id: cell.id, by: who }); redraw(cell, { ...item, text: `${item.text ?? ''} w${n}` }); }
    else if (step.op === 'front') cell.setZIndex(live.top());
    else { world.gone.add(cell.id); graph.removeCell(cell); }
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
    for (const [id, { by, x }] of world.moved) { const item = items.find((one) => one.id === id) as Node | undefined; if (by.size === 1 && !world.gone.has(id) && item?.x !== x) wrong.push(['what-one-did-stays', `${id} at ${item?.x}, put at ${x}`]); }
    for (const [word, { id }] of world.words) if (!world.gone.has(id) && !items.some(({ text }) => text?.includes(word))) wrong.push(['nothing-is-lost', `${word}: ${JSON.stringify(items.map(({ text }) => text))}`]);
  }
  return wrong;
}

const desk = host<World, Act, [string, string][] | null, null>({
  open: async () => open(),
  act: async (world, step) => { act(world, step); return step.op === 'quiet' ? quiet(world) : null; },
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
