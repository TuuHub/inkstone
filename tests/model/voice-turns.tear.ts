// Reading out, the code itself on a database of its own, while nothing waits for
// anything else: an address is chosen, which has to be looked up first, and in the
// meantime another, or a style, or a key is entered for the one that stands there;
// and the same lines are tried again while their sound is still being kept. What
// was chosen last stays, a key is only ever used at the address it was entered
// for, and no line is paid for twice.
//
// Bounds: three addresses at two places, two styles, two lines, ten moves.
// Not here: the makers themselves (tests/speech.test.ts), texts of posts.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { openDatabase } from '#core/server/machine.ts';
import { Speech } from '#core/server/speech/index.ts';

type Act = { op: 'address'; to: number } | { op: 'style'; to: string } | { op: 'try'; line: string } | { op: 'answer' | 'kept'; which: number } | { op: 'key' };

const ADDRESSES = ['https://one.example/v1', 'https://two.example/v1', 'https://one.example/v2'];
const tick = async () => { for (let n = 0; n < 5; n += 1) await Promise.resolve(); await new Promise((done) => { setImmediate(done); }); };

function open() {
  const looking: (() => void)[] = [];
  const keeping: (() => void)[] = [];
  const held = <T>(queue: (() => void)[], value: T) => new Promise<T>((done) => { queue.push(() => done(value)); });
  const db = openDatabase(':memory:');
  const chooses = new Speech(db, {} as never, {} as never, {} as never, { speech: { mayAsk: () => held(looking, true) } } as never);
  const reads = new Speech(openDatabase(':memory:'), {} as never, {} as never, { hold: () => () => undefined, keepOwn: () => held(keeping, '/media/a.mp3') } as never, { speech: {}, ready: { read: () => ({ mp3: new Uint8Array(1), seconds: 1 }) } } as never);
  // The maker is asked only by whoever has a key.
  reads.setKey('gemini', 'key');
  return {
    chooses, reads, db, looking, keeping, lines: new Set<string>(),
    /** What the last choices to get through came to. */
    stands: { address: '', style: chooses.choice.style },
    /** The place the key was entered for, while there is one. */
    keyFor: null as string | null,
    broke: new Set<string>(),
  };
}
type World = ReturnType<typeof open>;

const placeOf = (address: string) => URL.parse(address)?.origin;

function chose(world: World, set: Partial<World['stands']>): void {
  void world.chooses.choose(set, true).then((wrong) => {
    if (wrong !== null) throw new Error(wrong);
    if (set.address !== undefined && placeOf(set.address) !== placeOf(world.stands.address)) world.keyFor = null;
    Object.assign(world.stands, set);
  });
}

async function move(world: World, act: Act): Promise<void> {
  const { chooses, reads, looking, keeping } = world;
  if (act.op === 'address') chose(world, { address: ADDRESSES[act.to]! });
  else if (act.op === 'style') chose(world, { style: act.to });
  else if (act.op === 'key') {
    if (chooses.choice.address) { chooses.setKey('custom', 'secret'); world.keyFor = chooses.choice.address; }
  } else if (act.op === 'try') { world.lines.add(act.line); void reads.try({ text: act.line }, 'owner'); }
  else {
    const queue = act.op === 'answer' ? looking : keeping;
    queue.splice(act.which % (queue.length || 1), 1)[0]?.();
  }
  await tick();
  const { address, style } = chooses.choice;
  if (address !== world.stands.address || style !== world.stands.style) world.broke.add('a-choice-is-undone');
  const keyed = world.db.query("SELECT 1 FROM speech_keys WHERE maker = 'custom'").get() !== null;
  if (keyed && world.keyFor !== null && placeOf(address) !== placeOf(world.keyFor)) world.broke.add('a-key-goes-only-where-it-was-entered');
  const paid = (reads as unknown as { db: World['db'] }).db.query('SELECT 1 FROM speech_spent').all().length;
  if (paid > world.lines.size) world.broke.add('a-line-is-paid-for-twice');
}

const desk = host<World, Act, null, { broke: string[] }>({
  open: async () => open(),
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async () => undefined,
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'voice-turns',
  maxSteps: 10,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    ...ADDRESSES.map((_, to) => choice<Act>({ op: 'address', to }, 3)),
    ...['slow', 'soft'].map((to) => choice<Act>({ op: 'style', to })),
    ...['rain', 'sun'].map((line) => choice<Act>({ op: 'try', line }, 2)),
    choice<Act>({ op: 'key' }, 4),
    ...[0, 1].flatMap((which) => [choice<Act>({ op: 'answer', which }, 4), choice<Act>({ op: 'kept', which }, 2)]),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const rule of ['a-choice-is-undone', 'a-key-goes-only-where-it-was-entered', 'a-line-is-paid-for-twice']) assert(!world.snapshots.desk.broke.includes(rule), rule, rule);
  },
});
