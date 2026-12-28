// What the texts say in plain words, and which posts they lead to. Worked out
// once for each time a text was changed and kept beside it, so that whoever
// looks for something does not open every text there is.

import type { Node } from '@tiptap/pm/model';

import { plain, saidIn } from '../shared/find.ts';
import { postOfBody } from '../shared/model.ts';
import { linkedIn } from '../shared/text/posts.ts';
import { BESIDE } from './db.ts';
import { packedIn } from './packed.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

/** To be counted up when the words of a text are found in another way. All of them are read anew then. */
const HOW = 2;
/** Of more than so many that nobody read yet it is not worth waiting for. */
const FEW = 50;
/** So long somebody who looks for a word waits for texts that were read before and changed since. */
const A_WHILE_MS = 100;
/** And for no more of them than this. At the edge the clock stands still while a program works, so no time runs out there. */
export const AT_ONCE = 2000;
/** So many words are looked for in one go. At the edge a question takes a hundred at most. */
const AT_A_TIME = 50;

/**
 * What is looked through of a text. One that is too large for a row keeps each
 * of its words once: what is looked for has no blank in it, so it is found just
 * as well. Only where that is still too much is the end left out.
 */
const fitted = (text: string, most = Infinity): string => {
  // Three bytes a letter at most.
  const room = (most - BESIDE) / 3;
  return text.length <= room ? text : [...new Set(text.split(/\s+/u))].join(' ').slice(0, room);
};

export class Words {
  /** Which revision of each text was read. */
  private read = { turn: -1, revs: new Map<string, number>() };
  private left: string[] = [];
  /** Those that may have been changed since they were read, of all that were written until `rev`. */
  private behind = { heads: {}, revs: {}, rev: -1, bodies: new Set<string>() };

  constructor(private store: Store, private texts: Texts, private origin: string) {}

  private revs(): Map<string, number> {
    const { db } = this.store;
    if (this.read.turn !== db.turn('words')) {
      const how = `${HOW} ${this.origin}`;
      if (db.query<{ words: string | null }, []>('SELECT words FROM about').get()!.words !== how) {
        db.transaction(() => {
          for (const table of ['words', 'leads']) db.query(`DELETE FROM ${table}`).run();
          db.query('UPDATE about SET words = ?').run(how);
        })();
      }
      const packed = packedIn(db);
      const known = packed.get<[string, number][]>('words')?.it;
      const revs = new Map(known ?? db.query<{ body: string; rev: number }, []>('SELECT body, rev FROM words').all().map(({ body, rev }) => [body, rev]));
      if (!known) packed.put('words', 0, [...revs]);
      this.read = { turn: db.turn('words'), revs };
    }
    return this.read.revs;
  }
  private isRead(body: string): boolean { return this.read.revs.get(body) === this.store.heads.all.get(body); }
  /** Those that were changed since. */
  private old(): string[] {
    const { store } = this;
    const [heads, revs] = [store.heads.all, this.revs()];
    // Either was read anew, so nothing is known of what was written meanwhile.
    if (this.behind.heads !== heads || this.behind.revs !== revs) this.behind = { heads, revs, rev: -1, bodies: new Set() };
    const { bodies } = this.behind;
    for (const body of store.heads.since(this.behind.rev)) {
      bodies.add(body);
      this.behind.rev = heads.get(body)!;
    }
    // One in the trash may come back.
    for (const body of bodies) if (this.isRead(body)) bodies.delete(body);
    return [...bodies].filter((body) => store.has('post', postOfBody(body)));
  }

  /** Null for one that nobody can make out. It is not to keep anybody from finding the others. */
  private nodeOf(state: Uint8Array): Node | null {
    const doc = this.store.docFrom(state);
    try { return this.texts.read(doc); } catch { return null; } finally { doc.destroy(); }
  }

  /** `until`: when to stop, if they are not all read by then. Gives those that are left. */
  private look(bodies: string[], until = Infinity): string[] {
    if (!bodies.length) return bodies;
    const { db } = this.store;
    const revs = this.revs();
    let at = 0;
    db.transaction(() => {
      for (; at < bodies.length && performance.now() < until; at += 1) {
        const body = bodies[at]!;
        if (this.isRead(body) || !this.store.has('post', postOfBody(body))) continue;
        const { rev, state } = this.store.body(body);
        const node = this.nodeOf(state);
        db.query('INSERT OR REPLACE INTO words (body, rev, text) VALUES (?, ?, ?)').run(body, rev, fitted(node ? plain(saidIn(node)) : '', db.most));
        db.query('DELETE FROM leads WHERE body = ?').run(body);
        if (node) for (const post of linkedIn(node, this.origin).keys()) db.query('INSERT INTO leads (post, body) VALUES (?, ?)').run(post, body);
        revs.set(body, rev);
      }
    })();
    // Together with what was read, or it would all be read anew.
    if (this.read.turn !== db.turn('words')) packedIn(db).put('words', 0, [...revs]);
    this.read = { turn: db.turn('words'), revs };
    return bodies.slice(at);
  }

  /** Posts with this in a text of theirs, which is given as it is looked for. */
  holding(word: string): Set<string> { return this.holdingEach([word])[0]!; }
  /** The same for each of these. All texts are gone through once, however many words there are. */
  holdingEach(words: string[]): Set<string>[] {
    if (!words.length) return [];
    const revs = this.revs();
    const old = this.old();
    this.look(old.filter((body) => !revs.has(body)));
    // While very many write, one of these may be found by what it said a moment ago.
    this.look(old.filter((body) => revs.has(body)).slice(0, AT_ONCE), performance.now() + A_WHILE_MS);
    const found = words.map(() => new Set<string>());
    for (let from = 0; from < words.length; from += AT_A_TIME) {
      const some = words.slice(from, from + AT_A_TIME);
      const has = some.map((_, at) => `instr(text, ?${at + 1}) > 0`);
      for (const { body, holds } of this.store.db.query<{ body: string; holds: string }, string[]>(`SELECT body, '' || ${has.map((one) => `(${one})`).join(' || ')} AS holds FROM words WHERE ${has.join(' OR ')}`).all(...some)) {
        for (let at = 0; at < some.length; at += 1) if (holds[at] === '1') found[from + at]!.add(postOfBody(body));
      }
    }
    return found;
  }

  /** Texts that lead to this post. `unread`: any of these may as well, as too many were not read. */
  leadingTo(post: string): { known: string[]; unread: string[] } {
    const old = this.old();
    const unread = new Set(old.length > FEW ? old : this.look(old));
    return { known: this.store.db.query<{ body: string }, [string]>('SELECT body FROM leads WHERE post = ?').all(post).flatMap(({ body }) => (unread.has(body) ? [] : [body])), unread: [...unread] };
  }

  /** Reads on for a moment, so that nobody has to wait for it later. */
  readOn(ms: number): void { this.left = this.look(this.left, performance.now() + ms); }
  /** What was written since has its turn as well. */
  again(): void { if (!this.left.length) this.left = this.old(); }
}
