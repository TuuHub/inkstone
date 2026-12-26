// Whoever has the link to a place that does not open by itself, and asks to be
// let in. The owner says yes or no where they are, and the page that waits goes
// in by itself. Until then there is nobody here of that name.

import { drawnIn, isLook, newLook } from '../shared/face/address.ts';
import type { Permission } from '../shared/may.ts';
import { isPerson } from '../shared/model.ts';
import type { Asks, Knock } from '../shared/protocol.ts';
import type { Database } from './db.ts';
import type { People } from './people.ts';
import type { Store } from './store.ts';

interface Row extends Knock { who: string; state: Asks; person: string | null }

/** Of those who wait at one place. */
const MOST = 50;

export class Knocks {
  constructor(private db: Database, private store: Store, private people: People, private tell: (all: Knock[]) => void) {}

  private is = (place: string): boolean => Boolean(this.store.get('post', place) ?? this.store.get('space', place));

  /** All who wait, the oldest first. */
  waiting = (): Knock[] => this.db.query<Row, []>("SELECT * FROM knocks WHERE state = 'waits' ORDER BY at, rowid").all()
    .filter(({ place }) => this.is(place)).map(({ id, place, name, avatar, at }) => ({ id, place, name, avatar, at }));
  changed = (): void => this.tell(this.waiting());

  /** How it stands with somebody: a guest or a person. */
  of(place: string, who: string | undefined): { state: Asks; person: string | null; name: string; avatar: string } | null {
    return who === undefined ? null : this.db.query<Row, [string, string]>('SELECT * FROM knocks WHERE place = ? AND who = ?').get(place, who);
  }

  /** Asked twice is asked once, and a no stays one. */
  ask(place: string, who: string, name: string, avatar: unknown): Asks | 'full' {
    const known = this.of(place, who);
    if (known) return known.state;
    if (this.db.query<{ n: number }, [string]>("SELECT count(*) AS n FROM knocks WHERE place = ? AND state = 'waits'").get(place)!.n >= MOST) return 'full';
    // A picture of their own is for whoever is in.
    const look = isLook(avatar) && (isPerson(who) || drawnIn(avatar) !== null) ? avatar : newLook();
    this.db.query('INSERT INTO knocks (id, place, who, name, avatar, at) VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), place, who, name, look, new Date().toISOString());
    this.changed();
    return 'waits';
  }

  /** Whose it was, once they are in or gone. */
  forget(place: string, who: string): void {
    if (this.db.query('DELETE FROM knocks WHERE place = ? AND who = ? RETURNING id').get(place, who)) this.changed();
  }

  /** Lets them in as far as `level`. Null when there is nobody to say it to any more. */
  yes(id: string, level: Permission): { person: string } | null {
    const row = this.db.query<Row, [string]>("SELECT * FROM knocks WHERE id = ? AND state = 'waits'").get(id);
    if (!row || !this.is(row.place)) return null;
    if (isPerson(row.who)) {
      const isIn = this.people.lend(row.who, row.place, level);
      this.forget(row.place, row.who);
      return isIn ? { person: row.who } : null;
    }
    const person = this.people.letIn(row.place, row, level);
    this.db.query("UPDATE knocks SET state = 'yes', person = ? WHERE id = ?").run(person, id);
    this.changed();
    return { person };
  }

  no(id: string): boolean {
    const gone = this.db.query("UPDATE knocks SET state = 'no' WHERE id = ? AND state = 'waits' RETURNING id").get(id) !== null;
    if (gone) this.changed();
    return gone;
  }
}
