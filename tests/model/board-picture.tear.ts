// The picture readers get of a board, on the code that sees to it (`keepPicture` in
// client/board/picture.ts): two people have the board open, change it, and hear of each other late
// or at once; an agent changes it on the server; making a picture takes a while, fails, or is done
// when another stands there already; either of them closes the canvas at any moment.
//
// Covers: once all is quiet the text holds the board as it is, whoever left before that; closing
// comes to an end; and pictures do not go on being made of each other.
// Bounds: two people and an agent, journeys of twelve steps. The clock is made up, and time goes on
// only where a step says so. Not here: which block of the text it is (tests/browser/board*.ts), a
// browser that is shut before its picture was taken, which the next one to open the board mends.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { joinLive, liveName, readLive, tookLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, type Board } from '#widgets/board.ts';

type Who = 'ada' | 'lin';
const BOTH = ['ada', 'lin'] as const;
type Act = { op: 'change' | 'hear' | 'made' | 'fails' | 'close'; who: Who } | { op: 'agent' | 'time' | 'quiet' };

/** A clock for each, which only goes on when it is told to. */
class Clock {
  now = 0;
  private count = 0;
  private readonly waits = new Map<number, { at: number; run: () => void }>();
  setTimeout = (run: () => void, ms: number): number => { this.waits.set(this.count += 1, { at: this.now + ms, run }); return this.count; };
  clearTimeout = (id: number): void => { this.waits.delete(id); };
  /** The next that is due. False where nothing waits. */
  next(): boolean {
    const [first] = [...this.waits].toSorted(([, a], [, b]) => a.at - b.at);
    if (!first) return false;
    this.waits.delete(first[0]);
    this.now = Math.max(this.now, first[1].at);
    first[1].run();
    return true;
  }
}
const clock = new Clock();
// What tells somebody of a failure asks how the page is seen.
const matchMedia = () => ({ matches: false, addEventListener: () => undefined });
Object.assign(globalThis, { matchMedia, window: { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, addEventListener: () => undefined, matchMedia } });
const { keepPicture } = await import('../../src/client/board/picture.ts');
type Picture = ReturnType<typeof keepPicture>;

const NAME = liveName('b');
const FIRST = JSON.stringify({ board: 1, id: 'b', items: [{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 96, text: 'a' }] });
const rest = async () => { for (let turn = 0; turn < 12; turn += 1) await Promise.resolve(); };

function open() {
  clock.now = 0;
  while (clock.next()) clock.now = 0;
  const start = (index: number) => {
    const doc = new Y.Doc();
    doc.clientID = index;
    doc.transact(() => { joinLive(doc.getMap(NAME), FIRST); });
    return doc;
  };
  const server = start(3);
  server.getMap('text').set('src', boardCode({ ...readLive(server.getMap(NAME))!, id: 'b' }));
  const world = {
    server, count: 0, changes: 0, made: 0, wrong: [] as [string, string][],
    desks: {} as Record<Who, { doc: Y.Doc; picture: Picture; making: ((how: boolean) => void) | null; closed: boolean; ended: boolean }>,
  };
  BOTH.forEach((who, index) => {
    const doc = start(index + 1);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
    const map = doc.getMap(NAME);
    const src = () => doc.getMap('text').get('src') as string;
    const picture = keepPicture(map, 'b', {
      now: src,
      holds: async () => src(),
      // As in the text: what stood there when it was begun has to stand there still.
      put: async (code) => {
        const before = src();
        const isMade = await new Promise<boolean>((done) => { world.desks[who].making = done; });
        if (!isMade) throw new Error('no line');
        world.made += 1;
        if (src() !== before) return false;
        doc.transact(() => { doc.getMap('text').set('src', code); tookLive(map, code); });
        return true;
      },
      watch: () => () => undefined,
    });
    world.desks[who] = { doc, picture, making: null, closed: false, ended: false };
  });
  return world;
}
type World = ReturnType<typeof open>;

const change = (doc: Y.Doc, id: string) => doc.transact(() => {
  const map = doc.getMap(NAME);
  const now: Board = readLive(map)!;
  writeLive(map, { ...now, items: [...now.items, { id, kind: 'card', x: 0, y: 0, w: 240, h: 96, text: id }] });
});
/** Both ways, by the server. */
function hear(world: World, who: Who): void {
  const { doc, picture } = world.desks[who];
  Y.applyUpdate(world.server, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(world.server)));
  const [src, had] = [doc.getMap('text').get('src'), boardCode(readLive(doc.getMap(NAME))!)];
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(world.server, Y.encodeStateVector(doc)));
  if (boardCode(readLive(doc.getMap(NAME))!) !== had) picture.heard();
  const now = doc.getMap('text').get('src') as string;
  if (now !== src) { doc.transact(() => joinLive(doc.getMap(NAME), now)); picture.came(now); }
}

async function act(world: World, step: Act): Promise<void> {
  if (step.op === 'quiet') return;
  if (step.op === 'agent') {
    // As boards.ts does it: the change and the picture of it are one.
    change(world.server, `g${world.count += 1}`);
    world.server.transact(() => { const map = world.server.getMap(NAME); const code = boardCode({ ...readLive(map)!, id: 'b' }); tookLive(map, code); world.server.getMap('text').set('src', code); });
    return;
  }
  if (step.op === 'time') { clock.next(); await rest(); return; }
  if (!('who' in step)) return;
  const desk = world.desks[step.who];
  if (step.op === 'change') { if (!desk.closed) { change(desk.doc, `${step.who[0]}${world.count += 1}`); world.changes += 1; desk.picture.changed(); } }
  else if (step.op === 'hear') hear(world, step.who);
  else if (step.op === 'close') { if (!desk.closed) { desk.closed = true; void desk.picture.close().then(() => { desk.ended = true; }); } }
  else { const done = desk.making; desk.making = null; done?.(step.op === 'made'); }
  await rest();
}

async function quiet(world: World): Promise<[string, string][]> {
  let turns = 0;
  for (let still = 0; still < 3; still += 1) {
    if (turns++ > 200) return [['it-comes-to-rest', `${world.made} pictures of ${world.changes} changes`]];
    for (const who of [...BOTH, ...BOTH]) hear(world, who);
    await rest();
    for (const who of BOTH) if (world.desks[who].making) { await act(world, { op: 'made', who }); still = -1; }
    if (clock.next()) still = -1;
    await rest();
  }
  const wrong: [string, string][] = [];
  const [text, map] = [world.server.getMap('text'), world.server.getMap(NAME)];
  const [src, now] = [text.get('src') as string, boardCode({ ...readLive(map)!, id: 'b' })];
  if (src !== now) wrong.push(['the-text-holds-the-board', `${src} / ${now}`]);
  for (const who of BOTH) if (world.desks[who].closed && !world.desks[who].ended) wrong.push(['closing-ends', who]);
  return wrong;
}

const desk = host<World, Act, [string, string][] | null, null>({
  open: async () => open(),
  act: async (world, step) => { await act(world, step); return step.op === 'quiet' ? quiet(world) : null; },
  observe: async () => null,
  close: async (world) => { for (const { doc } of Object.values(world.desks)) doc.destroy(); world.server.destroy(); },
});

const STEPS = 12;
export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-picture',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'agent' }), choice<Act>({ op: 'time' }, 6), choice<Act>({ op: 'quiet' }),
    ...BOTH.flatMap((who) => [choice<Act>({ op: 'change', who }, 3), choice<Act>({ op: 'hear', who }, 3), choice<Act>({ op: 'made', who }, 2), choice<Act>({ op: 'fails', who }), choice<Act>({ op: 'close', who })]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
