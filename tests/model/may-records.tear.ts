// Two who write on one post's title and tags, each from what they last had before
// them, through the server's own `apply`. A change is sent late, twice, or after
// the other one's, and nobody's tag or word goes unsaid.
//
// Bounds: two writers, one post, up to eight steps, three of them at once. A word
// is put at the end of the title, so two such always meet in one spot.
// Not here: lists of things with fields of their own, which
// packages/merge/tests/vanish.test.ts is about, a change that its writer went on
// with (`from` in a `Tx`), fields too long to be merged, and the texts.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import type { Tx } from '#core/shared/protocol.ts';

type Who = 'ann' | 'ben';
type Act = { op: 'look' | 'tag' | 'untag' | 'word' | 'again'; who: Who };
interface Seen { title: string; tags: string[]; aside: string[]; added: string[]; taken: string[]; words: string[] }

const WHO: Who[] = ['ann', 'ben'];
/** Both may put in the same one. */
const TAGS = ['tag-aa', 'tag-bb', 'tag-cc'];
/** In three scripts, one of them beyond what one code unit holds. */
const WORDS = ['soup', 'noodles', '汤', '面', '𠮷', '🙂'];
const POST = 'post-one';

interface Have { title: string; tags: string[] }

async function open() {
  const folder = mkdtempSync(join(tmpdir(), 'records-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db: openDatabase(':memory:'), dist: folder });
  let number = 0;
  const send = (tx: Pick<Tx, 'model' | 'record' | 'op' | 'set' | 'was'>, by = 'owner') => {
    const whole: Tx = { ...tx, id: `change-${1000 + (number += 1)}`, at: new Date().toISOString() };
    const done = app.store.apply(whole, by);
    if ('refused' in done) throw new Error(`refused: ${done.refused}`);
    return whole;
  };
  for (const id of TAGS) send({ model: 'tag', record: id, op: 'create', set: { name: id, slug: id } });
  send({ model: 'post', record: POST, op: 'create', set: { title: 'Dinner', tags: [TAGS[0]!], lang: 'en' } });
  const post = () => app.store.get('post', POST)!;
  const look = (): Have => ({ title: post().title, tags: [...post().tags] });
  return {
    folder, server, app, send, post, look,
    has: Object.fromEntries(WHO.map((who) => [who, look()])) as Record<Who, Have>,
    last: {} as Partial<Record<Who, Tx>>,
    added: new Set<string>(), taken: new Set<string>(), words: [] as string[],
  };
}
type World = Awaited<ReturnType<typeof open>>;

const desk = host<World, Act, null, Seen>({
  open,
  act: (world, { op, who }) => {
    const have = world.has[who];
    const change = (set: Partial<Have>) => {
      const was = Object.fromEntries(Object.keys(set).map((key) => [key, have[key as keyof Have]]));
      world.last[who] = world.send({ model: 'post', record: POST, op: 'update', set, was }, 'owner');
      // What they have now is their own, without what they have not heard of.
      Object.assign(have, set);
    };
    if (op === 'look') world.has[who] = world.look();
    else if (op === 'again') {
      const last = world.last[who];
      if (last && 'refused' in world.app.store.apply(last)) throw new Error('refused the second time');
    } else if (op === 'tag') {
      const next = TAGS.find((tag) => !have.tags.includes(tag));
      if (!next) return null;
      world.added.add(next);
      change({ tags: [...have.tags, next] });
    } else if (op === 'untag') {
      const last = have.tags.at(-1);
      if (!last) return null;
      world.taken.add(last);
      change({ tags: have.tags.slice(0, -1) });
    } else {
      const word = WORDS[world.words.length];
      if (!word) return null;
      world.words.push(word);
      change({ title: `${have.title} ${word}` });
    }
    return null;
  },
  observe: async (world) => ({
    title: world.post().title,
    tags: [...world.post().tags],
    aside: world.app.store.list('remark').flatMap(({ wish }) => wish?.words ?? []),
    added: [...world.added],
    taken: [...world.taken],
    words: [...world.words],
  }),
  close: async (world) => {
    await world.server.stop(true);
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'may-records',
  maxSteps: 8,
  concurrency: 3,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => WHO.flatMap((who) => [
    choice<Act>({ op: 'word', who }, 2), choice<Act>({ op: 'tag', who }, 2), choice<Act>({ op: 'untag', who }), choice<Act>({ op: 'look', who }), choice<Act>({ op: 'again', who }),
  ]),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    const { title, tags, aside, added, taken, words } = world.snapshots.desk;
    assert(new Set(tags).size === tags.length, 'no-tag-twice', tags.join(' '));
    for (const tag of added) if (!taken.includes(tag)) assert(tags.includes(tag), 'nobodys-tag-is-lost', `${tag}: ${tags.join(' ')}`);
    for (const word of words) assert(title.includes(word) || aside.some((said) => said.includes(word)), 'no-word-goes-unsaid', `${word}: "${title}" ${JSON.stringify(aside)}`);
    assert(title.startsWith('Dinner'), 'what-was-there-stays', title);
    for (const word of words) assert(title.split(word).length <= 2, 'no-word-twice', title);
  },
});
