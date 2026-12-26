// A request with an Idempotency-Key, on the class that sees to it and a database
// of its own: a script sends it, sends it again while the first is under way or
// after, with the same words or others, what it does works, fails, waits for the
// owner or breaks, the server stops and comes back, and a day goes by.
//
// Bounds: two scripts, two keys, two things to say with them, eight moves.
// Not here: the door and its answers (tests/scripts.test.ts). A stop between
// doing it and keeping the answer: it would be done again.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { openDatabase } from '#core/server/machine.ts';
import { Once } from '#core/server/once.ts';
import type { Done } from '#core/server/tool.ts';

type How = 'works' | 'wrong' | 'waits' | 'breaks';
type Act =
  | { op: 'send'; agent: string; key: string; words: string }
  | { op: How; agent: string; key: string }
  | { op: 'stop' | 'day' };

const AGENTS = ['wren', 'lark'];
const KEYS = ['one', 'two'];
const WORDS = ['rain', 'sun'];

function open() {
  const db = openDatabase(':memory:');
  return {
    db,
    once: new Once(db),
    running: new Map<string, { words: string; end: (how: How) => void }>(),
    /** What an agent's key stands for, once it has been done. */
    kept: new Map<string, string>(),
    broke: new Set<string>(),
  };
}
type World = ReturnType<typeof open>;

async function move(world: World, act: Act): Promise<void> {
  if (!('agent' in act) && act.op === 'stop') {
    world.running.clear();
    world.once = new Once(world.db);
    return;
  }
  if (!('agent' in act)) {
    world.db.query('UPDATE once SET at = at - ?').run(25 * 60 * 60_000);
    world.kept.clear();
    return;
  }
  const mark = `${act.agent} ${act.key}`;
  if (act.op !== 'send') {
    world.running.get(mark)?.end(act.op);
    return;
  }
  const { words } = act;
  const [kept, under] = [world.kept.get(mark), world.running.get(mark)];
  let ran = false;
  const answer = world.once.do(act.agent, act.key, 'create_post', { title: words }, () => {
    ran = true;
    return new Promise<Done>((resolve, reject) => {
      world.running.set(mark, {
        words,
        end: (how) => {
          world.running.delete(mark);
          if (how === 'breaks') { reject(new Error('broke')); return; }
          if (how === 'works') world.kept.set(mark, words);
          resolve(how === 'wrong' ? { wrong: 'no', why: 'invalid' } : { value: words, waits: how === 'waits' });
        },
      });
    });
  });
  if (ran && kept !== undefined) world.broke.add('done-once');
  if (ran && under) world.broke.add('one-at-a-time');
  void answer.then((done) => {
    if (kept !== undefined) {
      if (kept !== words && done !== 'other') world.broke.add('a-key-stands-for-one-thing');
      if (kept === words && (typeof done !== 'object' || !('value' in done) || done.value !== words)) world.broke.add('it-hears-the-first-answer');
    } else if (under && done !== 'busy') world.broke.add('busy-while-under-way');
  }, () => undefined);
  if (kept === undefined && !under && !ran) world.broke.add('what-was-not-done-can-be-tried-again');
}

const desk = host<World, Act, null, { broke: string[] }>({
  open: async () => open(),
  act: async (world, act) => {
    await move(world, act);
    await new Promise((resolve) => setImmediate(resolve));
    return null;
  },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async (world) => { world.db.close(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'once',
  maxSteps: 8,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'stop' }),
    choice<Act>({ op: 'day' }),
    ...AGENTS.flatMap((agent) => KEYS.flatMap((key) => [
      ...WORDS.map((words) => choice<Act>({ op: 'send', agent, key, words }, 3)),
      ...(['works', 'wrong', 'waits', 'breaks'] as const).map((op) => choice<Act>({ op, agent, key })),
    ])),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { broke } = world.snapshots.desk;
    for (const rule of ['done-once', 'one-at-a-time', 'a-key-stands-for-one-thing', 'it-hears-the-first-answer', 'busy-while-under-way', 'what-was-not-done-can-be-tried-again']) assert(!broke.includes(rule), rule, rule);
  },
});
