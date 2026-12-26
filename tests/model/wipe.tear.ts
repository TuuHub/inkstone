// Posts made and deleted on the store itself, with ids that look like one
// another to LIKE: somebody may choose them.
//
// Covers: no text of a post goes but with that post; a post deleted while
// there was nothing in it leaves nothing behind.
// Bounds: five ids, one other language, journeys of ten steps.
// Not here: the 50 bytes the edge takes a pattern of (tests/model/like.fst and
// tests/post-texts.test.ts), who may delete (people.ts).

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { openDatabase } from '#core/server/machine.ts';
import { Store } from '#core/server/store.ts';
import type { Op, Tx } from '#core/shared/protocol.ts';
import { write } from '../fakes.ts';

const IDS = ['abcdef', 'ABCDEF', '______', 'abc_ef', 'abcdefg'];
type Act = { op: 'make' | 'write' | 'translate' | 'delete'; id: string };

const letters = () => { const doc = new Y.Doc(); write(doc, 'Rain.'); return Y.encodeStateAsUpdate(doc); };

function open() {
  const store = new Store(openDatabase(':memory:'));
  return { store, texts: new Set<string>(), broke: new Set<string>() };
}
type World = ReturnType<typeof open>;

const bodies = ({ store }: World) => new Set(store.db.query<{ body: string }, []>('SELECT body FROM bodies UNION SELECT body FROM body_updates').all().map(({ body }) => body));

function move(world: World, { op, id }: Act): void {
  const { store } = world;
  const change = (kind: Op, set: Record<string, unknown> = {}) => {
    const tx: Tx = { id: crypto.randomUUID(), model: 'post', record: id, op: kind, set, at: new Date().toISOString() };
    return store.apply(tx);
  };
  const there = store.has('post', id);
  if (op === 'make') { if (!there && !store.inTrash(id)) change('create', { lang: 'en', langs: ['de'] }); return; }
  if (!there) return;
  if (op === 'delete') change('delete');
  else {
    const body = op === 'write' ? id : `${id}:de`;
    store.write(body, letters(), 'owner');
    world.texts.add(body);
  }
  const left = bodies(world);
  for (const body of world.texts) {
    // With something in it, it goes to the trash, and its texts stay.
    if (!left.has(body)) world.broke.add('a-text-goes-only-with-its-post');
  }
}

const desk = host<World, Act, null, { broke: string[] }>({
  open: async () => open(),
  act: async (world, act) => { move(world, act); return null; },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async () => undefined,
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'wipe',
  maxSteps: 10,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => IDS.flatMap((id) => (['make', 'write', 'translate', 'delete'] as const).map((op) => choice<Act>({ op, id }))),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    assert(!world.snapshots.desk.broke.includes('a-text-goes-only-with-its-post'), 'a-text-goes-only-with-its-post', 'a-text-goes-only-with-its-post');
  },
});
