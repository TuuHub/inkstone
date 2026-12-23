// What the texts say in plain words, and which posts they lead to. Worked out
// once for each time a text was changed and kept beside it, so that whoever
// looks for something does not open every text there is.

import type { Node } from '@tiptap/pm/model';

import { postOfBody } from '../shared/model.ts';
import { linkedIn } from '../shared/text/posts.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

/** To be counted up when the words of a text are found in another way. All of them are read anew then. */
const HOW = 1;
/** Of more than so many that nobody read yet it is not worth waiting for. */
const FEW = 50;

export class Words {
  /** Which revision of each text was read. */
  private read = { turn: -1, revs: new Map<string, number>() };
  private left: string[] = [];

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
      const all = db.query<{ body: string; rev: number }, []>('SELECT body, rev FROM words').all();
      this.read = { turn: db.turn('words'), revs: new Map(all.map(({ body, rev }) => [body, rev])) };
    }
    return this.read.revs;
  }
  /** Those that were changed since, of all or of these. */
  private old(of?: string[]): string[] {
    const [heads, revs] = [this.store.heads(), this.revs()];
    return (of ?? [...heads.keys()]).filter((body) => revs.get(body) !== heads.get(body) && this.store.has('post', postOfBody(body)));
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
        const { rev, state } = this.store.body(body);
        const node = this.nodeOf(state);
        db.query('INSERT OR REPLACE INTO words (body, rev, text) VALUES (?, ?, ?)').run(body, rev, node?.textContent.toLowerCase() ?? '');
        db.query('DELETE FROM leads WHERE body = ?').run(body);
        if (node) for (const post of linkedIn(node, this.origin).keys()) db.query('INSERT INTO leads (post, body) VALUES (?, ?)').run(post, body);
        revs.set(body, rev);
      }
    })();
    this.read = { turn: db.turn('words'), revs };
    return bodies.slice(at);
  }

  /** Texts with this in them, which is given in small letters. */
  holding(word: string): Set<string> {
    this.look(this.old());
    return new Set(this.store.db.query<{ body: string }, [string]>('SELECT body FROM words WHERE instr(text, ?) > 0').all(word).map(({ body }) => body));
  }

  /** Texts that lead to this post. Null while too many were not read. */
  leadingTo(post: string): string[] | null {
    const old = this.old();
    if (old.length > FEW) return null;
    this.look(old);
    return this.store.db.query<{ body: string }, [string]>('SELECT body FROM leads WHERE post = ?').all(post).map(({ body }) => body);
  }

  /** Reads on for a moment, so that nobody has to wait for it later. */
  readOn(ms: number): void { if (this.left.length) this.left = this.look(this.old(this.left), performance.now() + ms); }
  /** What was written since has its turn as well. */
  again(): void { if (!this.left.length) this.left = this.old(); }
}
