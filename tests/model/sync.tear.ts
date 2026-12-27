// The client's own sync against the real server: two tabs of the owner, who
// share what their browser keeps, and somebody let in to write, in one post.
// They write and change its title while lines are cut, answers get lost, tabs
// are closed, the server stops and the one let in may only read from some
// moment on.
//
// Covers: no word of a text said to be saved is missing from the server's disk; no word stands
// twice; once all is quiet every word is found, and every tab has the text,
// the title and the posts that the server has; a right taken away stays so.
// Bounds: one post and a few more, three tabs, journeys of ten steps.
// Not here: deleting (tests/storm.ts does that), pictures, a server put back to
// an older copy, comments, a tab closed in the instant between sending a change
// and the server hearing it (line.test.ts). The clock and the network are real,
// so a replay may go another way than the journey it repeats.

import { rmSync } from 'node:fs';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';
import * as Y from 'yjs';

import { Browser, line, Place, until, words, write, type Tab } from '../fakes.ts';

type Who = 'a0' | 'a1' | 'b';
type Act =
  | { op: 'write' | 'add' | 'title' | 'post' | 'cut' | 'kill' | 'open'; who: Who }
  | { op: 'offline' | 'online'; who: Who }
  | { op: 'wait'; ms: number }
  | { op: 'restart' | 'stop' | 'start' | 'loseAnswer' | 'onlyRead' | 'quiet' };
/** What one look found wrong, by the name of the rule. */
interface Seen { wrong: [string, string][] }

/** Ports of its own for every process, below those the system gives to whoever asks: one of these could be somebody else's between two looks, and whenever the server is down for a moment. */
const PORTS = 10_000 + (process.pid % 2000) * 10;
let opened = 0;

async function open() {
  (Place as unknown as { next: number }).next = PORTS + (opened++ % 10);
  const place = await new Place().start();
  const mine = new Browser(place);
  const a0 = await mine.open();
  const space = a0.sync.createSpace({ name: 'Shared', kind: 'notes' });
  const post = a0.sync.createPost({ title: 'start', space });
  write(await a0.text(post), 'start');
  await until(() => a0.sync.status === 'synced' && place.store.get('post', post), 'the first post');
  const person = await place.invite({ may: 'write', spaces: [space] });
  const hers = new Browser(place, person);
  const a1 = await mine.open();
  const b = await hers.open();
  await until(() => [a1, b].every(({ sync }) => sync.posts.length === 1), 'the post in every tab');
  for (const tab of [a1, b]) { const doc = await tab.text(post); await until(() => words(doc) === 'start', 'its text'); }
  return {
    place, post, space, person,
    browsers: { a0: mine, a1: mine, b: hers },
    tabs: { a0, a1, b } as Record<Who, Tab | null>,
    /** Every word written, and whose it was. */
    written: new Map<string, Who>(),
    titled: new Map<string, Who>(),
    /** Written by somebody who by then might only read. */
    barred: new Set<string>(),
    onlyRead: false,
    count: 0,
  };
}
type World = Awaited<ReturnType<typeof open>>;

const next = (world: World, who: Who) => {
  const word = `w${String(world.count += 1).padStart(3, '0')}`;
  world.written.set(word, who);
  if (who === 'b' && world.onlyRead) world.barred.add(word);
  return word;
};
const count = (said: string, word: string) => said.split(word).length - 1;

/** All the server holds of the text, wherever it is. */
function held(world: World): { now: string; disk: string; anywhere: string } {
  const { store } = world.place;
  const now = world.place.text(world.post);
  const kept = store.versions(world.post).map(({ id }: { id: number }) => words(store.docFrom(store.version(id).state)));
  const beside = store.list('remark').map((remark: object) => JSON.stringify(remark));
  // Words that hang on words another tab has yet to send lie on the server's disk
  // and show once those are there.
  const disk = Buffer.from(store.body(world.post).state).toString();
  return { now, disk, anywhere: [now, ...kept, ...beside].join(' ') };
}

