// How far each text is: read once, and kept up by whatever is written here.
// What was written since a moment is found without going through all texts.

import { postOfBody } from '../shared/model.ts';
import type { Watched } from './db.ts';
import { packedIn } from './packed.ts';

export class Heads {
  private revs = new Map<string, number>();
  /** In the order they were written, the newest last. A text that was written in again is there again, and only counts where it is what it says in `revs`. */
  private order: { body: string; rev: number }[] = [];
  /** By their post, the texts that don't go by its name. */
  private others = new Map<string, string[]>();
  /** How far the tables were. Behind once anybody else wrote in them, or something was undone. */
  private turn = -1;

  constructor(private db: Watched) {}

  /** The newest revision of each text there is. Another one once they were read anew. */
  get all(): ReadonlyMap<string, number> {
    const turn = this.db.turn('bodies', 'body_updates');
    if (this.turn !== turn) {
      this.order = this.turn === -1 ? this.first() : this.read();
      this.turn = turn;
      this.revs = new Map();
      this.others = new Map();
      for (const { body, rev } of this.order) this.note(body, rev);
    }
    return this.revs;
  }
  private read = () => this.db.query<{ body: string; rev: number }, []>(`
    SELECT body, MAX(rev) AS rev FROM (SELECT body, rev FROM bodies UNION ALL SELECT body, rev FROM body_updates) GROUP BY body ORDER BY rev`).all();
  /**
   * The first time: as they were put by, with what was written since. The latest that was written in a text lies loose
   * for as long as the text is there, and whoever wipes one lets go of what was put by.
   */
  private first(): { body: string; rev: number }[] {
    if (!this.db.counted) return this.read();
    const packed = packedIn(this.db);
    const kept = packed.get<[body: string, rev: number][]>('heads');
    const late = kept && this.db.query<{ body: string; rev: number }, [number]>('SELECT body, rev FROM body_updates WHERE rev > ? ORDER BY rev').all(kept.upTo);
    if (!late) {
      const all = this.read();
      packed.put('heads', all.at(-1)?.rev ?? 0, all.map(({ body, rev }) => [body, rev]));
      return all;
    }
    const revs = new Map(kept!.it);
    // The one that was written in last comes last.
    for (const { body, rev } of late) { revs.delete(body); revs.set(body, rev); }
    packed.put('heads', late.at(-1)?.rev ?? kept!.upTo, [...revs], late.length);
    return Array.from(revs, ([body, rev]) => ({ body, rev }));
  }
  private note(body: string, rev: number): void {
    const post = postOfBody(body);
    if (body !== post && !this.revs.has(body)) this.others.set(post, [...this.others.get(post) ?? [], body]);
    this.revs.set(body, rev);
  }

  /** The texts of a post. */
  of(post: string): string[] {
    const { all } = this;
    return [...(all.has(post) ? [post] : []), ...this.others.get(post) ?? []];
  }
  /** Those that were written in after this revision, the newest last. */
  since(rev: number): string[] {
    const { all } = this;
    let [from, to] = [0, this.order.length];
    while (from < to) {
      const middle = (from + to) >> 1;
      if (this.order[middle]!.rev <= rev) from = middle + 1; else to = middle;
    }
    return this.order.slice(from).filter((one) => all.get(one.body) === one.rev).map(({ body }) => body);
  }

  /** `write` puts something into a text and gives the revision that it is at by then. What was read before is still right after it. */
  then(body: string, write: () => number): number {
    const { all } = this;
    const rev = write();
    if (this.revs !== all) return rev;
    this.note(body, rev);
    this.order.push({ body, rev });
    if (this.order.length > this.revs.size * 2 + 1000) this.order = this.order.filter((one) => this.revs.get(one.body) === one.rev);
    this.turn = this.db.turn('bodies', 'body_updates');
    return rev;
  }
}
