// How each person who signs in likes it here, for whichever of their screens asks.

import { prefsTrouble, readPrefs, type Prefs } from '../shared/prefs.ts';
import type { Database } from './db.ts';

export class Preferences {
  constructor(private db: Database) {}

  of(person: string): Prefs {
    const kept = this.db.query<{ kept: string }, [string]>('SELECT kept FROM prefs WHERE person = ?').get(person)?.kept;
    return readPrefs(kept ? JSON.parse(kept) : {});
  }

  /** Only what they chose is kept, so that everything else stays as it is for everybody. Says what is wrong with it. */
  set(person: string, set: Record<string, unknown>): string | null {
    const trouble = prefsTrouble(set);
    if (trouble) return trouble;
    this.db.query('INSERT INTO prefs (person, kept) VALUES (?1, ?2) ON CONFLICT (person) DO UPDATE SET kept = json_patch(kept, ?2)').run(person, JSON.stringify(set));
    return null;
  }
}
