// The picture readers get of a board, on the code that sees to it (client/board/picture.ts,
// `keepPicture` with `inText`): two people have the board open, change it, and hear of each other
// late or at once; an agent changes it on the server, and somebody writes other code in its place,
// which the board itself has not heard of; making a picture and reading the code of one take a
// while and fail; either of them closes the canvas at any moment.
//
// Covers: whoever opens the board once all is quiet finds everything that anybody put on it; the
// text holds the board as it then is, whoever left before that; closing comes to an end; and
// pictures do not go on being made of each other.
// Bounds: two people and an agent, journeys of fourteen steps. The clock is made up, and time goes
// on only where a step says so. Of two pictures put there at once, neither having heard of the
// other, the server's stays: where the one who lost has left by then, the text is behind the board
// until somebody opens it. Code that somebody writes in its place is heard of at once, though it
// takes a while to read: where it and a picture of the board come at the very same moment, one of
// the two gives way today. The board stands in two blocks, and in a second test the second is
// moved, and keeps showing the same, or code is written into it alone, which stays there, and a text with two boards that say they are one is
// opened while the code of the first is read, cannot be read, or is gone. Not here: a browser that is shut before its picture was taken, which the next one to open the board mends.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { joinLive, liveName, readLive, tookLive, writeLive } from '#widgets/board-live.ts';
import { boardCode, type Board } from '#widgets/board.ts';

type Who = 'ada' | 'lin';
const BOTH = ['ada', 'lin'] as const;
type Act = { op: 'change' | 'hear' | 'close'; who: Who } | { op: 'answer'; at: number; how: boolean } | { op: 'beside'; how: 'read' | 'lost' | 'gone' } | { op: 'agent' | 'code' | 'fork' | 'move' | 'time' | 'quiet' };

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
const { inText, keepPicture } = await import('../../src/client/board/picture.ts');
const { api, Refused } = await import('../../src/client/api.ts');
type Picture = ReturnType<typeof keepPicture>;

// --- What the server has: every code by a name of its own ---

const codes = new Map<string, string>();
const srcOf = (code: string) => { const name = `${new Bun.CryptoHasher('md5').update(code).digest('hex')}.html`; codes.set(name, code); return `/widget/${name}`; };
/** Asked of it and not yet answered. */
let asked: ((how: boolean | Error) => void)[] = [];
const held = <Value>(value: () => Value) => new Promise<Value>((done, fail) => { asked.push((how) => { if (how === true) done(value()); else fail(how || new TypeError('no line')); }); });
let made = 0;
Object.assign(api, {
  widgetCode: (name: string) => held(() => codes.get(name)!),
  makeWidget: (code: string, title: string) => held(() => { made += 1; return { src: srcOf(code), title, notes: [], sizes: [100] }; }),
});

const NAME = liveName('b');
const FIRST = JSON.stringify({ board: 1, id: 'b', items: [{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 96, text: 'a' }] });
const rest = async () => { for (let turn = 0; turn < 30; turn += 1) await Promise.resolve(); };
const placeIn = (doc: Y.Doc, at = 0) => doc.getXmlFragment('default').get(at) as Y.XmlElement;
const widget = (src: string) => { const element = new Y.XmlElement('widget'); element.setAttribute('src', src); return element; };
const codeIn = (doc: Y.Doc) => codes.get(String(placeIn(doc).getAttribute('src')).split('/').at(-1)!)!;
const boardIn = (doc: Y.Doc) => boardCode({ ...readLive(doc.getMap(NAME))!, id: 'b' });

