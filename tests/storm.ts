// Everything goes wrong at once, over and over: lines drop, tabs are killed,
// the server stops in the middle, and people write, split and delete all the
// while. At the end every word has to be somewhere it can be found again: in
// the text, in the margin or among its versions, unless somebody who saw it
// deleted it or wrote over it. The same goes for the words of a title, which
// are in the title, once, or in the margin, and for tags.
//
// No two storms are alike: how many write, on what kind of line, how fast, and
// what goes wrong most often is thrown anew for each.

import * as Y from 'yjs';

import { changeIn } from '#merge/yjs.ts';
import { Browser, joinUp, line, Place, plain, state, swap, turn, until, words, write, type Tab } from './fakes.ts';

/** The same storm for the same seed, as far as the timing allows. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

/** What kind of storm it is. */
export function weather(seed: number) {
  // Thrown a few times first: seeds that lie side by side begin with much the same number.
  const roll = dice(seed + 60607);
  for (let warm = 0; warm < 5; warm += 1) roll();
  const between = (least: number, most: number) => least + roll() * (most - least);
  const often = (chance: number, least: number, most: number) => (roll() < chance ? between(least, most) : 0);
  return {
    steps: Math.round(between(200, 320)),
    /** Devices at the beginning, and the most there may be. */
    devices: Math.round(between(2, 5)),
    tabs: Math.round(between(1, 4)),
    /** All in one text, or each somewhere else. */
    news: between(0.005, 0.06),
    drops: between(0.02, 0.14),
    /** How soon a line that is down comes up again. */
    returns: between(0.04, 0.16),
    cuts: between(0.01, 0.08),
    kills: between(0.01, 0.08),
    stops: often(0.7, 0.01, 0.05),
    deletes: between(0.02, 0.1),
    /** A post is deleted, or all that were come back. */
    thrown: often(0.8, 0.01, 0.07),
    /** Somebody leaves in the middle of a word. */
    hurries: often(0.8, 0.02, 0.2),
    /** Lines are made into headings or joined to the one above. */
    reshapes: often(0.7, 0.02, 0.12),
    /** An agent, or whoever else needs no browser, writes and takes out on the server itself. */
    agents: often(0.6, 0.02, 0.12),
    /** For how long at most a word is on its way, in ms. */
    lag: often(0.5, 5, 120),
    /** How long one waits between two steps at most, in ms. */
    pause: between(5, 80),
  };
}