/** What has to hold at any moment. */
function glance(world: World): Seen {
  if (!world.place.up) return { wrong: [] };
  const wrong: Seen['wrong'] = [];
  const { now, disk, anywhere } = held(world);
  const title: string = world.place.store.get('post', world.post).title;
  for (const word of world.written.keys()) if (count(now, word) > 1) wrong.push(['no-word-stands-twice', `${word}: ${now}`]);
  for (const word of world.titled.keys()) if (count(title, word) > 1) wrong.push(['no-word-stands-twice', `${word}: ${title}`]);
  for (const word of world.barred) if (anywhere.includes(word) || title.includes(word)) wrong.push(['a-right-taken-away-stays-taken', word]);
  for (const [who, tab] of Object.entries(world.tabs) as [Who, Tab | null][]) {
    // Somebody who may only read has what was refused put by for them, and nothing waits.
    if (!tab || (who === 'b' && world.onlyRead) || tab.sync.safety !== 'saved') continue;
    for (const [word, by] of world.written) if (by === who && !anywhere.includes(word) && !disk.includes(word)) wrong.push(['saved-means-saved', `${who} ${word}: ${now}`]);
  }
  return { wrong };
}

/** Everybody comes back, and it is waited until nothing moves any more. */
async function quiet(world: World): Promise<Seen> {
  if (!world.place.up) await world.place.start();
  for (const who of ['a0', 'a1', 'b'] as const) world.tabs[who] ??= await world.browsers[who].open();
  for (const browser of new Set(Object.values(world.browsers))) browser.goOnline();
  const tabs = () => Object.values(world.tabs) as Tab[];
  // What a closed tab left is found by the sweep, which comes round less often than this.
  const nudge = setInterval(() => { for (const { sync } of tabs()) void (sync as unknown as { sweep(): Promise<void> }).sweep(); }, 100);
  let wrong: Seen['wrong'] = [];
  const look = async () => {
    wrong = [];
    const { now, anywhere } = held(world);
    const record = world.place.store.get('post', world.post);
    const margin = world.place.store.list('remark').map((remark: { wish?: { words: string } }) => remark.wish?.words ?? '').join(' ');
    // Words of somebody who may no longer write are put by in their own browser.
    const aside = (await world.tabs.b!.sync.shutTexts()).map(({ doc }) => words(doc)).join(' ');
    for (const [word, who] of world.written) {
      if (!anywhere.includes(word) && !(who === 'b' && world.onlyRead && aside.includes(word))) wrong.push(['nothing-is-lost', `${word} of ${who}: ${now}`]);
    }
    // A title that was refused is said so to whoever typed it, and not kept.
    for (const [word, who] of world.titled) if (!`${record.title} ${margin}`.includes(word) && !(who === 'b' && world.onlyRead)) wrong.push(['nothing-is-lost', `${word} of the title: ${record.title}`]);
    for (const tab of tabs()) {
      if (tab === world.tabs.b && world.onlyRead) continue;
      const there = words(await tab.text(world.post));
      if (there !== now) wrong.push(['all-sides-agree', `${there} / ${now}`]);
      const posts = tab.sync.posts.map(({ id, title }) => `${id} ${title}`).sort().join();
      const all = world.place.store.list('post').map(({ id, title }: { id: string; title: string }) => `${id} ${title}`).sort().join();
      if (posts !== all) wrong.push(['all-sides-agree', `${posts} / ${all}`]);
      if (tab.sync.status !== 'synced') wrong.push(['all-gets-sent', `${tab.sync.status} ${tab.sync.safety}`]);
    }
  };
  try {
    const end = Date.now() + 2500;
    // Twice with a while between: an answer may still be on its way.
    for (let good = 0; good < 2 && Date.now() < end;) {
      await look();
      good = wrong.length ? 0 : good + 1;
      await Bun.sleep(good ? 150 : 20);
    }
  } finally { clearInterval(nudge); }
  return { wrong: wrong.length ? wrong : glance(world).wrong };
}

