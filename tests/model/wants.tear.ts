// What an agent asked for, on the class that keeps it and a database of its own:
// the agent asks and asks again, the owner says yes or no, also twice at once,
// doing it takes its time and works, fails, or goes wrong, the server stops and
// comes back, and agents are sent away and let in.
//
// Bounds: two agents, two things to ask for, eight moves.
// Not here: the doors, what a tool does, and the hour and the day after which
// it is forgotten (tests/wants.test.ts and tests/once.test.ts have their ways).
// A run that throws is left out: agents.ts catches all of it before it gets here.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Auth } from '#core/server/auth.ts';
import { openDatabase } from '#core/server/machine.ts';
import { Wants, type Said } from '#core/server/wants.ts';

type Act =
  | { op: 'ask'; agent: string; thing: string }
  | { op: 'yes' | 'no' | 'works' | 'fails' | 'away'; agent: string; thing: string }
  | { op: 'stop' };
interface Seen {
  rows: { mark: string; state: string }[];
  /** What is being done right now. */
  running: string[];
  /** What went wrong so far, by the name of the rule. */
  broke: string[];
}

const AGENTS = ['Wren', 'Lark'];
const THINGS = ['shed', 'barn'];

function open() {
  const db = openDatabase(':memory:');
  const auth = new Auth(db, 'http://localhost');
  for (const name of AGENTS) auth.addAgent(name, 'write');
  return {
    db,
    auth,
    wants: new Wants(db, auth, () => undefined),
    /** The runs under way, and how each is told how it went. */
    running: new Map<string, (said: Said) => void>(),
    /** Since it was last asked anew: the yeses, the times it was done, and whether there was a no. */
    of: new Map<string, { yeses: number; runs: number; no: boolean; done: boolean }>(),
    broke: new Set<string>(),
  };
}
type World = ReturnType<typeof open>;

const id = (world: World, agent: string) => world.auth.agents().find((one) => one.name === agent)?.id;
const rowOf = (world: World, agent: string, thing: string) => world.db.query<{ id: string; state: string }, [string, string]>('SELECT id, state FROM wants WHERE agent = ? AND input = ?').get(id(world, agent) ?? '', JSON.stringify({ name: thing }));
const count = (world: World, mark: string) => world.of.get(mark) ?? { yeses: 0, runs: 0, no: false, done: false };

async function move(world: World, act: Act): Promise<void> {
  if (act.op === 'stop') {
    // What was being done never hears how it went.
    world.running.clear();
    world.wants = new Wants(world.db, world.auth, () => undefined);
    return;
  }
  const agent = id(world, act.agent);
  // By the agent's id: one that is let in again is another one, and has other rows.
  const mark = `${agent}/${act.thing}`;
  if (act.op === 'away') {
    if (!agent) world.auth.addAgent(act.agent, 'write');
    else {
      world.auth.removeAgent(agent);
      world.wants.changed();
    }
    return;
  }
  if (act.op === 'ask') {
    if (!agent) return;
    const before = rowOf(world, act.agent, act.thing);
    const said = world.wants.put(world.auth.agent(agent)!, 'save_space', { name: act.thing }, () => ({ post: null }));
    if (!before) world.of.set(mark, { yeses: 0, runs: 0, no: false, done: false });
    else if (before.state === 'no' && said.state !== 'no') world.broke.add('a-no-stays-a-no');
    else if (before.state === 'done' && said.text !== mark) world.broke.add('it-hears-what-came-of-it');
    return;
  }
  const row = rowOf(world, act.agent, act.thing);
  if (act.op === 'works' || act.op === 'fails') {
    world.running.get(mark)?.({ text: mark, bad: act.op === 'fails' });
    world.running.delete(mark);
    return;
  }
  if (!row) return;
  if (act.op === 'no') {
    if (world.wants.refuse(row.id)) {
      if (world.running.has(mark)) world.broke.add('no-no-once-it-is-being-done');
      world.of.set(mark, { ...count(world, mark), no: true });
    }
    return;
  }
  // Two yeses that come at the same moment: two pages, or two clicks.
  const run = () => {
    const of = count(world, mark);
    if (of.no) world.broke.add('nothing-after-a-no');
    if (world.running.has(mark)) world.broke.add('one-run-at-a-time');
    if (of.done) world.broke.add('done-once');
    world.of.set(mark, { ...of, runs: of.runs + 1 });
    return new Promise<Said>((resolve) => {
      world.running.set(mark, (said) => {
        world.of.set(mark, { ...count(world, mark), done: true });
        resolve(said);
      });
    });
  };
  world.of.set(mark, { ...count(world, mark), yeses: count(world, mark).yeses + 1 });
  void world.wants.grant(row.id, run);
  void world.wants.grant(row.id, run);
  if (count(world, mark).runs > count(world, mark).yeses) world.broke.add('once-for-each-yes');
}

const desk = host<World, Act, null, Seen>({
  open: async () => open(),
  act: async (world, act) => {
    await move(world, act);
    // What was told how it went has written it down by now.
    await new Promise((resolve) => setImmediate(resolve));
    return null;
  },
  observe: async (world) => ({
    rows: AGENTS.flatMap((agent) => THINGS.flatMap((thing) => {
      const row = rowOf(world, agent, thing);
      return row ? [{ mark: `${id(world, agent)}/${thing}`, state: row.state }] : [];
    })),
    running: [...world.running.keys()],
    broke: [...world.broke],
  }),
  close: async (world) => { world.db.close(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'wants',
  maxSteps: 8,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'stop' }),
    ...AGENTS.flatMap((agent) => THINGS.flatMap((thing) => [
      choice<Act>({ op: 'ask', agent, thing }, 3),
      choice<Act>({ op: 'yes', agent, thing }, 3),
      ...(['no', 'works', 'fails'] as const).map((op) => choice<Act>({ op, agent, thing })),
    ])),
    ...AGENTS.map((agent) => choice<Act>({ op: 'away', agent, thing: THINGS[0]! })),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { rows, running, broke } = world.snapshots.desk;
    for (const rule of ['nothing-after-a-no', 'one-run-at-a-time', 'done-once', 'once-for-each-yes', 'a-no-stays-a-no', 'no-no-once-it-is-being-done', 'it-hears-what-came-of-it']) assert(!broke.includes(rule), rule, rule);
    for (const { mark, state } of rows) assert(state !== 'doing' || running.includes(mark), 'nothing-stays-doing', mark);
  },
});
