// What takes the room: which files each post names, and which ones nobody does.
// A file is only called unused when it is in no text, no version, nothing that
// was deleted and can come back, nothing readers have, and in no widget.

import * as Y from 'yjs';

import { postOfBody, type Post } from '../shared/model.ts';
import type { PostUse, Sum, Use } from '../shared/usage.ts';
import { kindOf, type FileRow, type Files } from './files.ts';
import type { Store } from './store.ts';
import { contentOf } from './out.ts';

/** The name of a file without its ending: among the bytes of a text nothing says where that ends. */
const NAME = /[a-f0-9]{32}(?=\.)/gu;
const stem = (name: string) => name.slice(0, 32);
const CODE = /\.(?:jsx|html|js)$/u;
const namesIn = (text: string): string[] => text.match(NAME) ?? [];
const namesInBytes = (state: Uint8Array): string[] => namesIn(Buffer.from(state.buffer, state.byteOffset, state.byteLength).toString('latin1'));
/** Longer than this at a stretch, and others would wait for it. */
const TURN_MS = 12;
/** What is too large to go unmentioned. */
const LARGE = 50_000_000;

const sumOf = (files: { size: number }[]): Sum => ({ files: files.length, bytes: files.reduce((all, { size }) => all + size, 0) });

/** Whose a file is. `now`: in the post as it is. */
interface Named { now: Map<string, Set<string>>; past: Map<string, Set<string>>; rest: Set<string> }

export class Usage {
  /** What each text named at a revision, and each version, which stays as it is. */
  private bodies = new Map<string, { rev: number; names: string[]; past: string[] }>();
  private versions = new Map<number, { body: string; names: string[] }>();
  /** Widgets whose page is gone, by what was written. */
  private code = new Map<string, string[]>();

  constructor(private store: Store, private files: Files) {}

  // --- Reading ------------------------------------------------------------------------