async function open() {
  clock.now = 0;
  while (clock.next()) clock.now = 0;
  asked = [];
  made = 0;
  const server = new Y.Doc();
  server.clientID = 9;
  server.transact(() => {
    const map = server.getMap(NAME);
    joinLive(map, FIRST);
    server.getXmlFragment('default').push([widget(srcOf(boardIn(server))), widget(srcOf(boardIn(server)))]);
  });
  const world = {
    server, count: 0, changes: 0, put: ['a'],
    /** Whether the second block was moved. */
    moved: false,
    /** What was written into the second block alone. */
    forked: null as string | null,
    wrong: [] as [string, string][],
    /** Whether two put a picture there at once. */
    clashed: false,
    desks: {} as Record<Who, { doc: Y.Doc; picture: Picture; unwatch: () => void; agreed: string; closed: boolean; ended: boolean }>,
  };
  for (const [index, who] of BOTH.entries()) {
    const doc = new Y.Doc();
    doc.clientID = index + 1;
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
    const map = doc.getMap(NAME);
    const code = codeIn(doc);
    const { id, place } = await inText(doc, String(placeIn(doc).getAttribute('src')).split('/').at(-1)!, code);
    const picture = keepPicture(map, id, place);
    // As the canvas does it.
    const unwatch = place.watch((said) => { doc.transact(() => joinLive(map, said)); picture.came(said); });
    world.desks[who] = { doc, picture, unwatch, agreed: code, closed: false, ended: false };
  }
  return world;
}
type World = Awaited<ReturnType<typeof open>>;

const card = (id: string) => ({ id, kind: 'card' as const, x: 0, y: 0, w: 240, h: 96, text: id });
const change = (doc: Y.Doc, id: string) => doc.transact(() => {
  const map = doc.getMap(NAME);
  const now: Board = readLive(map)!;
  writeLive(map, { ...now, items: [...now.items, card(id)] });
});
/** Both ways, by the server. */
function hear(world: World, who: Who): void {
  const desk = world.desks[who];
  const { doc, picture } = desk;
  if (codeIn(doc) !== desk.agreed && codeIn(world.server) !== desk.agreed) world.clashed = true;
  Y.applyUpdate(world.server, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(world.server)));
  const had = boardIn(doc);
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(world.server, Y.encodeStateVector(doc)));
  if (boardIn(doc) !== had) picture.heard();
  desk.agreed = codeIn(doc);
}

async function act(world: World, step: Act): Promise<void> {
  const { server } = world;
  switch (step.op) {
    case 'quiet': return;
    case 'agent': {
      // As boards.ts does it: the change and the picture of it are one.
      const id = `g${world.count += 1}`;
      server.transact(() => { joinLive(server.getMap(NAME), codeIn(server)); change(server, id); tookLive(server.getMap(NAME), boardIn(server)); placeIn(server).setAttribute('src', srcOf(boardIn(server))); });
      world.put.push(id);
      break;
    }
    case 'code': {
      // Somebody opens the code of what stands there, and writes one thing more into it.
      for (const who of BOTH) hear(world, who);
      const id = `c${world.count += 1}`;
      const now = JSON.parse(codeIn(server)) as Board;
      placeIn(server).setAttribute('src', srcOf(JSON.stringify({ ...now, items: [...now.items, card(id)] })));
      for (const who of BOTH) hear(world, who);
      world.put.push(id);
      break;
    }
    case 'fork': {
      for (const who of BOTH) hear(world, who);
      const now = JSON.parse(codeIn(server)) as Board;
      world.forked = srcOf(JSON.stringify({ ...now, items: [...now.items, card(`f${world.count += 1}`)] }));
      placeIn(server, 1).setAttribute('src', world.forked);
      for (const who of BOTH) hear(world, who);
      break;
    }
    case 'move': {
      // The second block is dragged elsewhere: taken out, and put in anew.
      for (const who of BOTH) hear(world, who);
      const src = String(placeIn(server, 1).getAttribute('src'));
      server.getXmlFragment('default').delete(1, 1);
      server.getXmlFragment('default').push([widget(src)]);
      for (const who of BOTH) hear(world, who);
      world.moved = true;
      break;
    }
    case 'beside': {
      const doc = new Y.Doc();
      const [first, second] = ['one', 'two'].map((text) => srcOf(boardCode({ board: 1, id: 'same', items: [card(text)] })));
      doc.getXmlFragment('default').push([widget(first!), widget(second!)]);
      const file = second!.split('/').at(-1)!;
      const opening = inText(doc, file, codes.get(file)!).then(({ id }) => id, () => null);
      await rest();
      asked.pop()!(step.how === 'read' ? true : step.how === 'gone' ? new Refused(404, {}) : false);
      const id = await opening;
      // With the first gone for good the name it said is free.
      if (id !== null && id !== (step.how === 'gone' ? 'same' : file.replace('.html', ''))) world.wrong.push(['a-board-stays-itself', `the second was taken for ${id}`]);
      doc.destroy();
      break;
    }
    case 'time': clock.next(); break;
    case 'change': {
      const desk = world.desks[step.who];
      if (desk.closed) break;
      const id = `${step.who[0]}${world.count += 1}`;
      change(desk.doc, id);
      world.put.push(id);
      world.changes += 1;
      desk.picture.changed();
      break;
    }
    case 'hear': hear(world, step.who); break;
    case 'close': {
      const desk = world.desks[step.who];
      if (desk.closed) break;
      desk.closed = true;
      desk.unwatch();
      void desk.picture.close().then(() => { desk.ended = true; });
      break;
    }
    case 'answer': asked.splice(step.at, 1)[0]?.(step.how); break;
  }
  await rest();
}