export async function storm(seed: number, sky = weather(seed)): Promise<{ words: number; deleted: number; versions: number; restarts: number; beside: number; aside: number; thrown: number; trusted: number }> {
  const random = dice(seed);
  const pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)]!;
  const place = await new Place().start();
  /** Its own for each line. */
  const slow = dice(seed + 5151);
  const device = () => {
    const made = new Browser(place, undefined, true);
    const most = slow() * sky.lag;
    if (most > 1) made.lag = () => slow() * most;
    return made;
  };
  const browsers = Array.from({ length: sky.devices }, device);
  for (const browser of browsers) await browser.open();
  const first = [...browsers[0]!.tabs][0]!;
  const posts = [first.sync.createPost({ title: 'A' })];
  write(await first.text(posts[0]!), 'start');
  await until(() => browsers.every((browser) => [...browser.tabs].every(({ sync }) => sync.posts.length === 1)), 'the first post');

  const written = new Map<string, string>();
  const deleted = new Set<string>();
  const homes = new Map(posts.map((post) => [post, null as Browser | null]));
  const inTitle = new Set<string>();
  const tags = new Map<string, 'on' | 'off'>();
  let count = 0;
  let restarts = 0;
  let thrown = 0;
  const late: Tab[] = [];
  /** Its own, so that all else is as it was before anything was thrown out. */
  const fate = dice(seed + 7777);
  /** Whether a text is written in where somebody looks at it, or by a tab that shows another. */
  const eyes = dice(seed + 4242);
  /** When somebody leaves in the middle of a word, faster than the disk. */
  const leaves = dice(seed + 9191);
  /** When somebody comes with a new device. */
  const comers = dice(seed + 1313);
  /** Who makes one kind of block into another, and what is done on the server itself. */
  const others = dice(seed + 3737);
  const word_ = (post: string) => {
    // All as long as each other, so that none is found inside another.
    const word = `w${String(count += 1).padStart(3, '0')}`;
    written.set(word, post);
    return word;
  };
  const goes = (word: string, how: string) => { deleted.add(word); if (process.env.SAY) console.log(how, word); };
  try {
    for (let step = 0; step < sky.steps; step += 1) {
      const browser = pick(browsers);
      if (!browser.tabs.size) await browser.open();
      const tab: Tab = pick([...browser.tabs]);
      const known = [...homes].filter(([post, home]) => (!home || home === browser) && tab.sync.posts.some(({ id }) => id === post)).map(([post]) => post);
      const roll = random();
      // Whatever is over is for writing.
      const [drops, returns, cuts, kills, opens, stops, news, deletes] = [sky.drops, sky.returns, sky.cuts, sky.kills, 0.03, sky.stops, sky.news, sky.deletes].map((_, at, all) => 1 - all.slice(0, at + 1).reduce((sum, one) => sum + one, 0)) as [number, number, number, number, number, number, number, number];
      if (roll < deletes && known.length) {
        const post = pick(known);
        const doc = await tab.text(post, eyes() < 0.6);
        const fragment = doc.getXmlFragment('default');
        const word = word_(post);
        const hurries = leaves() < sky.hurries;
        if (hurries) tab.slow();
        const how = random();
        const at = Math.floor(random() * fragment.length);
        const over = how < 0.55 && fragment.length ? [...plain(line(doc, at)).matchAll(/w\d+(?: +w\d+)?/gu)] : [];
        if (how < 0.25 || !fragment.length) write(doc, ` ${word} `);
        else if (over.length) {
          // Another word for one or two that are there.
          const was = pick(over);
          for (const gone of was[0].match(/w\d+/gu)!) goes(gone, `USER WRITES ${word} OVER`);
          swap(was[0], word, at)(doc);
        } else {
          const text = line(doc, at);
          const place_ = Math.floor(random() * (text.length + 1));
          // Between words, not in the middle of another.
          const cut = text.toString().indexOf(' ', place_);
          text.insert(cut < 0 ? text.length : cut, ` ${word} `);
          // Enter in the middle: the rest of the line goes into a new paragraph, as an editor does it.
          if (how > 0.8 && text.length > 8) {
            const half = text.toString().indexOf(' ', Math.floor(text.length / 2));
            if (half > 0) doc.transact(() => {
              const rest = text.toString().slice(half);
              text.delete(half, text.length - half);
              const paragraph = new Y.XmlElement('paragraph');
              paragraph.insert(0, [new Y.XmlText(rest)]);
              fragment.insert(at + 1, [paragraph]);
            });
          }
        }
        if (hurries) { tab.leave(); if (!browser.tabs.size) await browser.open(); }
      } else if (roll < news && known.length) {
        const doc = await tab.text(pick(known), eyes() < 0.6);
        const fragment = doc.getXmlFragment('default');
        if (fragment.length > 1) {
          const at = Math.floor(random() * fragment.length);
          for (const word of line(doc, at).toString().match(/w\d+/gu) ?? []) goes(word, 'USER DELETES');
          fragment.delete(at, 1);
        }
      } else if (roll < stops) {
        const post = tab.sync.createPost({ title: `P${step}` });
        homes.set(post, browser);
      } else if (roll < opens) { if (place.up) { place.stop(); restarts += 1; } else await place.start(); }
      else if (roll < kills) { if (browser.tabs.size < sky.tabs) await browser.open(); }
      else if (roll < cuts) { tab.kill(); if (!browser.tabs.size) await browser.open(); }
      else if (roll < returns) tab.cut();
      else if (roll < drops) browser.goOnline();
      else browser.goOffline();
      // Without anybody who stops it, it still has to come up again.
      if (!place.up && others() < 0.06) await place.start();
      if (others() < sky.reshapes && browser.tabs.size) {
        const [by] = browser.tabs;
        const there = [...homes].filter(([post, home]) => (!home || home === browser) && by!.sync.posts.some(({ id }) => id === post));
        if (there.length) {
          const doc = await by!.text(there[Math.floor(others() * there.length)]![0]);
          const { length } = doc.getXmlFragment('default');
          const at = Math.floor(others() * length);
          if (at > 0 && others() < 0.4) joinUp(at)(doc);
          else if (length) turn(others() < 0.5 ? 'heading' : 'paragraph', at)(doc);
        }
      }
      if (place.up && others() < sky.agents) {
        const there = [...homes.keys()].filter((post) => place.store.get('post', post));
        if (there.length) {
          const post = there[Math.floor(others() * there.length)]!;
          const doc: Y.Doc = place.store.doc(post);
          const { length } = doc.getXmlFragment('default');
          const at = Math.floor(others() * length);
          const change = changeIn(doc, () => {
            if (length > 1 && others() < 0.4) {
              for (const word of plain(line(doc, at)).match(/w\d+/gu) ?? []) goes(word, 'AGENT DELETES');
              doc.getXmlFragment('default').delete(at, 1);
            } else if (length && others() < 0.5) line(doc, at).insert(0, ` ${word_(post)} `);
            else write(doc, ` ${word_(post)} `);
          });
          if (change) place.store.write(post, change, 'agent');
        }
      }
      // The fields of the one post that everybody has.
      const [post] = posts;
      const all = browsers.flatMap((one) => [...one.tabs]);
      const by = all.length ? pick(all) : null;
      const record = by?.sync.posts.find(({ id }) => id === post);
      const how = random();
      if (record && how < 0.2 && inTitle.size < 60) {
        const word = `t${String(inTitle.size + 1).padStart(2, '0')}`;
        inTitle.add(word);
        const line = record.title.split(' ');
        line.splice(Math.floor(random() * (line.length + 1)), 0, word);
        by!.sync.update('post', post!, { title: line.join(' ') });
      } else if (record && how < 0.27 && tags.size < 25) {
        const tag = `tag-number-${tags.size + 1}`;
        tags.set(tag, 'on');
        by!.sync.update('post', post!, { tags: [...record.tags, tag] });
      } else if (record && how < 0.3 && record.tags.length) {
        const gone = pick(record.tags);
        tags.set(gone, 'off');
        by!.sync.update('post', post!, { tags: record.tags.filter((tag) => tag !== gone) });
      }
      // Whole posts are deleted, by somebody who has not heard of all that was written in them, and come back.
      const end = fate();
      if (end < sky.thrown / 2 && all.length) {
        const { sync } = all[Math.floor(fate() * all.length)]!;
        const there = sync.posts.filter(({ id }) => homes.has(id));
        if (there.length) { sync.remove('post', there[Math.floor(fate() * there.length)]!.id); thrown += 1; }
      } else if (end < sky.thrown && place.up) for (const { id } of place.store.trash()) place.store.restore(id, 'owner');
      if (comers() < 0.02 && browsers.length < sky.devices + 3) {
        const next = device();
        browsers.push(next);
        await next.open();
      }
      if (random() < 0.5) await Bun.sleep(random() * sky.pause);
    }
    if (!place.up) await place.start();
    for (const browser of browsers) browser.goOnline();
    const tabs = () => browsers.flatMap((browser) => [...browser.tabs]);
    const bodies = [...homes.keys()].filter((post) => [...written.values()].includes(post));
    // What a killed tab left is found by the sweep, which comes round less often than this.
    const nudge = setInterval(() => { for (const { sync } of tabs()) void (sync as unknown as { sweep(): Promise<void> }).sweep(); }, 150);
    const quiet = async () => {
      await until(() => tabs().every(({ sync }) => sync.status === 'synced'), 'everything to be sent', 15_000);
      await Bun.sleep(500);
      await until(() => tabs().every(({ sync }) => sync.status === 'synced'), 'everything to be sent', 15_000);
    };
    try {
      if (place.store.trash().length || thrown) await quiet();
      for (const { id } of place.store.trash()) place.store.restore(id, 'owner');
      for (const tab of tabs()) for (const body of bodies) void tab.text(body, false);
      await quiet();
    } catch (error) {
      throw new Error(`Seed ${seed}: ${String(error)}\n${state(...tabs())}`);
    } finally { clearInterval(nudge); }
    // One that comes last has all of it on its disk without opening anything.
    late.push(await device().open());
    const { sync: last } = late[0]!;
    await until(() => last.status === 'synced' && last.lacks === 0, 'the last to have it all', 15_000);
    const isOnDisk = async ({ sync }: Tab, body: string, whose: string) => {
      const [doc, now] = [new Y.Doc(), place.text(body)];
      for (const update of (await (sync as unknown as { disk: { text(body: string): Promise<{ updates: Uint8Array[] }> } }).disk.text(body)).updates) Y.applyUpdate(doc, update);
      if (words(doc) !== now) throw new Error(`Seed ${seed}: ${whose} and the server disagree about ${body}\n${words(doc)}\n${now}`);
    };
    let versions = 0;
    let aside = 0;
    const missing: string[] = [];
    for (const body of bodies) {
      const now = place.text(body);
      await isOnDisk(late[0]!, body, 'a new browser');
      for (const tab of tabs()) {
        const there = await tab.text(body, false);
        // Whoever does not look at it hears of it a moment later.
        await until(() => words(there) === now).catch(() => { throw new Error(`Seed ${seed}: a browser and the server disagree about ${body}\n${words(there)}\n${now}`); });
      }
      const kept = place.store.versions(body).map(({ id }: { id: number }) => words(place.store.docFrom(place.store.version(id).state)));
      versions += kept.length;
      const laid = place.store.list('remark').flatMap((remark: { body: string; edit: object | null; closed: string | null }) => (remark.body === body && remark.edit && !remark.closed ? [JSON.stringify(remark.edit)] : []));
      aside += laid.length;
      const all = new Set([now, ...laid, ...kept].flatMap((text: string) => text.match(/w\d+/gu) ?? []));
      for (const [word, where] of written) if (where === body && !deleted.has(word) && !all.has(word)) missing.push(`${word} in ${body.slice(0, 6)}`);
    }
    const record = place.store.get('post', posts[0]);
    const margin = place.store.list('remark').flatMap(({ wish, closed }: { wish: { words: string } | null; closed: string | null }) => (wish && !closed ? [wish.words] : []));
    const found = new Set([record.title, ...margin].flatMap((line: string) => line.split(' ')));
    missing.push(...[...inTitle].filter((word) => !found.has(word)));
    const title: string[] = record.title.split(' ');
    missing.push(...title.filter((word, at) => title.indexOf(word) < at).map((word) => `that there is one ${word}`));
    for (const [tag, is] of tags) if (record.tags.includes(tag) !== (is === 'on')) missing.push(`${tag} is not ${is}`);
    for (const { sync } of tabs()) if (sync.posts.find(({ id }) => id === posts[0])?.title !== record.title) throw new Error(`Seed ${seed}: a browser and the server disagree about the title`);
    if (missing.length) throw new Error(`Seed ${seed}: lost ${missing.join(', ')}\n${record.title}\n${margin.join('\n')}`);
    // Each that was there all along has it on its disk too, whatever it was told on coming back, and once more after that.
    let trusted = 0;
    for (const browser of browsers) for (let twice = 0; twice < 2; twice += 1) {
      for (const tab of [...browser.tabs]) tab.kill();
      const tab = await browser.open();
      await until(() => tab.sync.status === 'synced' && tab.sync.lacks === 0, 'one that comes back to have it all', 15_000);
      if (tab.told.some(({ type, whole }) => type === 'since' && whole)) trusted += 1;
      for (const body of bodies) await isOnDisk(tab, body, 'one that came back');
    }
    return { words: written.size, deleted: deleted.size, versions, restarts, beside: margin.length, aside, thrown, trusted };
  } finally {
    for (const tab of [...browsers.flatMap(({ tabs }) => [...tabs]), ...late]) tab.kill();
    place.stop();
  }
}

if (import.meta.main) {
  const [from = 1, to = 10] = process.argv.slice(2).map(Number);
  let bad = 0;
  for (let seed = from; seed <= to; seed += 1) {
    try { console.log(seed, JSON.stringify(await storm(seed))); } catch (error) { bad += 1; console.log(seed, 'FAILED', error instanceof Error ? error.message.slice(0, 3000) : error); }
  }
  process.exit(bad ? 1 : 0);
}
