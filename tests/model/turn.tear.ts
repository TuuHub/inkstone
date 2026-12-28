// Markup that texts still hold, turned into blocks while nothing else is going on
// (outside/turn.ts): the real `keepTurning` against the real store, with a
// browser whose copy lags behind. Markup is put into two texts, somebody else
// writes in them, the browser hears of it late or in part, writes what it has
// yet to send, and the server answers, says to wait, or is not reached.
//
// Covers: no word is lost and none stands twice; a text is changed only by the
// server; once all is quiet all markup that can be blocks is blocks.
// Bounds: two texts, journeys of twelve steps.
// Not here: the answer to a change that was taken and got lost, the door in front
// of the store (home.ts).

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { JSDOM } from 'jsdom';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Store } from '#core/server/store.ts';
import type { World as App } from '../../src/client/library.tsx';

const { window: page } = new JSDOM('');
Object.assign(globalThis, { document: page.document, DOMParser: page.DOMParser, Node: page.Node, localStorage: { getItem: () => null, setItem: () => undefined } });
const { makeReader } = await import('../../src/client/library.tsx');
const { api, Refused } = await import('../../src/client/api.ts');
const { keepTurning } = await import('../../src/client/outside/turn.ts');
const reader = makeReader({ songSources: [], directives: {}, code: {}, previews: false });

type Body = 'post-one' | 'post-two';
type Act =
  | { op: 'markup' | 'write' | 'hear' | 'told' | 'type' | 'send'; body: Body }
  | { op: 'turn' | 'took' | 'pace' | 'broke' };

const BODIES: Body[] = ['post-one', 'post-two'];

const turns = async () => { for (let turn = 0; turn < 10; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

/** Adds a paragraph, or a block of markup, at the end. */
function put(doc: Y.Doc, word: string, markup = false): void {
  const block = new Y.XmlElement(markup ? 'htmlBlock' : 'paragraph');
  if (markup) block.setAttribute('html', `<p>${word}</p>`);
  else block.insert(0, [new Y.XmlText(word)]);
  doc.getXmlFragment('default').push([block]);
}
const said = (doc: Y.Doc) => doc.getXmlFragment('default').toString();

function open() {
  const world = {
    store: new Store(openDatabase(':memory:')),
    /** What this browser has of each, the revision it is of, and what the server was last heard to be at. */
    copies: new Map<Body, { doc: Y.Doc; rev: number; dirty: boolean; heard: string }>(),
    revisions: {} as Record<string, number>,
    notes: new Map<string, unknown>(),
    timers: new Map<number, () => void>(),
    timer: 0,
    asked: [] as ((how: 'took' | 'pace' | 'broke') => void)[],
    words: [] as string[],
    broke: new Set<string>(),
    /** What `keepTurning` asks to be told of. */
    turned: () => undefined as void,
  };
  Object.assign(globalThis, {
    window: {
      setTimeout: (work: () => void) => { world.timers.set(world.timer += 1, work); return world.timer; },
      clearTimeout: (id: number) => world.timers.delete(id),
    },
  });
  for (const [at, body] of BODIES.entries()) {
    const doc = new Y.Doc();
    doc.clientID = at + 1;
    world.store.apply({ id: crypto.randomUUID(), model: 'post', record: body, op: 'create', set: { title: body, slug: body, lang: 'en' }, at: new Date().toISOString() }, 'owner');
    world.store.write(body, Y.encodeStateAsUpdate(doc), 'owner');
    const copy = new Y.Doc();
    copy.clientID = at + 11;
    world.copies.set(body, { doc: copy, rev: 0, dirty: false, heard: '' });
  }
  api.restate = (body, rev, update) => new Promise((resolve, reject) => {
    world.asked.push((how) => {
      if (how === 'broke') reject(new TypeError('the line'));
      else if (how === 'pace') reject(new Refused(429, {}));
      else if (world.store.restate(body, update, rev, 'owner')) resolve({} as never);
      else reject(new Refused(409, {}));
    });
  });
  const sync = {
    status: 'synced',
    revisions: world.revisions,
    noted: async (key: string) => structuredClone(world.notes.get(key)),
    note: async (key: string, value: unknown) => { world.notes.set(key, structuredClone(value)); },
    copies: () => new Map([...world.copies].map(([body, { rev, dirty }]) => [body, dirty ? null : rev])),
    glance: async <T>(body: Body, look: (doc: Y.Doc) => T) => look(world.copies.get(body)!.doc),
    onTurn: (work: () => void) => { world.turned = work; },
  };
  const app = { sync, read: reader.read, schema: reader.schema, host: reader.hostOf([]) } as unknown as App;
  for (const body of BODIES) hear(world, body);
  keepTurning(app);
  return world;
}
type World = ReturnType<typeof open>;

const there = (world: World, body: Body) => world.store.doc(body);
const rev = (world: World, body: Body): number => world.store.revOf(body);

/** The text and how far it is arrive. */
function hear(world: World, body: Body): void {
  const copy = world.copies.get(body)!;
  Y.applyUpdate(copy.doc, Y.encodeStateAsUpdate(there(world, body), Y.encodeStateVector(copy.doc)));
  world.revisions[body] = copy.rev = rev(world, body);
  copy.heard = said(copy.doc);
  world.turned();
}

/** What another writes, on the server. */
function write(world: World, body: Body, markup: boolean): void {
  const word = `w${world.words.length + 1}q`;
  world.words.push(word);
  const doc = there(world, body);
  const was = Y.encodeStateVector(doc);
  put(doc, word, markup);
  world.store.write(body, Y.encodeStateAsUpdate(doc, was), 'owner');
}

/** The quiet moment comes. */
async function fire(world: World): Promise<void> {
  const due = [...world.timers.values()];
  world.timers.clear();
  for (const work of due) work();
  await turns();
}

async function move(world: World, act: Act): Promise<void> {
  switch (act.op) {
    case 'markup': case 'write': write(world, act.body, act.op === 'markup'); break;
    case 'hear': hear(world, act.body); break;
    // How far it is arrives before the text does.
    case 'told': world.revisions[act.body] = rev(world, act.body); world.turned(); break;
    case 'type': {
      const copy = world.copies.get(act.body)!;
      const word = `w${world.words.length + 1}q`;
      world.words.push(word);
      put(copy.doc, word);
      copy.dirty = true;
      copy.heard = said(copy.doc);
      world.turned();
      break;
    }
    case 'send': {
      const copy = world.copies.get(act.body)!;
      if (!copy.dirty) break;
      world.store.write(act.body, Y.encodeStateAsUpdate(copy.doc, Y.encodeStateVector(there(world, act.body))), 'owner');
      copy.dirty = false;
      hear(world, act.body);
      break;
    }
    case 'turn': await fire(world); break;
    default: world.asked.shift()?.(act.op);
  }
  await turns();
}

/** Everything gets through, for as long as there is something to do. */
async function calm(world: World): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    for (const body of BODIES) { await move(world, { op: 'send', body }); hear(world, body); }
    await fire(world);
    while (world.asked.length) await move(world, { op: 'took' });
  }
}