const desk = host<World, Act, Seen | null, Seen>({
  open,
  act: async (world, act) => {
    const { op } = act;
    if (op === 'wait') await Bun.sleep(act.ms);
    else if (op === 'quiet') return quiet(world);
    else if (op === 'restart') { if (world.place.up) { world.place.stop(); await world.place.start(); } }
    else if (op === 'stop') { if (world.place.up) world.place.stop(); }
    else if (op === 'start') { if (!world.place.up) await world.place.start(); }
    else if (op === 'onlyRead') {
      if (world.place.up && !world.onlyRead) {
        await world.person.allow({ may: 'read', without: [], spaces: [world.space] });
        world.onlyRead = true;
      }
    } else if (op === 'loseAnswer') {
      if (!world.place.up) return null;
      // The server takes the next change, and every line is cut before it can say so.
      const store = world.place.store as Record<'apply' | 'write', (...given: unknown[]) => unknown>;
      for (const name of ['apply', 'write'] as const) {
        const real = store.constructor.prototype[name] as (...given: unknown[]) => unknown;
        store[name] = function once(...given: unknown[]) {
          delete (store as Partial<typeof store>).apply;
          delete (store as Partial<typeof store>).write;
          const done = real.apply(this, given);
          for (const tab of Object.values(world.tabs)) tab?.cut();
          return done;
        };
      }
    } else if ('who' in act) {
      const { who } = act;
      const tab = world.tabs[who];
      if (op === 'open') world.tabs[who] ??= await world.browsers[who].open();
      else if (op === 'offline') world.browsers[who].goOffline();
      else if (op === 'online') world.browsers[who].goOnline();
      else if (!tab) return null;
      else if (op === 'cut') tab.cut();
      else if (op === 'kill') { tab.kill(); world.tabs[who] = null; }
      else if (op === 'post') { if (who !== 'b') tab.sync.createPost({ title: 'more', space: world.space }); }
      else if (op === 'title') {
        const record = tab.sync.posts.find((post) => post.id === world.post);
        if (record) {
          const word = `t${String(world.count += 1).padStart(3, '0')}`;
          if (who !== 'b' || !world.onlyRead) world.titled.set(word, who);
          else world.barred.add(word);
          tab.sync.update('post', world.post, { title: `${record.title} ${word}` });
        }
      } else {
        const doc = await tab.text(world.post);
        const first = doc.getXmlFragment('default').length ? line(doc, 0) : null;
        // At the end of the first line, where others write too, or a line of its own.
        if (op === 'add' && first instanceof Y.XmlText) first.insert(first.length, ` ${next(world, who)}`);
        else write(doc, next(world, who));
      }
    }
    return null;
  },
  observe: async (world) => glance(world),
  close: async (world) => {
    for (const tab of Object.values(world.tabs)) tab?.kill();
    world.place.stop();
    rmSync(world.place.folder, { recursive: true, force: true });
  },
});

const STEPS = 10;
const who = (op: Extract<Act, { who: Who }>['op'], weight = 1, of: Who[] = ['a0', 'a1', 'b']) => of.map((one) => choice<Act>({ op, who: one }, weight));
const found = (seen: Seen) => { for (const [rule, said] of seen.wrong) assert(false, rule, said); };

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'sync',
  maxSteps: STEPS,
  hosts: { desk },
  state: () => ({}),
  // Every journey ends with everybody back.
  choices: (w): Choice<Act>[] => (w.step >= STEPS - 1 ? [choice<Act>({ op: 'quiet' })] : [
    ...who('write', 4), ...who('add', 2), ...who('title'), ...who('post', 1, ['a0', 'a1']),
    ...who('cut'), ...who('kill', 1, ['a0', 'a1']), ...who('open', 1, ['a0', 'a1']), ...who('offline', 1, ['a0', 'b']), ...who('online', 1, ['a0', 'b']),
    choice<Act>({ op: 'wait', ms: 20 }, 3), choice<Act>({ op: 'wait', ms: 150 }, 3), choice<Act>({ op: 'wait', ms: 350 }, 3),
    choice<Act>({ op: 'restart' }, 2), choice<Act>({ op: 'stop' }), choice<Act>({ op: 'start' }, 2),
    choice<Act>({ op: 'loseAnswer' }, 4), choice<Act>({ op: 'onlyRead' }, 2), choice<Act>({ op: 'quiet' }),
  ]),
  act: (world, act) => { world.hosts.desk.send(act); },
  reply: (_, __, reply) => { if (reply) found(reply as Seen); },
  check: (world) => { found(world.snapshots.desk); },
});
