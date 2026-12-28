// What a browser keeps (disk.ts), by two tabs of it on the database they share:
// they write words in one text and changes to records, read it, send it, hear
// that it arrived, make many changes into one, let the text go, put it away
// where its writer may not write any more, make room for another library, and
// are left while the disk takes nothing more.
//
// Covers: no word and no change is lost; a word the server does not have is
// marked as waiting to be sent for as long as it is in the text; what is on the
// disk of a text can be read without anything else.
// Bounds: one text, two tabs, journeys of fourteen steps. The server is one text
// that takes what it is given.
// Not here: a disk that is full and takes it later (tests/offline.test.ts), the
// browser taking the database away, and what sync.ts decides to send or let go.

import 'fake-indexeddb/auto';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import { IDBFactory } from 'fake-indexeddb';
import * as Y from 'yjs';

import { Disk, type BodyMeta } from '../../src/client/sync/disk.ts';

type Who = 'a' | 'b';
type Act =
  | { op: 'write' | 'change' | 'sentChange' | 'read' | 'send' | 'told' | 'sync' | 'sentAndDrop' | 'fold' | 'drop' | 'away' | 'aside'; who: Who }
  | { op: 'leave'; who: Who; room: boolean };

const BODY = 'post';
const WHO: Who[] = ['a', 'b'];

class Shelf {
  private kept = new Map<string, string>();
  room = 0;
  get length(): number { return this.kept.size; }
  key(at: number): string | null { return [...this.kept.keys()][at] ?? null; }
  getItem(name: string): string | null { return this.kept.get(name) ?? null; }
  setItem(name: string, what: string): void {
    if (what.length > this.room) throw new Error('No room');
    this.kept.set(name, what);
  }
  removeItem(name: string): void { this.kept.delete(name); }
}

/** A page: what it holds in memory, and its way to the disk. */
interface Tab { disk: Disk; doc: Y.Doc; number: number; sent: Record<string, number> | null; keys: IDBValidKey[] }

async function open() {
  const world = {
    factory: new IDBFactory(), shelf: new Shelf(), clients: 0, words: 0, changes: 0, asides: 0,
    server: new Y.Doc(), written: new Set<string>(), made: new Set<string>(), arrived: new Set<string>(),
    tabs: {} as Record<Who, Tab>, all: [] as Disk[],
  };
  world.server.clientID = 1000;
  for (const who of WHO) world.tabs[who] = await page(world);
  return world;
}
type World = Awaited<ReturnType<typeof open>>;

async function page(world: Omit<World, 'tabs'> & { tabs: Partial<World['tabs']> }): Promise<Tab> {
  Object.assign(globalThis, { indexedDB: world.factory, localStorage: world.shelf });
  const disk = await Disk.open();
  world.all.push(disk);
  return { disk, ...fresh(world), number: 0, sent: null, keys: [] };
}

/** A text as a page that has not read it holds it. */
function fresh(world: { clients: number }): { doc: Y.Doc } {
  const doc = new Y.Doc();
  doc.clientID = ++world.clients;
  return { doc };
}

/** Writes a word, and gives what has to go to the disk. */
function word(world: World, { doc }: Tab): { word: string; update: Uint8Array } {
  const next = `w${world.words += 1}`;
  let update: Uint8Array | null = null;
  const take = (made: Uint8Array) => { update = made; };
  doc.on('update', take);
  doc.getMap('words').set(next, true);
  doc.off('update', take);
  return { word: next, update: update! };
}

/** By a name of its own for every page, as sync.ts has it. */
const save = (tab: Tab, update: Uint8Array) => tab.disk.saveBody(BODY, { open: { [`page${tab.doc.clientID}`]: tab.number += 1 }, update, whole: () => Y.encodeStateAsUpdate(tab.doc) });

/** All that waits for a tab is on the disk. */
const quiet = async (disk: Disk) => { while ((disk as unknown as { going: Set<unknown> }).going.size) await new Promise((resolve) => setImmediate(resolve)); };

/** The text is closed to the tabs, or is of another library: they hold it no longer. */
const letGo = (world: World) => { for (const tab of Object.values(world.tabs)) Object.assign(tab, fresh(world), { sent: null, keys: [] }); };