  /** Everything in it that has an address, whatever way it is written there. */
  private inDoc(state: Uint8Array): string[] {
    const doc = this.store.docFrom(state);
    const names: string[] = [];
    const visit = (node: Y.XmlFragment | Y.XmlElement): void => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlElement) {
          names.push(...namesIn(JSON.stringify(child.getAttributes())));
          visit(child);
        } else if (child instanceof Y.XmlText) {
          const parts = child.toDelta() as { insert: unknown }[];
          names.push(...namesIn(parts.map(({ insert }) => (typeof insert === 'string' ? insert : ' ')).join('')), ...namesIn(JSON.stringify(parts)));
        }
      }
    };
    visit(doc.getXmlFragment('default'));
    doc.destroy();
    return [...new Set(names)];
  }

  /** What is still to be read, a piece at a time. */
  private *unread(): Generator<() => void> {
    const newest = this.store.newest();
    for (const body of this.bodies.keys()) if (!(body in newest)) this.bodies.delete(body);
    for (const [body, rev] of Object.entries(newest)) if (this.bodies.get(body)?.rev !== rev) yield () => {
      const { state } = this.store.body(body);
      this.bodies.set(body, { rev, names: this.inDoc(state), past: namesInBytes(state) });
    };
    const there = new Map(this.store.db.query<{ id: number; body: string }, []>('SELECT id, body FROM versions').all().map(({ id, body }) => [id, body]));
    for (const id of this.versions.keys()) if (!there.has(id)) this.versions.delete(id);
    for (const [id, body] of there) if (!this.versions.has(id)) yield () => {
      const version = this.store.version(id);
      if (version) this.versions.set(id, { body, names: [...new Set([...this.inDoc(version.state), ...namesInBytes(version.state)])] });
    };
  }

  /** Reads all of it without keeping anybody waiting. */
  private async read(): Promise<void> {
    let since = performance.now();
    for (const next of this.unread()) {
      next();
      if (performance.now() - since < TURN_MS) continue;
      await new Promise((resolve) => { setTimeout(resolve, 0); });
      since = performance.now();
    }
    const made = new Set(this.store.db.query<{ name: string }, []>('SELECT name FROM widgets').all().map(({ name }) => name));
    for (const { name } of this.files.all()) if (/\.(?:jsx|html)$/u.test(name) && !made.has(name) && !this.code.has(stem(name))) {
      const file = await this.files.open(name);
      this.code.set(stem(name), file ? namesIn(await new Response(await file.stream()).text()) : []);
    }
  }

  // --- Whose they are ---------------------------------------------------------------------

  private named(): Named {
    // Whoever wrote while the rest was read.
    for (const next of this.unread()) next();
    const { db } = this.store;
    const [now, past, rest]: [Named['now'], Named['past'], Named['rest']] = [new Map(), new Map(), new Set()];
    const add = (to: Map<string, Set<string>>, post: string, names: Iterable<string>) => {
      let known = to.get(post);
      if (!known) to.set(post, known = new Set());
      for (const name of names) known.add(name);
    };
    const all = <Row>(sql: string) => db.query<Row, []>(sql).all();

    for (const { model, id, fields } of all<{ model: string; id: string; fields: string }>('SELECT model, id, fields FROM records UNION ALL SELECT model, id, fields FROM trash')) {
      const names = namesIn(fields);
      if (!names.length) continue;
      if (model === 'post') add(now, id, names);
      else if (model === 'remark') add(now, (JSON.parse(fields) as { post: string }).post, names);
      else for (const name of names) rest.add(name);
    }
    for (const { post, content } of all<{ post: string; content: string }>('SELECT post, content FROM published')) add(now, post, namesIn(contentOf(this.store.db, post, content)));
    for (const [body, read] of this.bodies) { add(now, postOfBody(body), read.names); add(past, postOfBody(body), read.past); }
    for (const { body, names } of this.versions.values()) add(past, postOfBody(body), names);
    for (const { post, ...said } of all<{ post: string; before: Uint8Array | null; data: Uint8Array | null; fields: string | null }>('SELECT post, before, data, fields FROM agent_edits')) {
      add(past, post, [...(said.before ? namesInBytes(said.before) : []), ...(said.data ? namesInBytes(said.data) : []), ...namesIn(said.fields ?? '')]);
    }
    for (const { post, said } of all<{ post: string; said: string }>("SELECT post, fields || coalesce(was, '') || coalesce(sent, '') || coalesce(had, '') AS said FROM late")) add(past, post, namesIn(said));
    // What stood in a field before can be had back, for as long as there is something to bring it back to.
    for (const { model, record, said } of all<{ model: string; record: string; said: string }>(`SELECT model, record, fields || coalesce(was, '') || coalesce(sent, '') || coalesce(had, '') AS said FROM log
      WHERE (fields LIKE '%/media/%' OR was LIKE '%/media/%' OR sent LIKE '%/media/%' OR had LIKE '%/media/%') AND (EXISTS (SELECT 1 FROM records WHERE id = log.record) OR EXISTS (SELECT 1 FROM trash WHERE trash.id = log.record))`)) {
      if (model === 'post') add(past, record, namesIn(said));
      else for (const name of namesIn(said)) rest.add(name);
    }

    // Readings, by the text they were made for as far as that is written down.
    const takes = new Map(all<{ key: string; name: string }>('SELECT key, name FROM speech_takes').map(({ key, name }) => [key, stem(name)]));
    for (const { body, plan } of all<{ body: string; plan: string }>('SELECT body, plan FROM speech_plans')) {
      add(now, postOfBody(body), [...plan.matchAll(/"([a-f0-9]{16,})"/gu)].flatMap(([, key]) => takes.get(key!) ?? []));
    }
    for (const name of takes.values()) rest.add(name);
    for (const { name } of all<{ name: string }>('SELECT name FROM speech_wholes')) rest.add(stem(name));
    for (const { said } of all<{ said: string }>(`SELECT coalesce(avatar, '') AS said FROM people UNION ALL SELECT kept FROM prefs UNION ALL SELECT input FROM wants WHERE state IN ('waits', 'doing')`)) for (const name of namesIn(said)) rest.add(name);

    // What a widget shows goes with the widget, and is there for as long as its code is.
    const shows = new Map(this.code);
    for (const { name, page } of all<{ name: string; page: string }>('SELECT name, page FROM widgets')) shows.set(stem(name), namesIn(page));
    for (const [name, names] of shows) {
      for (const whose of [now, past]) for (const [post, known] of whose) if (known.has(name)) add(whose, post, names);
      for (const shown of names) rest.add(shown);
    }
    return { now, past, rest };
  }

  /** Files by whether anybody has a use for them. */
  private sorted() {
    this.files.date();
    const all = this.files.all();
    // Two of one name are the same file, sent as two kinds.
    const there = Map.groupBy(all, ({ name }) => stem(name));
    const named = this.named();
    const used = new Set([...named.rest, ...[...named.now.values(), ...named.past.values()].flatMap((names) => [...names])]);
    const unused = all.filter(({ name }) => !used.has(stem(name)) && !CODE.test(name));
    return { there, named, unused };
  }

  // --- Asked --------------------------------------------------------------------------------

  async look(): Promise<Use> {
    await this.read();
    const { there, named, unused } = this.sorted();
    const of = (names: Iterable<string>): FileRow[] => [...names].flatMap((name) => there.get(name) ?? []);
    const sum = (names: Iterable<string>): Sum => sumOf(of(names));
    const counted = new Set<string>();
    const large = new Map<string, Use['advice']['large'][number]>();
    const spaces = new Map<string, { names: Set<string>; posts: PostUse[] }>();
    for (const { id, space } of this.store.list('post') as Post[]) {
      const [now, before] = [named.now.get(id) ?? new Set<string>(), named.past.get(id) ?? new Set<string>()];
      const names = [...now.union(before)].filter((name) => there.has(name));
      if (!names.length) continue;
      let room = spaces.get(space);
      if (!room) spaces.set(space, room = { names: new Set(), posts: [] });
      const kinds: PostUse['kinds'] = {};
      for (const { name, size } of of(names)) if (now.has(stem(name))) {
        const kind = kindOf(name);
        kinds[kind] = (kinds[kind] ?? 0) + size;
        if (size >= LARGE) large.set(name, { post: id, kind, bytes: size });
      }
      for (const name of names) { room.names.add(name); counted.add(name); }
      room.posts.push({ id, ...sum(names), kinds, past: sum(names.filter((name) => !now.has(name))).bytes });
    }
    const byBytes = (a: { bytes: number }, b: { bytes: number }) => b.bytes - a.bytes;
    const thrown = new Set(this.store.db.query<{ id: string }, []>("SELECT id FROM trash WHERE model = 'post'").all().flatMap(({ id }) => [...named.now.get(id) ?? [], ...named.past.get(id) ?? []]).filter((name) => !counted.has(name) && !named.rest.has(name)));
    const idle = new Set(unused.map(({ name }) => stem(name)));
    return {
      spaces: [...spaces].map(([id, { names, posts }]) => ({ id, ...sum(names), posts: posts.sort(byBytes) })).sort(byBytes),
      trash: sum(thrown),
      rest: sum([...there.keys()].filter((name) => !counted.has(name) && !thrown.has(name) && !idle.has(name))),
      unused: sum(idle),
      advice: {
        pictures: sumOf(this.files.heavy().filter(({ name }) => !idle.has(stem(name)))),
        unused: sumOf(unused.filter((file) => this.files.rests(file))),
        large: [...large.values()].sort(byBytes),
      },
    };
  }

  /** Takes away what nobody names and has not been touched for long. Says how much that was. */
  async clear(): Promise<Sum> {
    await this.read();
    // From here to the last word about it nobody else has a turn.
    const gone = this.sorted().unused.filter((file) => this.files.rests(file));
    await this.files.drop(gone.map(({ name }) => name));
    return sumOf(gone);
  }
}
