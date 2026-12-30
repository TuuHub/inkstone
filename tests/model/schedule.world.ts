// What the journeys through the schedule share: the schedule itself on a real
// server, two posts whose time is to come, the owner, an agent that may not
// publish (Quill), and one that may, until it may not (Press).
//
// Not covered: sites, hooks and what a reader's page shows; half a sentence
// that is waited for (the run is late enough not to wait); more than two posts;
// pictures, languages, spaces; a restart.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Schedule } from '#core/server/schedule.ts';
import { may } from '#core/shared/may.ts';
import { MAIN } from '#core/shared/model.ts';

export type Op = 'write' | 'cancel' | 'postpone' | 'choose' | 'agree' | 'run' | 'lose' | 'rename' | 'doubt';
interface Act { op: Op; id?: string }
export interface Seen {
  out: Record<string, { words: string; tags: string[] } | null>;
  due: Record<string, { at: string; trouble: string | null } | null>;
  /** By post, the time the owner chose last: nothing for one taken back. */
  last: Record<string, string | null>;
  /** By post, what was written since somebody who may publish last chose or agreed. */
  unseen: Record<string, string[]>;
  renamed: boolean;
  /** Went out although whoever chose the time might no longer. */
  withoutRight: string[];
  /** Went out although the owner had taken back their yes to what is in it. */
  doubted: string[];
  /** Was due, seen and allowed, and stayed. */
  missed: string[];
}

const IDS = ['post-one', 'post-two'];
const HOUR = 3_600_000;
const soon = () => new Date(Date.now() + HOUR).toISOString();
const late = () => Date.now() + HOUR + 4 * 60_000;

export interface Setting {
  /** Who chooses the times at the start. Nobody: they are chosen on the way. */
  by?: 'owner' | 'Press' | null;
  /** What is in the way of the first post. */
  untitled?: boolean;
}

function desk({ by = 'owner', untitled = false }: Setting) {
  const open = async () => {
    const folder = mkdtempSync(join(tmpdir(), 'schedule-'));
    writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
    const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:1', SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
    const { store, texts, releases } = app;
    app.auth.addAgent('Quill', 'write');
    const press = app.auth.addAgent('Press', 'publish')!;
    const schedule = new Schedule(store, releases, (who) => who === 'owner' || app.auth.agents().some((agent) => agent.name === who && may(agent, 'publish')));
    const say = (id: string, markdown: string, who: string) => {
      const change = texts.difference(store.doc(id), texts.piece(markdown));
      if (change) store.write(id, change, who);
    };
    const apply = (model: 'post' | 'tag', record: string, op: 'create' | 'update', set: Record<string, unknown>, who: string) => store.apply({ id: crypto.randomUUID(), model, record, op, set, at: new Date().toISOString() }, who);
    apply('tag', 'tag-worn', 'create', { name: 'Weather', slug: 'weather' }, 'owner');
    for (const id of IDS) {
      apply('post', id, 'create', { title: id, slug: id, lang: 'en' }, 'owner');
      apply('post', id, 'update', { tags: ['tag-worn'] }, 'owner');
      say(id, 'Words.', 'owner');
    }
    const at = soon();
    if (by) for (const id of IDS) {
      const set = await schedule.set(id, at, by);
      // A journey from anywhere else would find nothing, and look like a good one.
      if (!set || !('at' in set)) throw new Error(`not set: ${JSON.stringify(set)}`);
    }
    if (untitled) apply('post', IDS[0]!, 'update', { title: '' }, 'owner');
    const state = {
      folder, app, server, store, releases, schedule, say, apply, press,
      last: new Map<string, string | null>(by ? IDS.map((id) => [id, at]) : []),
      unseen: new Map<string, Set<string>>(), renamed: false, lost: false, written: 0,
      withoutRight: new Set<string>(), doubts: new Set<string>(), doubted: new Set<string>(), missed: new Set<string>(),
    };
    // Whether they might is asked at the very moment it goes out.
    store.onActions((actions) => {
      for (const { model, record, set } of actions) {
        if (model !== 'post' || !set.live) continue;
        if (state.lost && by === 'Press') state.withoutRight.add(record);
        if (state.doubts.has(record)) state.doubted.add(record);
      }
    });
    return state;
  };
  type World = Awaited<ReturnType<typeof open>>;
  const isOut = (world: World, id: string) => Boolean(world.releases.publishedAs(id, MAIN));
  const waits = (world: World, id: string) => !isOut(world, id) && Boolean(world.store.get('post', id)?.due);

  const act = async (world: World, { op, id = '' }: Act): Promise<null> => {
    const { schedule } = world;
    if (op === 'run') {
      const now = late();
      const lost = world.lost;
      const meant = IDS.filter((one) => {
        const due = world.store.get('post', one)?.due;
        return waits(world, one) && !due!.trouble && !due!.held.length && Date.parse(due!.at) <= now && !(lost && due!.by === 'Press') && world.store.get('post', one)!.title;
      });
      await schedule.run(now);
      // One that somebody did something to meanwhile is theirs to answer for.
      for (const one of meant) if (!isOut(world, one) && world.store.get('post', one)?.due && !world.store.get('post', one)!.due!.held.length && !world.lost && world.last.get(one) === world.store.get('post', one)!.due!.at) world.missed.add(one);
    } else if (op === 'write') {
      world.written += 1;
      const words = `Buy this now, ${world.written}.`;
      if (world.last.get(id)) (world.unseen.get(id) ?? world.unseen.set(id, new Set()).get(id)!).add(words);
      world.say(id, words, 'Quill');
    } else if (op === 'rename') {
      world.renamed = true;
      world.apply('tag', 'tag-worn', 'update', { name: 'Buy this' }, 'Quill');
    } else if (op === 'lose') {
      world.lost = true;
      world.app.auth.allowAgent(world.press.agent.id, { may: 'write' });
    } else if (op === 'choose' || op === 'postpone') {
      if (op === 'postpone' && !waits(world, id)) return null;
      const at = op === 'choose' ? soon() : new Date(Date.now() + 5 * HOUR).toISOString();
      // Who chooses has before them what was written until now.
      world.unseen.delete(id);
      world.doubts.delete(id);
      world.last.set(id, at);
      await schedule.set(id, at, 'owner');
    } else if (op === 'cancel' && waits(world, id)) {
      schedule.cancel(id, 'owner');
      world.last.set(id, null);
    } else if (op === 'doubt') {
      if (world.last.get(id) && !isOut(world, id)) world.doubts.add(id);
      schedule.doubt(id, 'Quill');
    } else if (op === 'agree') {
      world.unseen.delete(id);
      world.doubts.delete(id);
      schedule.agree(id);
    }
    return null;
  };

  return host<World, Act, null, Seen>({
    open,
    act,
    observe: async (world) => ({
      out: Object.fromEntries(IDS.map((id) => {
        const post = world.releases.publishedAs(id, MAIN);
        return [id, post ? { words: post.texts.en!.markdown, tags: post.tags.map(({ name }) => name) } : null];
      })),
      due: Object.fromEntries(IDS.map((id) => {
        const due = world.store.get('post', id)?.due;
        return [id, due ? { at: due.at, trouble: due.trouble } : null];
      })),
      last: Object.fromEntries(world.last),
      unseen: Object.fromEntries([...world.unseen].map(([id, words]) => [id, [...words]])),
      renamed: world.renamed,
      withoutRight: [...world.withoutRight],
      doubted: [...world.doubted],
      missed: [...world.missed],
    }),
    close: async (world) => {
      world.releases.stop();
      await world.server.stop(true);
      rmSync(world.folder, { recursive: true, force: true });
    },
  });
}