async function quiet(world: World): Promise<[string, string][]> {
  let turns = 0;
  for (let still = 0; still < 3; still += 1) {
    if (turns++ > 200) return [['it-comes-to-rest', `${made} pictures of ${world.changes} changes`]];
    for (const who of [...BOTH, ...BOTH]) { hear(world, who); await rest(); }
    if (asked.length) { await act(world, { op: 'answer', at: 0, how: true }); still = -1; }
    if (clock.next()) still = -1;
    await rest();
  }
  const wrong: [string, string][] = [...world.wrong];
  if (world.forked && placeIn(world.server, 1).getAttribute('src') !== world.forked) wrong.push(['another-block-keeps-what-was-put-in-it', String(placeIn(world.server, 1).getAttribute('src'))]);
  const src = codeIn(world.server);
  if (world.moved && !world.forked && placeIn(world.server, 1).getAttribute('src') !== placeIn(world.server).getAttribute('src')) wrong.push(['two-blocks-of-one-stay-one', `${placeIn(world.server).getAttribute('src')} ${placeIn(world.server, 1).getAttribute('src')}`]);
  const opened = new Y.Doc();
  Y.applyUpdate(opened, Y.encodeStateAsUpdate(world.server));
  opened.transact(() => { joinLive(opened.getMap(NAME), src); });
  const lacks = world.put.filter((id) => !readLive(opened.getMap(NAME))!.items.some((item) => item.id === id));
  if (lacks.length) wrong.push(['nothing-put-there-is-lost', `${lacks.join()} of ${world.put.join()}`]);
  if (!(world.clashed && BOTH.some((who) => world.desks[who].closed)) && boardCode({ ...(JSON.parse(src) as Board), id: 'b' }) !== boardIn(opened)) wrong.push(['the-text-holds-the-board', `${src} / ${boardIn(opened)}`]);
  for (const who of BOTH) if (world.desks[who].closed && !world.desks[who].ended) wrong.push(['closing-ends', who]);
  return wrong;
}

const desk = host<World, Act, [string, string][] | null, null>({
  open,
  act: async (world, step) => { await act(world, step); return step.op === 'quiet' ? quiet(world) : null; },
  observe: async () => null,
  close: async (world) => { for (const { doc } of Object.values(world.desks)) doc.destroy(); world.server.destroy(); },
});

const STEPS = 14;
export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-picture',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'agent' }), choice<Act>({ op: 'code' }, 2), choice<Act>({ op: 'time' }, 6), choice<Act>({ op: 'quiet' }),
    ...BOTH.flatMap((who) => [choice<Act>({ op: 'change', who }, 3), choice<Act>({ op: 'hear', who }, 3), choice<Act>({ op: 'close', who })]),
    ...[0, 1].flatMap((at) => [choice<Act>({ op: 'answer', at, how: true }, 3), choice<Act>({ op: 'answer', at, how: false })]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});

/** And with the two blocks of it, and the other text. A test of its own, as among all of the above these would seldom come in the order that goes wrong. */
export const blocks = test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'board-blocks',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    choice<Act>({ op: 'fork' }, 2), choice<Act>({ op: 'move' }, 3), choice<Act>({ op: 'time' }, 6), choice<Act>({ op: 'quiet' }),
    ...(['lost', 'read', 'gone'] as const).map((how) => choice<Act>({ op: 'beside', how })),
    ...BOTH.flatMap((who) => [choice<Act>({ op: 'change', who }, 3), choice<Act>({ op: 'hear', who }, 3), choice<Act>({ op: 'close', who })]),
    ...[0, 1].map((at) => choice<Act>({ op: 'answer', at, how: true }, 3)),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