async function move(world: World, act: Act): Promise<void> {
  const { who } = act;
  const tab = world.tabs[who];
  const { disk } = tab;
  switch (act.op) {
    case 'write': {
      const made = word(world, tab);
      world.written.add(made.word);
      await save(tab, made.update);
      return;
    }
    case 'change': {
      const id = `c${world.changes += 1}`;
      world.made.add(id);
      await disk.savePending({ order: world.changes, tx: { id, model: 'post', record: BODY, op: 'update', set: {}, at: '2026-01-01T00:00:00.000Z' } });
      return;
    }
    case 'sentChange': {
      const [first] = await disk.pending();
      if (first) { world.arrived.add(first.tx.id); await disk.dropPending(first.tx.id); }
      return;
    }
    case 'read': case 'send': {
      const { meta, updates, keys } = await disk.text(BODY);
      if (!meta) return;
      if (act.op === 'read') {
        // As sync.ts has it: only one that held nothing of the text may take the disk's word for all there is.
        if (!tab.doc.store.clients.size) disk.trust(meta);
        for (const update of updates) Y.applyUpdate(tab.doc, update);
        tab.keys = keys;
      } else {
        for (const update of updates) Y.applyUpdate(world.server, update);
        tab.sent = meta.open;
      }
      return;
    }
    case 'told': {
      const { sent } = tab;
      tab.sent = null;
      if (sent) await disk.saveBody(BODY, { sent, whole: () => Y.encodeStateAsUpdate(tab.doc) });
      return;
    }
    // The line is quick: sent, and heard of at once.
    case 'sync': await move(world, { op: 'send', who }); await move(world, { op: 'told', who }); return;
    // Its post is deleted: what is in it gets to the server, and it is let go.
    case 'sentAndDrop': await move(world, { op: 'sync', who }); await disk.dropBody(BODY); return;
    case 'fold': await disk.fold(BODY, tab.keys, Y.mergeUpdates); return;
    case 'drop': await disk.dropBody(BODY); return;
    case 'away': await disk.putAway([{ body: BODY, title: 'Rain', keeps: [] }], Y.mergeUpdates); letGo(world); return;
    case 'aside': await disk.setAside(`library-${world.asides += 1}`, Y.mergeUpdates, 1); letGo(world); return;
    case 'leave': {
      world.shelf.room = act.room ? 5_000_000 : 0;
      // Nothing more gets to the disk the usual way.
      (disk as unknown as { put: () => Promise<void> }).put = () => new Promise(() => undefined);
      const made = word(world, tab);
      world.written.add(made.word);
      void save(tab, made.update);
      const id = `c${world.changes += 1}`;
      world.made.add(id);
      void disk.savePending({ order: world.changes, tx: { id, model: 'post', record: BODY, op: 'update', set: {}, at: '2026-01-01T00:00:00.000Z' } });
      disk.leave();
      // What was put by the other way is let through before the next page reads it.
      for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => setImmediate(resolve));
      world.tabs[who] = await page(world);
    }
  }
}

/** The words of these, wherever they lie. */
function wordsOf(updates: Uint8Array[]): Set<string> {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return new Set(doc.getMap('words').keys());
}

async function look(world: World): Promise<[string, string][]> {
  const wrong: [string, string][] = [];
  const { disk } = world.tabs.a;
  await quiet(disk);
  await quiet(world.tabs.b.disk);
  const here: { meta: BodyMeta | null; updates: Uint8Array[] } = await disk.text(BODY);
  const [shut, asides, pending] = [await disk.shut(), await disk.asides(), await disk.pending()];
  const server = Y.encodeStateAsUpdate(world.server);
  const anywhere = wordsOf([server, ...here.updates, ...shut.map(({ data }) => data), ...asides.flatMap(({ texts }) => texts.map(({ data }) => data))]);
  for (const one of world.written) if (!anywhere.has(one)) wrong.push(['no-word-is-lost', one]);
  const kept = new Set([...pending, ...asides.flatMap((aside) => aside.pending)].map(({ tx }) => tx.id));
  for (const id of world.made) if (!world.arrived.has(id) && !kept.has(id)) wrong.push(['no-change-is-lost', id]);
  // Read by itself, as a page that is opened reads it: nothing of it waits for what is not there.
  const alone = new Y.Doc();
  for (const update of here.updates) Y.applyUpdate(alone, update);
  if (alone.store.pendingStructs) wrong.push(['the-text-kept-is-whole', [...alone.getMap('words').keys()].join()]);
  const arrived = wordsOf([server]);
  const waits = [...wordsOf([server, ...here.updates])].filter((one) => !arrived.has(one));
  if (waits.length && !Object.keys(here.meta?.open ?? {}).length) wrong.push(['what-is-unsent-stays-marked', waits.join()]);
  return wrong;
}

const desk = host<World, Act, null, { wrong: [string, string][] }>({
  open,
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ wrong: await look(world) }),
  close: async (world) => {
    for (const disk of world.all) {
      const inside = disk as unknown as { sure?: ReturnType<typeof setTimeout>; again?: ReturnType<typeof setTimeout>; db: IDBDatabase; door: IDBDatabase | null };
      clearTimeout(inside.sure);
      clearTimeout(inside.again);
      inside.sure = undefined;
      inside.db.close();
      inside.door?.close();
    }
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'disk',
  maxSteps: 14,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => WHO.flatMap((who) => [
    choice<Act>({ op: 'write', who }, 8),
    choice<Act>({ op: 'send', who }, 6),
    choice<Act>({ op: 'told', who }, 6),
    choice<Act>({ op: 'sync', who }, 4),
    choice<Act>({ op: 'drop', who }, 2),
    choice<Act>({ op: 'sentAndDrop', who }, 6),
    choice<Act>({ op: 'away', who }, 3),
    choice<Act>({ op: 'read', who }, 2),
    ...(['change', 'sentChange', 'fold', 'aside'] as const).map((op) => choice<Act>({ op, who })),
    choice<Act>({ op: 'leave', who, room: true }),
    choice<Act>({ op: 'leave', who, room: false }),
  ]),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const [rule, what] of world.snapshots.desk.wrong) assert(false, rule, `${rule}: ${what}`);
  },
});
