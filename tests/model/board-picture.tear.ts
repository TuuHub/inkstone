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
// opened while the code of the first is read, cannot be read, or is gone. In a third, two such
// boards are opened, written on and taken out: neither is ever put over the other, and each is one
// however often it is opened. Not there either: the second opened where it came only after the first
// had been opened, so that no canvas was opened with both in the text. It goes on in the live map
// of the first once that one is gone. There too, the block of the first is moved in the very change
// that writes other code into it, and the first is taken out in the change that moves the second. Not here: a browser that is shut before its picture was taken, which the next one to open the board mends.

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
      // With the first gone for good the name it said is free. Without it the second is not opened at all.
      const expected = step.how === 'lost' ? null : step.how === 'gone' ? 'same' : file.replace('.html', '');
      if (id !== expected) world.wrong.push(['a-board-stays-itself', `the second, its first ${step.how}, was taken for ${id}`]);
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

// --- Two boards that say they are one ---------------------------------------------------------------

type Twin = 'first' | 'second';
type Turn = { op: 'open' | 'take'; which: Twin } | { op: 'paste' | 'rewrite' } | { op: 'shift'; written: boolean } | { op: 'change' | 'close'; at: number } | { op: 'time' | 'quiet' };
interface Sheet { which: Twin; id: string; picture: Picture; unwatch: () => void; closed: boolean }

const WHICH = ['first', 'second'] as const;
/** The code of the board a block shows. */
const shown = (element: Y.XmlElement) => codes.get(String(element.getAttribute('src')).split('/').at(-1)!)!;
/** Everything that is asked of the server is answered, and what comes of that. */
async function answered(): Promise<void> {
  for (await rest(); asked.length; await rest()) asked.shift()!(true);
}

async function twins() {
  clock.now = 0;
  while (clock.next()) clock.now = 0;
  asked = [];
  const doc = new Y.Doc();
  const blocks = Object.fromEntries(WHICH.map((which) => [which, widget(srcOf(boardCode({ board: 1, id: 'same', items: [card(which)] })))])) as Record<Twin, Y.XmlElement>;
  // The second may be there from the start, or be pasted in later.
  doc.getXmlFragment('default').push([blocks.first]);
  return { doc, blocks, sheets: [] as Sheet[], count: 0, taken: new Set<Twin>(), /** The second came only once the first had been opened or was gone. */ late: false, rewritten: false, wrong: [] as [string, string][] };
}
type Twins = Awaited<ReturnType<typeof twins>>;

async function turn(world: Twins, step: Turn): Promise<void> {
  const { doc, blocks, sheets } = world;
  switch (step.op) {
    case 'paste':
      if (blocks.second.parent) break;
      world.late = world.sheets.length > 0 || world.taken.has('first');
      doc.getXmlFragment('default').push([blocks.second]);
      break;
    case 'open': {
      if (world.taken.has(step.which) || !blocks[step.which].parent || world.late) break;
      const name = String(blocks[step.which].getAttribute('src')).split('/').at(-1)!;
      const code = codes.get(name)!;
      const opening = inText(doc, name, code);
      await answered();
      const { id, place } = await opening;
      const map = doc.getMap(liveName(id));
      // As the canvas does it.
      doc.transact(() => joinLive(map, boardCode({ ...(JSON.parse(code) as Board), id })));
      const picture = keepPicture(map, id, place);
      const unwatch = place.watch((said) => { doc.transact(() => joinLive(map, said)); picture.came(said); });
      picture.check();
      if (sheets.some((one) => one.which === step.which && one.id !== id)) world.wrong.push(['opened-twice-it-is-one', `${step.which}: ${sheets.map((one) => one.id).join()} and ${id}`]);
      sheets.push({ which: step.which, id, picture, unwatch, closed: false });
      break;
    }
    case 'take': {
      if (world.taken.has(step.which) || !blocks[step.which].parent) break;
      const fragment = doc.getXmlFragment('default');
      const at = fragment.toArray().indexOf(blocks[step.which]);
      if (at >= 0) fragment.delete(at, 1);
      world.taken.add(step.which);
      break;
    }
    case 'rewrite': {
      // Elsewhere somebody writes into the code of the first, without the board hearing of it, and moves the block: one change, as it comes here.
      if (world.taken.has('first')) break;
      const now = JSON.parse(shown(blocks.first)) as Board;
      const next = widget(srcOf(JSON.stringify({ ...now, items: [...now.items, card(`first-code-${world.count += 1}`)] })));
      const fragment = doc.getXmlFragment('default');
      // Where it stood, among the others: of two that say one id the first has it (`boardIds`).
      const at = fragment.toArray().indexOf(blocks.first);
      doc.transact(() => { fragment.delete(at, 1); fragment.insert(at, [next]); });
      blocks.first = next;
      world.rewritten = true;
      break;
    }
    case 'shift': {
      // The first is taken out and the second moved, in one change. Somebody may have written into the code of that too.
      if (world.taken.has('first') || world.taken.has('second') || !blocks.second.parent) break;
      const said = JSON.parse(shown(blocks.second)) as Board;
      const next = widget(step.written ? srcOf(JSON.stringify({ ...said, items: [...said.items, card(`second-code-${world.count += 1}`)] })) : String(blocks.second.getAttribute('src')));
      const fragment = doc.getXmlFragment('default');
      doc.transact(() => { for (const gone of [blocks.first, blocks.second]) fragment.delete(fragment.toArray().indexOf(gone), 1); fragment.push([next]); });
      blocks.second = next;
      world.taken.add('first');
      break;
    }
    case 'change': {
      const sheet = sheets[step.at];
      if (!sheet || sheet.closed) break;
      const map = doc.getMap(liveName(sheet.id));
      doc.transact(() => { const now = readLive(map)!; writeLive(map, { ...now, items: [...now.items, card(`${sheet.which}-${world.count += 1}`)] }); });
      sheet.picture.changed();
      break;
    }
    case 'close': {
      const sheet = sheets[step.at];
      if (!sheet || sheet.closed) break;
      sheet.closed = true;
      void sheet.picture.close().then(sheet.unwatch);
      break;
    }
    case 'time': clock.next(); break;
    case 'quiet': break;
  }
  await answered();
  // Moved and written into from elsewhere, a board that is open here is still the one block.
  if (world.rewritten && !world.taken.has('first') && sheets.some((sheet) => sheet.which === 'first')) {
    const all = (doc.getXmlFragment('default').toArray() as Y.XmlElement[]).filter((element) => (JSON.parse(shown(element)) as Board).items.some((item) => item.id === 'first')).length;
    if (all !== 1) world.wrong.push(['one-board-is-left-one', `${all} blocks of the first`]);
  }
  // Whatever stands where one of the two stood holds nothing of the other.
  for (const which of WHICH) {
    if (world.taken.has(which) || !blocks[which].parent) continue;
    const other = which === 'first' ? 'second' : 'first';
    const items = (JSON.parse(shown(blocks[which])) as Board).items.map((item) => item.id);
    if (items.some((id) => id.startsWith(other))) world.wrong.push(['no-board-is-put-over-another', `${which} shows ${items.join()}`]);
  }
}

