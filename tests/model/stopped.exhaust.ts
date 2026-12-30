// What is done whole or not at all, on the code itself and a database of its own:
// each piece of work is done once for every write it makes, and stopped at that
// write, as by a full disk. An upgrade is stopped by the database itself. Then:
// what was undone is not shown as if it were there, a text that was read for its
// words is found by them and by its links, a copy to start from is the old one or the new one, a person is removed or is not, a key
// is not sent to an address it was not given for, what went out is all there, and a page is remembered
// with the others or none. Also what a line is told when what came in with it
// could not all be put by: nothing that did not hold, and all that did, once.
//
// Bounds: one stop in each go, at every write; two posts, one person, one page a
// post; lines that say three things, one of them bad, in every order.
// Not here: a stop between two pieces of work, such as between a commit to a
// repository and remembering it. A machine that dies, which SQLite sees to.

import { Database as Sqlite } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp, NO_PAGES } from '#core/server/app.ts';
import { configFrom } from '#core/server/config.ts';
import type { Database } from '#core/server/db.ts';
import { moveIn } from '#core/server/home.ts';
import { Folder, openDatabase, sockets } from '#core/server/machine.ts';
import { Models } from '#core/server/model.ts';
import { contentOf, inPieces, PIECE } from '#core/server/out.ts';
import { Outlets } from '#core/server/outlets.ts';
import { Packed, packedIn } from '#core/server/packed.ts';
import { PROFILES } from '#core/server/pages.ts';
import { Speech } from '#core/server/speech/index.ts';

const HOME = 'https://ink.example';
const folder = mkdtempSync(join(tmpdir(), 'stopped-'));
const broke = new Map<string, string>();
let stops = 0;

/** Makes the write after so many of them fail. */
function fuse(db: Database) {
  const query = db.query.bind(db);
  const at = { left: Infinity, blew: false };
  const lit = <T>(work: () => T): T => {
    if (at.left-- === 0) { at.blew = true; throw new Error('The disk is full'); }
    return work();
  };
  (db as { query: unknown }).query = (sql: string) => {
    const made = query(sql);
    if (!/^\s*(?:INSERT|UPDATE|DELETE)\b/iu.test(sql)) return made;
    return { all: (...given: unknown[]) => lit(() => made.all(...given)), get: (...given: unknown[]) => lit(() => made.get(...given)), run: (...given: unknown[]) => lit(() => made.run(...given)) };
  };
  return at;
}

interface World { db: Database; work(): unknown; look(): string[] | Promise<string[]> }

/** Stops `work` at its first write, at its second, and so on, until it gets through. */
async function everyStop(what: string, open: () => World | Promise<World>): Promise<void> {
  for (let n = 0; ; n += 1) {
    const world = await open();
    const lit = fuse(world.db);
    lit.left = n;
    try { await world.work(); } catch (error) { if (!lit.blew) throw error; }
    lit.left = Infinity;
    for (const rule of await world.look()) if (!broke.has(rule)) broke.set(rule, `${what}, stopped at write ${n + 1}`);
    if (!lit.blew) { if (!n) throw new Error(`${what} writes nothing`); return; }
    stops += 1;
  }
}

function library() {
  const db = openDatabase(':memory:');
  const app = createApp(configFrom({}, { ORIGIN: HOME }), { db, ground: new Folder(join(folder, 'media')), pages: NO_PAGES });
  const post = (id: string, markdown: string) => {
    app.store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: 'Rain', slug: id, lang: 'en' }, at: new Date().toISOString() });
    const doc = app.store.doc(id);
    app.store.write(id, app.texts.difference(doc, app.texts.fromMarkdown(markdown, app.texts.read(doc)))!, 'owner');
    doc.destroy();
  };
  return { db, app, post };
}

await everyStop('a tag is made', () => {
  const { db, app } = library();
  app.store.list('tag');
  return {
    db,
    work: () => app.store.add('tag', 'tag-rain', { name: 'Rain', slug: 'rain' }),
    look: () => {
      const there = db.query("SELECT 1 FROM records WHERE id = 'tag-rain'").get() !== null;
      return app.store.has('tag', 'tag-rain') === there ? [] : ['what-was-undone-is-still-shown'];
    },
  };
});

await everyStop('texts are read for their words', () => {
  const { db, app, post } = library();
  post('post-aaaa', `Rain, and [this](${HOME}/p/post-bbbb).`);
  post('post-bbbb', 'More rain.');
  return {
    db,
    work: () => app.words.holding('rain'),
    look: () => {
      const rules = [];
      if (app.words.holding('rain').size !== 2) rules.push('a-word-is-not-found');
      const { known, unread } = app.words.leadingTo('post-bbbb');
      if (![...known, ...unread].includes('post-aaaa')) rules.push('a-link-is-lost');
      return rules;
    },
  };
});