function look(world: World): [string, string][] {
  const wrong: [string, string][] = [...world.broke].map((rule) => [rule, '']);
  const server = BODIES.map((body) => said(there(world, body))).join();
  const anywhere = server + BODIES.map((body) => said(world.copies.get(body)!.doc)).join();
  for (const word of world.words) {
    if (!anywhere.includes(word)) wrong.push(['no-word-is-lost', word]);
    if (server.split(word).length > 2) wrong.push(['no-word-stands-twice', word]);
  }
  for (const body of BODIES) {
    const { doc, heard } = world.copies.get(body)!;
    if (said(doc) !== heard) wrong.push(['a-text-is-changed-only-by-the-server', body]);
  }
  return wrong;
}

const desk = host<World, Act | { op: 'calm' }, null, { wrong: [string, string][] }>({
  open: async () => { const world = open(); await turns(); return world; },
  act: async (world, act) => {
    if (act.op === 'calm') {
      await calm(world);
      if (BODIES.some((body) => said(there(world, body)).includes('<htmlblock'))) world.broke.add('all-that-can-be-blocks-is');
    } else await move(world, act);
    return null;
  },
  observe: async (world) => ({ wrong: look(world) }),
  close: async () => undefined,
});

export default test<Act | { op: 'calm' }, Record<string, never>, { desk: typeof desk }>({
  id: 'turn',
  maxSteps: 12,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act | { op: 'calm' }>[] => [
    ...BODIES.flatMap((body) => [
      choice<Act>({ op: 'markup', body }, 4),
      choice<Act>({ op: 'write', body }),
      choice<Act>({ op: 'hear', body }, 4),
      choice<Act>({ op: 'told', body }),
      choice<Act>({ op: 'type', body }),
      choice<Act>({ op: 'send', body }),
    ]),
    choice<Act>({ op: 'turn' }, 8),
    choice<Act>({ op: 'took' }, 4),
    choice<Act>({ op: 'pace' }, 5),
    choice<Act>({ op: 'broke' }),
    choice<{ op: 'calm' }>({ op: 'calm' }, 5),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const [rule, what] of world.snapshots.desk.wrong) assert(false, rule, `${rule} ${what}`);
  },
});
