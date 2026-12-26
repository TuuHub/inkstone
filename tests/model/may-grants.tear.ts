// What an agent may do only with the owner's yes, through the server itself:
// it asks for tags to be deleted, the owner says yes or no, on two screens at
// once or a second time, and the agent asks again.
//
// Bounds: one agent, two tags, up to seven steps, three of them at once. Not
// here: other things that are asked for, the agent's rights being changed while
// something waits, and `wait_for_comments`, by which it hears.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';

const TAGS = ['soup', 'rice'];
type Act = { op: 'ask' | 'yes' | 'no'; tag: string };
interface Seen { there: string[]; leave: string; did: Record<string, number>; agreed: string[]; refused: string[] }

async function open() {
  const folder = mkdtempSync(join(tmpdir(), 'grants-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const db = openDatabase(':memory:');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db, dist: folder });
  for (const tag of TAGS) app.store.apply({ id: `change-${tag}`, model: 'tag', record: `tag-${tag}`, op: 'create', set: { name: tag, slug: tag }, at: new Date().toISOString() }, 'owner');
  const { agent } = app.auth.addAgent('Quill', 'write')!;
  if (!app.auth.allowAgent(agent.id, { asks: ['delete'] })) throw new Error('not allowed to ask');
  const cookie = app.auth.startSession(new Request('http://localhost:4790'), 'owner').split(';')[0]!;
  const say = (id: string, what: 'yes' | 'no') => fetch(`http://localhost:${server.port}/api/wants/${id}/${what}`, { method: 'POST', headers: { origin: 'http://localhost:4790', cookie } });
  return {
    folder, server, app, db, say,
    agent: () => app.auth.agents().find(({ name }) => name === 'Quill')!,
    /** The last thing that was put to the owner for each tag, which a screen may still show. */
    shown: {} as Record<string, string>,
    did: {} as Record<string, number>, agreed: new Set<string>(), refused: new Set<string>(),
  };
}
type World = Awaited<ReturnType<typeof open>>;

const leaveOf = (world: World) => { const { may, without, asks, spaces } = world.agent(); return JSON.stringify({ may, without, asks, spaces }); };

const desk = host<World, Act, null, Seen>({
  open,
  act: async (world, { op, tag }) => {
    if (op === 'ask') {
      await world.app.agents.do('delete', { tag }, world.agent());
      const waits = world.db.query<{ id: string }, [string]>("SELECT id FROM wants WHERE json_extract(input, '$.tag') = ? AND state = 'waits'").get(tag);
      if (waits) world.shown[tag] = waits.id;
      return null;
    }
    const id = world.shown[tag];
    if (!id) return null;
    const answer = await world.say(id, op);
    // 404: there was nothing left to answer.
    if (answer.status === 200) {
      (op === 'yes' ? world.agreed : world.refused).add(id);
      if (op === 'yes') world.did[id] = (world.did[id] ?? 0) + 1;
    } else if (answer.status !== 404) throw new Error(`${op}: ${answer.status}`);
    return null;
  },
  observe: async (world) => {
    const tagOf = (id: string) => world.db.query<{ tag: string }, [string]>("SELECT json_extract(input, '$.tag') AS tag FROM wants WHERE id = ?").get(id)?.tag ?? Object.entries(world.shown).find(([, one]) => one === id)![0];
    return {
      there: world.app.store.list('tag').map(({ name }) => name),
      leave: leaveOf(world),
      did: world.did,
      agreed: [...world.agreed].map(tagOf),
      refused: [...world.refused].map(tagOf),
    };
  },
  close: async (world) => {
    await world.server.stop(true);
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'may-grants',
  maxSteps: 7,
  concurrency: 3,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => TAGS.flatMap((tag) => [choice<Act>({ op: 'ask', tag }, 2), choice<Act>({ op: 'yes', tag }, 2), choice<Act>({ op: 'no', tag })]),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { there, leave, did, agreed, refused } = world.snapshots.desk;
    for (const [id, times] of Object.entries(did)) assert(times === 1, 'a-yes-is-taken-once', `${id}: ${times}`);
    for (const tag of TAGS) {
      assert(there.includes(tag) || agreed.includes(tag), 'nothing-goes-without-a-yes', `${tag}: ${there.join(' ')}`);
      assert(!agreed.includes(tag) || !there.includes(tag), 'what-was-agreed-to-is-done', tag);
      assert(!refused.includes(tag) || (there.includes(tag) && !agreed.includes(tag)), 'a-no-stays-a-no', tag);
    }
    assert(leave === '{"may":"write","without":[],"asks":["delete"],"spaces":null}', 'a-yes-gives-no-right-to-keep', leave);
  },
});