await everyStop('what is read at each start is put by', () => {
  const db = Object.assign(openDatabase(':memory:'), { counted: true });
  const [before, after] = [['old'], ['new', 'x'.repeat(5_000_000)]];
  packedIn(db).put('words', 1, before);
  /** What whoever looks finds, both the one that was stopped and one that starts anew. */
  const whole = (packed: Packed, wanted: unknown[]) => { try { const was = JSON.stringify(packed.get('words')?.it); return wanted.some((one) => JSON.stringify(one) === was); } catch { return false; } };
  return {
    db,
    work: () => packedIn(db).put('words', 2, after),
    look: () => ([packedIn(db), new Packed(db)].every((packed) => whole(packed, [before, after])) ? [] : ['what-is-put-by-is-half-there']),
  };
});

await everyStop('a person is removed', () => {
  const { db, app } = library();
  const { id } = app.people.invite('ada@example.com', { may: 'write' }) as { id: string };
  app.people.linkFor(id);
  db.query('INSERT INTO sessions (hash, expires_at, person) VALUES (?, ?, ?)').run('s', 9e15, id);
  db.query("INSERT INTO passkeys (id, public_key, counter, transports, created_at, person) VALUES ('k', x'00', 0, '[]', '', ?)").run(id);
  db.query("INSERT INTO ways (id, person, kind, name, url, secret) VALUES ('w', ?, 'hook', '', '', '')").run(id);
  db.query("INSERT INTO reminded (person, zone, tongue) VALUES (?, '', '')").run(id);
  db.query("INSERT INTO knocks (id, place, who, name, avatar, at, person) VALUES ('n', 'p', 'g', '', '', '', ?)").run(id);
  const ways = () => ['sessions', 'links', 'passkeys', 'ways', 'reminded', 'knocks'].filter((table) => db.query(`SELECT 1 FROM ${table} WHERE person = ?`).get(id) !== null).length;
  return {
    db,
    work: () => app.people.remove(id),
    look: () => {
      if (app.people.member(id)) return ways() === 6 ? [] : ['a-removal-is-half-done'];
      return ways() ? ['whoever-was-removed-has-a-way-in'] : [];
    },
  };
});

/** A key was given for the first address. Another is chosen. */
const ONE = 'https://one.example/v1';
const TWO = 'https://two.example/v1';
const sent = (address: string, table: string, db: Database): string[] => (address === TWO && db.query(`SELECT 1 FROM ${table} WHERE maker = 'custom'`).get() ? ['a-key-is-sent-to-another-place'] : []);

await everyStop('another model is chosen', async () => {
  const { db } = library();
  const models = new Models(db, { mayAsk: async () => true, ask: null } as never);
  await models.choose({ maker: 'custom', address: ONE, models: { custom: 'm' } });
  models.setKey('custom', 'secret');
  return { db, work: () => models.choose({ address: TWO }), look: () => sent(models.choice.address, 'model_keys', db) };
});

await everyStop('another voice is chosen', async () => {
  const { db, app } = library();
  const speech = new Speech(db, app.store, app.texts, app.files, { speech: { mayAsk: async () => true } } as never);
  await speech.choose({ maker: 'custom', address: ONE }, true);
  speech.setKey('custom', 'secret');
  return { db, work: () => speech.choose({ address: TWO }, true), look: () => sent(speech.choice.address, 'speech_keys', db) };
});

await everyStop('Inkstone moves to another address', () => {
  const { db, app } = library();
  const next = 'https://new.example';
  moveIn(app.store, HOME);
  const out = (origin: string) => JSON.stringify({ url: `${origin}/read/long`, texts: {}, words: 'x'.repeat(PIECE) });
  db.query("INSERT INTO published (post, release, slug, content, at) VALUES ('long', 'r', 'long', ?, '')").run(inPieces(db, 'long', out(HOME)));
  const read = () => contentOf(db, 'long', db.query<{ content: string }, []>('SELECT content FROM published').get()!.content);
  return {
    db,
    work: () => moveIn(app.store, next),
    look: () => {
      if (read() !== out(HOME) && read() !== out(next)) return ['what-went-out-is-lost'];
      moveIn(app.store, next);
      return read() === out(next) ? [] : ['an-old-address-stays'];
    },
  };
});

