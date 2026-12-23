// How each person who signs in likes it here, for whichever of their screens asks.

import { keysClash, type OwnKeys } from '../shared/keys.ts';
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
    const clash = set.keys ? keysClash({ ...this.of(person).keys, ...set.keys as OwnKeys }) : null;
    if (clash) return `keys would be the same for ${clash.join(' and ')}: give the other one new keys too`;
    // How pages are set up is one whole, so nothing of the last is mixed with it.
    if ('sheet' in set) this.db.query("UPDATE prefs SET kept = json_remove(kept, '$.sheet') WHERE person = ?").run(person);
    // Chosen anew, it is no longer what was once chosen by another name.
    this.db.query('INSERT INTO prefs (person, kept) VALUES (?1, ?2) ON CONFLICT (person) DO UPDATE SET kept = json_patch(kept, ?2)').run(person, JSON.stringify('focus' in set ? { ...set, typewriter: null } : set));
    return null;
  }
}
