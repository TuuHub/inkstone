// The object at the edge on journeys: a post gets a time or is published, the
// object sleeps, also with a release on its way, a wrong setting is deployed and put right, the reminders or
// publishing throw, and then a day goes by with nobody there. What is due has
// gone out or says why not, what waits has an alarm, and a release ends live.
//
// Bounds: one post, at most six steps. Not covered: see alarm.world.ts.

import { assert, choice, host, test } from '@anomaly/tear/mbt';

import { pass, platform, type Platform } from './alarm.world.ts';

type Op = 'schedule' | 'publish' | 'unpublish' | 'visit' | 'sleep' | 'ring' | 'bad-deploy' | 'asleep-on-its-way' | 'no-reminders' | 'fails-twice' | 'fails-always' | 'day';
interface Seen { waits: boolean; armed: boolean; releases: string[]; day: { left: boolean } | null }
interface World { at: Platform; day: Seen['day'] }

const HOUR = 3_600_000;

/** Whatever rings, for as long as anything does. Whoever is left alone for ten seconds sleeps. */
async function ring(at: Platform): Promise<boolean> {
  const set = at.alarm();
  if (set === null) return false;
  const ahead = set - Date.now();
  pass(Math.max(0, ahead) + 1);
  if (ahead > 10_000) at.rebuild();
  await at.fire();
  if (at.app()?.releases.busy) await at.settle(0);
  return true;
}

const desk = host<World, Op, null, Seen>({
  open: async () => {
    const at = await platform('refused');
    at.write('post-one');
    return { at, day: null };
  },
  act: async (world, op) => {
    const { at } = world;
    world.day = null;
    if (op === 'schedule') await at.signed('/api/posts/post-one/schedule', { at: new Date(Date.now() + HOUR).toISOString() });
    else if (op === 'publish') { await at.signed('/api/posts/post-one/publish', { seen: {} }); await at.settle(); }
    else if (op === 'unpublish') { await at.signed('/api/posts/post-one/unpublish', {}); await at.settle(); }
    else if (op === 'visit') await at.signed('/api/me');
    else if (op === 'sleep') { at.rebuild(); await at.settle(); }
    else if (op === 'ring') await ring(at);
    else if (op === 'bad-deploy') {
      // A wrong setting for two hours, in which whatever is armed rings.
      at.rebuild({ ORIGIN: 'write.example.com' });
      const until = Date.now() + 2 * HOUR;
      for (let n = 0; n < 200 && Date.now() < until && await ring(at); n += 1);
      at.rebuild({});
    } else if (op === 'asleep-on-its-way') {
      // Published, and the object is gone before anybody has seen the page.
      at.pages.up = false;
      await at.signed('/api/posts/post-one/publish', { seen: {} });
      at.rebuild();
      at.pages.up = true;
      await at.settle(0);
    }
    else if (op === 'no-reminders') { at.fails.reminders = true; }
    else if (op === 'fails-twice') at.fails.publish = 2;
    else if (op === 'fails-always') at.fails.publish = 1000;
    else if (op === 'day') {
      const end = Date.now() + 24 * HOUR;
      // While anything waits or is on its way. Ringing for a job that keeps throwing has no end.
      const open = () => { const due = at.app() && at.post('post-one')?.due; return Boolean(due && !due.trouble) || Boolean(at.app()?.releases.busy); };
      for (let n = 0; n < 200 && Date.now() < end && open() && await ring(at); n += 1);
      const due = at.app() ? at.post('post-one')?.due : null;
      world.day = { left: Boolean(due && !due.trouble) };
    }
    return null;
  },
  observe: async ({ at, day }) => {
    const due = at.app() ? at.post('post-one')?.due : null;
    return { waits: Boolean(due && !due.trouble), armed: at.alarm() !== null, day, releases: at.app() ? at.releases().map(({ state }) => state) : [] };
  },
  close: async ({ at }) => at.close(),
});

export default test<Op, Record<string, never>, { desk: typeof desk }>({
  id: 'alarm',
  maxSteps: 6,
  hosts: { desk },
  state: () => ({}),
  choices: () => (['schedule', 'publish', 'unpublish', 'visit', 'sleep', 'ring', 'bad-deploy', 'asleep-on-its-way', 'no-reminders', 'fails-twice', 'fails-always', 'day'] as Op[]).map((op) => choice<Op>(op, op === 'schedule' || op === 'ring' || op === 'day' ? 3 : 1)),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const seen = world.snapshots.desk;
    const said = JSON.stringify(seen);
    assert(!seen.waits || seen.armed, 'a-post-that-waits-has-an-alarm', said);
    assert(seen.releases.every((state) => state === 'live' || state === 'replaced'), 'a-release-ends-live', said);
    assert(!seen.day?.left, 'what-is-due-goes-out-or-is-told', said);
  },
});
