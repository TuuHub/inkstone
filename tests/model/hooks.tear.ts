// Telling an agent at an address of its own, on the class that does it and a
// database of its own: things happen, the address answers well, badly or that
// it does not want it, or not for a while, the agent renews or gives it up, and
// the server stops and comes back.
//
// Bounds: one hook, four things that happen, three tries, ten moves.
// Not here: who may be told what (events.ts), the signature and the address
// (tests/server.test.ts), how long one waits between two tries, the end of its
// time (tests/hooks.test.ts). Giving it up and asking anew while a call is
// still under way is left out: tests/hooks.test.ts shows what that does today.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Hooks, type Hook } from '#core/server/hooks.ts';
import { openDatabase } from '#core/server/machine.ts';

type Act = { op: 'happens' | 'well' | 'badly' | 'unwanted' | 'subscribe' | 'give-up' | 'stop' };
interface Seen { asking: boolean; broke: string[] }

const HOOK = { id: 'sub_one', agent: 'wren', name: 'comment.created', wanted: {}, url: 'https://ears.example/one', secret: `whsec_${'A'.repeat(32)}` };
const TRIES = 3;
const MOST = 4;

function open() {
  const db = openDatabase(':memory:');
  const world = {
    db,
    happened: 0,
    /** How far it had come when the hook was made. Null while there is none. */
    since: null as number | null,
    /** Done with, one way or the other. */
    over: new Set<number>(),
    delivered: new Set<number>(),
    tries: new Map<number, number>(),
    names: new Map<number, string>(),
    /** The call that waits for its answer. */
    asking: null as { at: number; answer: (status: number) => void } | null,
    broke: new Set<string>(),
    hooks: null as unknown as Hooks,
    start() {
      world.hooks = new Hooks(
        db,
        (hook: Hook) => (hook.told < world.happened ? { event: { eventId: `evt_${hook.told + 1}` }, at: hook.told + 1 } : { event: null, at: world.happened }),
        () => undefined,
        () => undefined,
        (_url, headers, body) => {
          const said = JSON.parse(body) as { type?: string; challenge?: string; eventId: string };
          if (said.type) return Promise.resolve({ status: 200, text: body });
          return new Promise((resolve) => {
            const at = Number(world.numbers.get(said.eventId));
            const tries = (world.tries.get(at) ?? 0) + 1;
            world.tries.set(at, tries);
            if (world.since === null) world.broke.add('nothing-once-it-is-given-up');
            else if (at <= world.since) world.broke.add('nothing-from-before-it-began');
            else for (let earlier = world.since + 1; earlier < at; earlier += 1) if (!world.over.has(earlier)) world.broke.add('one-after-another');
            if (world.delivered.has(at)) world.broke.add('told-once');
            if (tries > TRIES) world.broke.add('tried-as-often-as-it-says');
            if (headers['webhook-id'] !== (world.names.get(at) ?? headers['webhook-id'])) world.broke.add('one-name-for-one-thing');
            world.names.set(at, headers['webhook-id']!);
            world.asking = { at, answer: (status) => resolve({ status, text: '' }) };
          });
        },
        [0, 0],
      );
    },
    /** Which thing a name stands for. The hook gives each a name of its own. */
    numbers: new Map<string, number>(),
  };
  for (let at = 1; at <= MOST; at += 1) world.numbers.set(`evt_${new Bun.CryptoHasher('sha256').update(`${HOOK.id} evt_${at}`).digest('hex').slice(0, 32)}`, at);
  world.start();
  return world;
}
type World = ReturnType<typeof open>;

/** Until the next call is out, or there is none to make. A wait of nothing still takes a turn of the clock. */
async function settle(world: World): Promise<void> {
  for (let turn = 0; turn < 5 && (turn === 0 || (!world.asking && world.hooks.going)); turn += 1) await new Promise((resolve) => setTimeout(resolve, 2));
}

async function move(world: World, { op }: Act): Promise<void> {
  if (op === 'happens') {
    if (world.happened < MOST) world.happened += 1;
    world.hooks.wake();
  } else if (op === 'subscribe') {
    if (world.since === null) {
      if (world.asking) return;
      world.since = world.happened;
      world.over.clear();
      world.delivered.clear();
      world.tries.clear();
    }
    await world.hooks.add({ ...HOOK, told: world.happened }, undefined);
  } else if (op === 'give-up') {
    if (world.hooks.remove(HOOK.id)) world.since = null;
  } else if (op === 'stop') {
    world.asking = null;
    world.tries.clear();
    world.start();
    world.hooks.wake();
  } else if (world.asking) {
    const { at, answer } = world.asking;
    world.asking = null;
    if (op === 'well') world.delivered.add(at);
    if (op !== 'badly' || world.tries.get(at)! >= TRIES) world.over.add(at);
    answer(op === 'well' ? 200 : op === 'badly' ? 500 : 410);
  }
}

const desk = host<World, Act, null, Seen>({
  open: async () => open(),
  act: async (world, act) => {
    await move(world, act);
    await settle(world);
    // With nothing under way, all there was since it began has been seen to.
    if (world.since !== null && !world.asking) for (let at = world.since + 1; at <= world.happened; at += 1) if (!world.over.has(at)) world.broke.add('nothing-is-left-out');
    return null;
  },
  observe: async (world) => ({ asking: world.asking !== null, broke: [...world.broke] }),
  close: async (world) => {
    world.hooks.remove(HOOK.id);
    world.db.close();
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'hooks',
  maxSteps: 10,
  hosts: { desk },
  state: () => ({}),
  // With a call that waits for its answer, mostly it is answered, and often badly: three in a row are one thing given up.
  choices: (world): Choice<Act>[] => [
    choice<Act>({ op: 'happens' }, 3),
    choice<Act>({ op: 'subscribe' }, world.snapshots.desk?.asking ? 1 : 4),
    ...(world.snapshots.desk?.asking ? [choice<Act>({ op: 'well' }, 3), choice<Act>({ op: 'badly' }, 10), choice<Act>({ op: 'unwanted' })] : []),
    ...(['give-up', 'stop'] as const).map((op) => choice<Act>({ op })),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { broke } = world.snapshots.desk;
    for (const rule of ['told-once', 'one-after-another', 'nothing-from-before-it-began', 'nothing-once-it-is-given-up', 'tried-as-often-as-it-says', 'one-name-for-one-thing', 'nothing-is-left-out']) assert(!broke.includes(rule), rule, rule);
  },
});