const pair = host<Twins, Turn, [string, string][] | null, null>({
  open: twins,
  act: async (world, step) => {
    await turn(world, step);
    if (step.op === 'quiet') {
      for (let turns = 0; turns < 50 && clock.next(); turns += 1) await turn(world, { op: 'time' });
      // What it goes by is said by its code from then on, also to whoever has only the text.
      for (const { which, id } of world.sheets) {
        if (world.taken.has(which)) continue;
        const said = (JSON.parse(shown(world.blocks[which])) as Board).id;
        if (said !== id) world.wrong.push(['a-board-says-which-it-is', `${which} goes by ${id} and says ${said}`]);
      }
    }
    return world.wrong;
  },
  observe: async () => null,
  close: async (world) => { world.doc.destroy(); },
});

/** And a text with two boards of their own that say one id: they are put in, opened, written on and taken out of the text in any order. */
export const two = test<Turn, Record<string, never>, { desk: typeof pair }>({
  id: 'board-twins',
  maxSteps: STEPS,
  hosts: { desk: pair },
  state: () => ({}),
  choices: (w): Choice<Turn>[] => (w.step >= STEPS - 1 ? [choice<Turn>({ op: 'quiet' })] : [
    choice<Turn>({ op: 'time' }, 6), choice<Turn>({ op: 'quiet' }), choice<Turn>({ op: 'paste' }, 5),
    ...WHICH.flatMap((which) => [choice<Turn>({ op: 'open', which }, 4), choice<Turn>({ op: 'take', which })]),
    ...[0, 1, 2].flatMap((at) => [choice<Turn>({ op: 'change', at }, 3), choice<Turn>({ op: 'close', at })]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});

/** And there the block of the first is moved, written into from elsewhere on the way. A test of its own, or the order above would seldom come. */
export const shifted = test<Turn, Record<string, never>, { desk: typeof pair }>({
  id: 'board-shifted',
  maxSteps: STEPS,
  hosts: { desk: pair },
  state: () => ({}),
  choices: (w): Choice<Turn>[] => (w.step >= STEPS - 1 ? [choice<Turn>({ op: 'quiet' })] : [
    choice<Turn>({ op: 'time' }, 6), choice<Turn>({ op: 'quiet' }), choice<Turn>({ op: 'paste' }, 5), choice<Turn>({ op: 'rewrite' }, 5), choice<Turn>({ op: 'shift', written: false }, 2), choice<Turn>({ op: 'shift', written: true }, 4),
    choice<Turn>({ op: 'open', which: 'first' }, 6), choice<Turn>({ op: 'take', which: 'second' }),
    ...[0, 1].flatMap((at) => [choice<Turn>({ op: 'change', at }, 4), choice<Turn>({ op: 'close', at })]),
  ]),
  act: (world, step) => { world.hosts.desk.send(step); },
  reply: (_, __, said) => { for (const [rule, why] of (said ?? []) as [string, string][]) assert(false, rule, why); },
});
