// What is read whole each time this starts, put by in a few rows. At the edge
// it starts again whenever it has slept, which is after ten quiet seconds, and
// every row that it reads counts against what a day may cost: a library of a
// thousand posts read for each letter somebody writes now and then would be
// spent by noon. A row may be long and counts as one all the same.
//
// What is put by is only ever a copy, never the only one: without it, all is
// read as it lies.

import { watch, type Database } from './db.ts';

/** So many letters stand in one row: three bytes each at most, and at the edge a row holds 8 MB. */
const PIECE = 2_000_000;
/** What came since is read row by row, at every start. With more than this, it is worth putting all of it by anew, which is a few rows. */
export const FEW = 10;
/** One that could not be put by is left alone for so long. */
const REST_MS = 10 * 60_000;

/** Those that are of no use once anything is written in one of these. */
const MADE_OF: Record<string, readonly string[]> = { out: ['published', 'published_pieces'], addresses: ['addresses'], words: ['words'], lying: ['files'], people: ['people'], thrown: ['trash'] };
/** Those that nothing has to be read for. An old one would be believed the next time this starts, so they are tried each time. */
const AT_HAND = ['reminders', 'listens'];

export interface Pack<Of> { upTo: number; it: Of }

export class Packed {
  /** Whether each of them is there, as far as this one knows. */
  private there: Map<string, boolean> | null = null;

  constructor(private db: Database) {
    const watched = watch(db);
    // Where something was undone, one that was let go may be there again.
    watched.onUndone(() => { this.there = null; });
    watched.onChange((table) => { for (const [what, tables] of Object.entries(MADE_OF)) if (tables.includes(table)) this.drop(what); });
  }

  private note(what: string, is: boolean): void { (this.there ??= new Map()).set(what, is); }

  get<Of>(what: string): Pack<Of> | null {
    if (!this.db.counted || this.there?.get(what) === false) return null;
    // Most are one row, and to look whether there is another costs as much as that.
    const first = this.db.query<{ upto: number; words: string }, [string]>('SELECT upto, words FROM packed WHERE what = ? AND n = 0').get(what);
    this.note(what, first !== null);
    if (!first) return null;
    const more = first.words.length < PIECE - 1 ? [] : this.db.query<{ words: string }, [string]>('SELECT words FROM packed WHERE what = ? AND n > 0 ORDER BY n').all(what);
    return { upTo: first.upto, it: JSON.parse([first, ...more].map(({ words }) => words).join('')) as Of };
  }

  /** `since`: how much came after what was put by before. Says whether it is there now. */
  put(what: string, upTo: number, it: unknown, since = Infinity): boolean {
    if (!this.db.counted || since <= FEW || Date.now() < (this.rests.get(what) ?? 0)) return false;
    try {
      this.db.transaction(() => this.write(what, upTo, it))();
      return true;
    } catch (error) {
      // Whoever wanted it has it all the same. Tried again each time, it would have all of it read again each time.
      if (!AT_HAND.includes(what)) this.rests.set(what, Date.now() + REST_MS);
      console.error('Not packed:', what, error);
      return false;
    }
  }
  private rests = new Map<string, number>();

  /** All of it or nothing: half of one could not be read. */
  private write(what: string, upTo: number, it: unknown): void {
    this.drop(what);
    const words = JSON.stringify(it);
    const add = this.db.query<unknown, [string, number, number, string]>('INSERT INTO packed (what, n, upto, words) VALUES (?, ?, ?, ?)');
    for (let n = 0, at = 0; n === 0 || at < words.length; n += 1) {
      let to = Math.min(words.length, at + PIECE);
      // The two halves of a letter stay together.
      if (to < words.length && (words.charCodeAt(to - 1) & 0xfc00) === 0xd800) to -= 1;
      add.run(what, n, upTo, words.slice(at, to));
      at = to;
    }
    this.note(what, true);
  }

  drop(what: string): void {
    if (!this.db.counted || this.there?.get(what) === false) return;
    this.db.query('DELETE FROM packed WHERE what = ?').run(what);
    this.note(what, false);
  }
}

const all = new WeakMap<Database, Packed>();
/** The same for the same database. */
export function packedIn(db: Database): Packed {
  const watched = watch(db);
  const known = all.get(watched) ?? new Packed(watched);
  all.set(watched, known);
  return known;
}
