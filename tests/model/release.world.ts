// What the journeys through publishing share: the real server, two posts, and
// an elsewhere that answers when it is told to. A publish waits for `ready`,
// which asks others, and a release waits for the site to be told.
//
// A version is a title and a text written together, with one number in both.
//
// Not covered: translations, more than two posts, a restart, the site's own
// report, what a page shows to a reader (only what the server gives out).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { bodyId, MAIN } from '#core/shared/model.ts';

export type Op = 'edit' | 'publish' | 'unpublish' | 'restore' | 'arrive-first' | 'arrive-last' | 'refuse';
interface Act { op: Op; id?: string }
export interface Seen {
  /** What readers have: the numbers in the title and in the text. */
  out: Record<string, { title: string; words: string; release: string } | null>;
  listed: string[];
  live: Record<string, string | null>;
  /** By post, the version that was sent out last, or nothing once taken back. */
  asked: Record<string, string | null>;
  /** How many are still being put together. */
  waiting: number;
  releases: { id: string; post: string; state: string; wasReplaced: boolean }[];
}

const IDS = ['post-one', 'post-two'];

export interface Setting {
  /** A publish waits until it is let go. */
  slow?: boolean;
  /** The site is told when somebody says so, and answers that it will not. */
  deaf?: boolean;
}

function desk({ slow = false, deaf = false }: Setting) {
  const open = async () => {
    const folder = mkdtempSync(join(tmpdir(), 'release-'));
    writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
    const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:1', SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
    const { store, texts, releases, outlets } = app;
    const gates: (() => void)[] = [];
    const ears: (() => void)[] = [];
    const replaced = new Set<string>();
    store.onActions((actions) => {
      for (const { model, record, set } of actions) if (model === 'release' && set.state === 'replaced') replaced.add(record);
    });
    let made = 0;
    const write = (id: string, number: number) => {
      store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: `Title ${number}` }, at: new Date().toISOString() }, 'owner');
      const change = texts.difference(store.doc(id), texts.piece(`Words ${number}.`));
      if (change) store.write(id, change, 'owner');
    };
    for (const id of IDS) {
      store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: 'Title 0', slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
      write(id, 0);
    }
    if (slow) {
      const ready = releases.ready;
      releases.ready = async (...what) => {
        await new Promise<void>((resolve) => { gates.push(resolve); });
        return ready(...what);
      };
    }
    if (deaf) outlets.send = () => new Promise<string>((resolve) => { ears.push(() => resolve('The site answered 500')); });
    return {
      folder, app, server, store, releases, gates, ears, replaced, write,
      next: () => (made += 1),
      versions: new Map<string, number[]>(),
      asked: new Map<string, string | null>(),
      going: new Set<Promise<unknown>>(),
    };
  };
  type World = Awaited<ReturnType<typeof open>>;
  const title = (world: World, id: string) => world.store.get('post', id)!.title;

  const act = async (world: World, { op, id = '' }: Act): Promise<null> => {
    const { releases, store } = world;
    if (op === 'edit') {
      world.write(id, world.next());
    } else if (op === 'publish') {
      world.asked.set(id, title(world, id).replace('Title ', ''));
      const going = releases.publish(id, 'owner');
      world.going.add(going);
      void going.finally(() => world.going.delete(going));
      if (!slow) await going;
    } else if (op === 'unpublish') {
      if (releases.unpublish(id, 'owner')) world.asked.set(id, null);
    } else if (op === 'restore') {
      // Keeps how it stands, and brings back the one that was kept before.
      const body = bodyId(store.get('post', id)!, 'en');
      const kept = world.versions.get(id) ?? [];
      const last = kept.at(-1);
      const now = store.putBy(body, 'owner');
      if (now !== null && now !== last) world.versions.set(id, [...kept, now]);
      if (last !== undefined && last !== now) {
        const number = Number(/Words (\d+)/u.exec(world.app.texts.toMarkdown(world.app.texts.read(store.docFrom(store.version(last)!.state))))![1]);
        world.app.agents.restore(last, 'owner');
        store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: `Title ${number}` }, at: new Date().toISOString() }, 'owner');
      }
    } else if (op === 'arrive-first' || op === 'arrive-last') {
      const gate = op === 'arrive-first' ? world.gates.shift() : world.gates.pop();
      gate?.();
      // Until it has been put by.
      if (gate) await new Promise<void>((resolve) => { setImmediate(resolve); });
    } else if (op === 'refuse') {
      world.ears.shift()?.();
    }
    return null;
  };

  return host<World, Act, null, Seen>({
    open,
    act,
    observe: async (world) => {
      const { releases, store } = world;
      return {
        out: Object.fromEntries(IDS.map((id) => {
          const post = releases.publishedAs(id, MAIN);
          const text = post?.texts.en;
          return [id, text ? { title: text.title.replace('Title ', ''), words: /Words (\d+)/u.exec(text.markdown)![1]!, release: post!.release } : null];
        })),
        listed: releases.published(MAIN).map(({ id }) => id),
        live: Object.fromEntries(IDS.map((id) => [id, store.get('post', id)!.live?.release ?? null])),
        asked: Object.fromEntries(world.asked),
        waiting: world.gates.length,
        releases: store.list('release').map(({ id, post, state }) => ({ id, post, state, wasReplaced: world.replaced.has(id) })),
      };
    },
    close: async (world) => {
      world.releases.stop();
      await world.server.stop(true);
      rmSync(world.folder, { recursive: true, force: true });
    },
  });
}

/** What has to hold, by the name it is found under. */
export const RULES = {
  'readers-have-one-whole-version': ({ out }: Seen) => Object.values(out).every((post) => !post || post.title === post.words),
  'no-post-is-there-twice': ({ listed }: Seen) => new Set(listed).size === listed.length,
  'the-post-says-what-readers-have': ({ out, live }: Seen) => IDS.every((id) => (out[id]?.release ?? null) === live[id]),
  'one-at-a-time-is-on-its-way': ({ releases }: Seen) => IDS.every((id) => releases.filter((one) => one.post === id && one.state === 'sent').length <= 1),
  'taken-back-stays-back': ({ out, asked, waiting }: Seen) => waiting > 0 || IDS.every((id) => asked[id] !== null || !out[id]),
  'readers-have-what-was-sent-last': ({ out, asked, waiting }: Seen) => waiting > 0 || IDS.every((id) => !asked[id] || out[id]?.words === asked[id]),
  'what-was-replaced-stays-replaced': ({ releases }: Seen) => releases.every((one) => !one.wasReplaced || one.state === 'replaced'),
};

export interface Journey extends Setting {
  ops: Op[];
  rules: (keyof typeof RULES)[];
  posts?: number;
}

export function journey(name: string, { ops, rules, posts = 2, ...setting }: Journey) {
  const one = desk(setting);
  const choices: Choice<Act>[] = ops.flatMap((op) => (op.startsWith('arrive') || op === 'refuse' ? [choice<Act>({ op }, posts)] : IDS.slice(0, posts).map((id) => choice<Act>({ op, id }))));
  return test<Act, Record<string, never>, { desk: typeof one }>({
    id: name,
    maxSteps: 8,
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