/** What has to hold, by the name it is found under. */
export const RULES = {
  'nothing-unseen-goes-out': ({ out, unseen }: Seen) => Object.entries(unseen).every(([id, words]) => words.every((one) => !out[id]?.words.includes(one))),
  'no-new-name-unseen': ({ out, renamed }: Seen) => !renamed || Object.values(out).every((post) => !post?.tags.includes('Buy this')),
  'taken-back-stays-in': ({ out, last }: Seen) => Object.entries(last).every(([id, at]) => at !== null || !out[id]),
  'taken-back-has-no-time': ({ due, last }: Seen) => Object.entries(last).every(([id, at]) => at !== null || !due[id]),
  'last-time-counts': ({ out, due, last }: Seen) => Object.entries(last).every(([id, at]) => at === null || Date.parse(at) < Date.now() + 2 * HOUR || (!out[id] && due[id]?.at === at)),
  'nothing-doubted-goes-out': ({ doubted }: Seen) => !doubted.length,
  'nothing-goes-out-without-right': ({ withoutRight }: Seen) => !withoutRight.length,
  'what-is-due-goes-out': ({ missed }: Seen) => !missed.length,
};

export interface Journey extends Setting {
  ops: Op[];
  rules: (keyof typeof RULES)[];
  /** How much may happen at once. */
  width?: number;
}

export function journey(name: string, { ops, rules, width = 1, ...setting }: Journey) {
  const one = desk(setting);
  const choices: Choice<Act>[] = ops.flatMap((op) => (op === 'run' ? [choice<Act>({ op }, 3)] : op === 'lose' || op === 'rename' ? [choice<Act>({ op }, 2)] : IDS.map((id) => choice<Act>({ op, id }))));
  return test<Act, Record<string, never>, { desk: typeof one }>({
    id: name,
    maxSteps: 6,
    ...(width > 1 ? { concurrency: width } : {}),
    hosts: { desk: one },
    state: () => ({}),
    choices: () => choices,
    act: (world, act) => { world.hosts.desk.send(act); },
    check: (world) => {
      const seen = world.snapshots.desk;
      for (const rule of rules) assert(RULES[rule](seen), rule, JSON.stringify(seen));
    },
  });
}