// A repository that takes whatever it is given.
const lies = new Set<string>();
globalThis.fetch = (async (url: string, init: { method: string; body?: string }) => {
  if (url.includes('/branches/')) return Response.json({ commit: { id: '1' } });
  if (init.method === 'POST') for (const { path } of (JSON.parse(init.body!) as { files: { path: string }[] }).files) lies.add(path);
  return init.method === 'POST' ? Response.json({}, { status: 201 }) : new Response('{}', { status: 404 });
}) as never;

await everyStop('pages are sent to a repository', () => {
  const db = openDatabase(':memory:');
  for (const id of ['aaaa', 'bbbb']) {
    const content = { id, slug: id, release: 'r', visibility: 'public', tags: [], authors: [], titles: {}, lang: 'en', publishedAt: '2026-01-01', updatedAt: '2026-01-01', shareImage: '', comments: 'closed', texts: { en: { title: id, excerpt: '', seo: { description: '' }, words: 1, markdown: 'x', html: '<p>x</p>' } } };
    db.query("INSERT INTO published (post, space, release, slug, content, at) VALUES (?, 'blog', 'r', ?, ?, '')").run(id, id, JSON.stringify(content));
  }
  const outlet = { host: 'gitea', api: 'http://git.test', key: 'k', name: 'a/b', branch: 'main', web: '', generator: 'hugo', place: PROFILES.hugo.place, front: PROFILES.hugo.front };
  const outlets = new Outlets(
    { db, settings: { languages: ['en'] }, get: () => ({}) } as never, { outlet: () => outlet } as never,
    { whole: (text: { markdown: string; html: string }) => ({ styles: {}, parts: [text] }) } as never, (<T>(one: T) => one) as never,
    { give: <T>(one: T) => one } as never, {} as never,
  );
  return {
    db,
    work: async () => { if (await outlets.send('blog', ['aaaa', 'bbbb'], 'Out')) throw new Error('not sent'); },
    look: () => {
      const known = db.query('SELECT 1 FROM filed').all().length;
      return known === 0 || known === 2 ? [] : ['half-of-the-pages-are-remembered'];
    },
  };
}).catch((error: unknown) => { if ((error as Error).message !== 'not sent') throw error; });

// An older library, which the database will not let through to the end.
{
  const path = join(folder, 'old.db');
  const old = new Sqlite(path, { create: true });
  old.exec("CREATE TABLE about (id TEXT NOT NULL) STRICT; INSERT INTO about VALUES ('old'); CREATE TRIGGER full BEFORE UPDATE ON about BEGIN SELECT RAISE(ABORT, 'full'); END;");
  const made = () => JSON.stringify(old.query('SELECT name, sql FROM sqlite_master ORDER BY name').all());
  const before = made();
  let opened = true;
  try { openDatabase(path).close(); } catch { opened = false; }
  if (opened) throw new Error('The upgrade was not stopped');
  if (made() !== before) broke.set('an-upgrade-is-half-done', 'stopped at its last write');
  stops += 1;
  old.close();
}

// Lines, and a library that puts by all of what comes in together, or none of it.
const WORDS = ['one', 'two', 'bad'];
const orders = WORDS.flatMap((a) => WORDS.filter((b) => b !== a).map((b) => [a, b, ...WORDS.filter((c) => c !== a && c !== b)]));
for (const order of orders) {
  const held: string[] = [];
  const told: string[] = [];
  let together: string[] | null = null;
  let send: (word: string) => void;
  const to = {
    lines: new Set<{ send(word: string): void }>(),
    leave: () => undefined,
    hear: (_: unknown, message: string) => {
      if (together) together.push(message); else if (message !== 'bad') held.push(message);
      if (together || message !== 'bad') send(message);
    },
    together: (work: () => void) => {
      together = [];
      work();
      const ok = !together.includes('bad');
      if (ok) held.push(...together);
      together = null;
      return ok;
    },
  };
  const socket = { data: { to, session: 's' }, readyState: WebSocket.OPEN, cork: (work: () => unknown) => work(), send: (word: string) => told.push(word), close: () => undefined, terminate: () => undefined } as never;
  void sockets.open!(socket);
  send = (word) => (socket as { data: { line: { send(word: string): void } } }).data.line.send(word);
  for (const word of order) void sockets.message!(socket, word);
  await new Promise((done) => { setTimeout(done, 5); });
  const where = `lines that say ${order.join(', ')}`;
  if (told.some((word) => !held.includes(word))) broke.set('said-of-what-did-not-hold', where);
  if (held.some((word) => told.filter((one) => one === word).length !== 1)) broke.set('not-said-once', where);
}

rmSync(folder, { recursive: true, force: true });
console.log(`${stops} stops and ${orders.length} orders; ${broke.size} rules broken`);
for (const [rule, where] of broke) console.log(`${rule}: ${where}`);
process.exit(broke.size ? 1 : 0);
