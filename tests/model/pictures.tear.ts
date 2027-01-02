// Pictures on their way to the server (files.ts): they are put into two texts,
// one of them inside another block and in a row of pictures; the server takes
// them, will not have one, or the line breaks; an undo brings a name from
// before back; the page is loaded anew.
//
// Covers: a picture stays in this browser until the server has it; each is
// sent, and not again once the server has it; where it stands in its text its
// address takes the place of its name.
// Bounds: two texts, journeys of twelve steps.
// Not here: two tabs, each of which sends what lies here; making a picture
// smaller, which takes a browser.

import 'fake-indexeddb/auto';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import * as Y from 'yjs';

import { api, Refused } from '../../src/client/api.ts';
import type { Sync } from '../../src/client/sync/sync.ts';

type Shape = 'alone' | 'inside' | 'row';
type Act =
  | { op: 'keep'; body: string; shape: Shape }
  | { op: 'again'; body: string; shape: Shape }
  | { op: 'took' | 'refused' | 'broke' | 'later' | 'reload' };

// Model a private browsing store that accepts bytes but cannot persist a Blob.
const put = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
  if ((value as { body?: string; blob?: unknown }).body === 'two' && (value as { blob?: unknown }).blob instanceof Blob) throw new DOMException('Blob unavailable', 'UnknownError');
  return put.call(this, value, key);
};

const BODIES = ['one', 'two'];
const SHAPES: Shape[] = ['alone', 'inside', 'row'];

/** A picture by what it holds, which is its number. */
interface Upload { picture: string; answer: (how: 'took' | 'refused' | 'broke') => void }

let pages = 0;
const turns = async () => { for (let turn = 0; turn < 40; turn += 1) await new Promise((resolve) => setImmediate(resolve)); };

async function load(world: World): Promise<void> {
  const page = ++pages;
  const later: (() => void)[] = [];
  world.later = later;
  world.uploads = [];
  const window = Object.assign(new EventTarget(), {
    // At once, or when the line has had its rest.
    setTimeout: (work: () => void, ms: number) => { if (ms) later.push(work); else setImmediate(work); return 0; },
  });
  Object.assign(globalThis, { window });
  // Each page has what it holds in memory to itself.
  world.files = await import(`../../src/client/sync/files.ts?page=${page}`) as World['files'];
  api.keepMedia = async (blob) => {
    const picture = await blob.text();
    if (blob.type !== 'image/png') world.broke.add('media-type-preserved');
    return new Promise<string>((resolve, reject) => {
      if (world.took.has(picture)) world.broke.add('not-sent-again');
      world.uploads.push({
        picture,
        answer: (how) => {
          if (how === 'took') { world.took.add(picture); resolve(`/media/${picture}`); return; }
          if (how === 'refused') world.refused.add(picture);
          reject(how === 'refused' ? new Refused(415, {}) : new TypeError('the line'));
        },
      });
    });
  };
  world.files.startFiles({ open: (body: string) => ({ doc: world.docs[body]!, ready: Promise.resolve(), release: () => undefined }) } as unknown as Sync);
}

interface World {
  files: typeof import('../../src/client/sync/files.ts');
  docs: Record<string, Y.Doc>;
  /** Every one kept, by its number, with the name it stands under in its text. */
  kept: Map<string, { name: string; body: string }>;
  took: Set<string>;
  refused: Set<string>;
  uploads: Upload[];
  later: (() => void)[];
  broke: Set<string>;
}

function show(doc: Y.Doc, name: string, shape: Shape): void {
  const block = new Y.XmlElement(shape === 'row' ? 'gallery' : 'image');
  if (shape === 'row') block.setAttribute('pictures', [{ src: '/media/other' }, { src: name }] as never);
  else block.setAttribute('src', name);
  const outer = shape === 'inside' ? new Y.XmlElement('column') : block;
  doc.transact(() => {
    doc.getXmlFragment('default').push([outer]);
    if (outer !== block) outer.push([block]);
  });
}

const said = (doc: Y.Doc) => JSON.stringify(doc.getXmlFragment('default').toArray().map(function read(node): unknown {
  return node instanceof Y.XmlElement ? [node.getAttributes(), node.toArray().map(read)] : null;
}));

/** What lies in this browser. */
function lying(): Promise<{ id: string; blob?: Blob }[]> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('inkstone-files', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('files', { keyPath: 'id' });
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const all = opening.result.transaction('files').objectStore('files').getAll();
      all.onsuccess = () => { opening.result.close(); resolve(all.result as { id: string; blob?: Blob }[]); };
    };
  });
}

async function move(world: World, act: Act): Promise<void> {
  switch (act.op) {
    case 'keep': {
      const picture = `p${world.kept.size + 1}`;
      const name = await world.files.keep(new Blob([picture], { type: 'image/png' }), act.body);
      world.kept.set(picture, { name, body: act.body });
      show(world.docs[act.body]!, name, act.shape);
      break;
    }
    case 'again': {
      // Undone, or written meanwhile elsewhere: the name it had is there once more, and the editor has it settled.
      const one = [...world.kept.values()].find(({ body }) => body === act.body);
      if (!one) break;
      show(world.docs[act.body]!, one.name, act.shape);
      if (world.files.hasArrived(act.body)) await world.files.settleFiles(act.body);
      break;
    }
    case 'took': case 'refused': case 'broke': world.uploads.shift()?.answer(act.op); break;
    case 'later': for (const work of world.later.splice(0)) work(); break;
    case 'reload': await load(world); break;
  }
  await turns();
}

async function look(world: World): Promise<[string, string][]> {
  const wrong: [string, string][] = [...world.broke].map((rule) => [rule, '']);
  const here = await lying();
  for (const [picture, { name, body }] of world.kept) {
    const row = here.find(({ id }) => `local:${id}` === name);
    if (!world.took.has(picture) && !row?.blob) wrong.push(['it-stays-until-the-server-has-it', picture]);
    // Nothing under way and nothing to wait for.
    if (world.uploads.length || world.later.length) continue;
    if (!world.took.has(picture) && !world.refused.has(picture)) wrong.push(['every-picture-is-sent', picture]);
    if (world.took.has(picture) && said(world.docs[body]!).includes(name)) wrong.push(['its-address-takes-its-place', picture]);
  }
  return wrong;
}

const desk = host<World, Act, null, { wrong: [string, string][] }>({
  open: async () => {
    Object.assign(globalThis, { indexedDB: new IDBFactory() });
    const world = { docs: {}, kept: new Map(), took: new Set<string>(), refused: new Set<string>(), broke: new Set<string>() } as unknown as World;
    for (const [at, body] of BODIES.entries()) { world.docs[body] = new Y.Doc(); world.docs[body].clientID = at + 1; }
    await load(world);
    await turns();
    return world;
  },
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ wrong: await look(world) }),
  close: async () => undefined,
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'pictures',
  maxSteps: 12,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    ...BODIES.flatMap((body) => SHAPES.flatMap((shape) => [choice<Act>({ op: 'keep', body, shape }, 2), choice<Act>({ op: 'again', body, shape })])),
    choice<Act>({ op: 'took' }, 10),
    choice<Act>({ op: 'refused' }),
    choice<Act>({ op: 'broke' }, 2),
    choice<Act>({ op: 'later' }, 3),
    choice<Act>({ op: 'reload' }, 3),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const [rule, what] of world.snapshots.desk.wrong) assert(false, rule, `${rule} ${what}`);
  },
});
