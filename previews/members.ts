// Who gets in: the owner, who signs in at their own site (`owner.ts`), and the people they invite,
// each with a passkey for this door. Those are written down here and nowhere else.

import { Database } from 'bun:sqlite';

import { deviceOf, hashToken, newToken, storedChallenges, type KeptPasskey } from '@bunizao/sign-in';

const DAY = 24 * 60 * 60_000;
export const SESSION_DAYS = 90;
export const LINK_DAYS = 7;
/** Anybody may ask for one, so there are only so many at a time. */
const MOST_CHALLENGES = 1000;

/** The one who did not need an invitation, and says who else may come. */
const OWNER = 'owner';
export interface Member { id: string; name: string; owner: boolean; /** When they first came. */ since: number }
/** An invitation nobody has taken up yet. */
export interface Invited { id: string; name: string; until: number }
interface PasskeyRow { person: string; id: string; public_key: Uint8Array; counter: number; transports: string }

export class Members {
  readonly db: Database;
  /** What the door signs its passes with. */
  readonly secret: string;

  constructor(file: string, private now = Date.now) {
    this.db = new Database(file, { create: true, strict: true });
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, device TEXT NOT NULL, expires_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, person TEXT REFERENCES people (id) ON DELETE CASCADE, name TEXT NOT NULL, expires_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS challenges (challenge TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS secret (one INTEGER PRIMARY KEY CHECK (one = 1), value TEXT NOT NULL) STRICT;`);
    this.db.query('INSERT OR IGNORE INTO secret VALUES (1, ?)').run(newToken());
    this.secret = this.db.query<{ value: string }, []>('SELECT value FROM secret').get()!.value;
  }

  challenges = storedChallenges({
    keep: (challenge, expiresAt) => {
      this.db.query('DELETE FROM challenges WHERE expires_at < ?').run(this.now());
      this.db.query('INSERT INTO challenges VALUES (?, ?)').run(challenge, expiresAt.getTime());
      this.db.query('DELETE FROM challenges WHERE rowid <= (SELECT MAX(rowid) FROM challenges) - ?').run(MOST_CHALLENGES);
    },
    take: (challenge) => this.db.query('DELETE FROM challenges WHERE challenge = ? AND expires_at > ? RETURNING 1').get(challenge, this.now()) !== null,
  });

  list(): Member[] {
    return this.db.query<{ id: string; name: string; since: number }, [string]>('SELECT id, name, created_at AS since FROM people ORDER BY id <> ?, created_at, rowid').all(OWNER).map((row) => ({ ...row, owner: row.id === OWNER }));
  }
  /** Their own site said it is them. */
  letOwnerIn(name: string): string {
    this.db.query('INSERT INTO people VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET name = ?2').run(OWNER, name, this.now());
    return OWNER;
  }
  private member = (id: string): Member | null => this.list().find((one) => one.id === id) ?? null;

  /** Also those they are signed in with somewhere else. */
  remove(id: string): boolean {
    return id !== OWNER && this.db.query('DELETE FROM people WHERE id = ?').run(id).changes > 0;
  }

  // --- Links ------------------------------------------------------------------------

  /** For somebody new, by the name they are expected under, or for another device of somebody who is here. */
  makeLink(to: { name: string } | { person: string }): string {
    const code = newToken();
    this.db.query('DELETE FROM links WHERE expires_at < ?').run(this.now());
    this.db.query('INSERT INTO links VALUES (?, ?, ?, ?)').run(hashToken(code), 'person' in to ? to.person : null, 'name' in to ? to.name : '', this.now() + LINK_DAYS * DAY);
    return code;
  }

  /** Those for somebody new that are still good. What they lead to is only known to whoever has them. */
  invited(): Invited[] {
    return this.db.query<Invited, [number]>('SELECT substr(hash, 1, 16) AS id, name, expires_at AS until FROM links WHERE person IS NULL AND expires_at > ? ORDER BY expires_at DESC').all(this.now());
  }
  takeBack(id: string): boolean {
    return this.db.query('DELETE FROM links WHERE person IS NULL AND substr(hash, 1, 16) = ?').run(id).changes > 0;
  }

  /** Whom it is for: no person yet when it is for somebody new. It stays good until a passkey is made with it. */
  linkFor(code: string): { person: Member | null; name: string } | null {
    const row = this.db.query<{ person: string | null; name: string }, [string, number]>('SELECT person, name FROM links WHERE hash = ? AND expires_at > ?').get(hashToken(code), this.now());
    const person = row && row.person !== null ? this.member(row.person) : null;
    return row && { person, name: person?.name ?? row.name };
  }

  /** Uses the link up and keeps the passkey, both or neither. */
  join = (code: string, name: string, passkey: KeptPasskey): Member | null => this.db.transaction(() => {
    const row = this.db.query<{ person: string | null }, [string, number]>('DELETE FROM links WHERE hash = ? AND expires_at > ? RETURNING person').get(hashToken(code), this.now());
    if (!row) return null;
    const id = row.person ?? crypto.randomUUID();
    if (row.person === null) this.db.query('INSERT INTO people VALUES (?, ?, ?)').run(id, name, this.now());
    this.db.query('INSERT INTO passkeys VALUES (?, ?, ?, ?, ?)').run(passkey.id, id, Buffer.from(passkey.publicKey), passkey.counter, JSON.stringify(passkey.transports));
    return this.member(id);
  })();

  // --- Passkeys -----------------------------------------------------------------------

  private kept = ({ person, id, public_key, counter, transports }: PasskeyRow) => ({ person, id, publicKey: public_key, counter, transports: JSON.parse(transports) as string[] });
  passkey(id: string): (KeptPasskey & { person: string }) | null {
    const row = this.db.query<PasskeyRow, [string]>('SELECT * FROM passkeys WHERE id = ?').get(id);
    return row && this.kept(row);
  }
  passkeysOf = (person: string) => this.db.query<PasskeyRow, [string]>('SELECT * FROM passkeys WHERE person = ?').all(person).map(this.kept);
  used(id: string, counter: number): void {
    this.db.query('UPDATE passkeys SET counter = ? WHERE id = ?').run(counter, id);
  }

  // --- Sessions ------------------------------------------------------------------------

  startSession(person: string, agent: string | null): string {
    const token = newToken();
    this.db.query('DELETE FROM sessions WHERE expires_at < ?').run(this.now());
    this.db.query('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(hashToken(token), person, deviceOf(agent), this.now() + SESSION_DAYS * DAY);
    return token;
  }
  /** `hash` is what a pass has in it, so that it ends with the session. */
  session(hash: string): Member | null {
    const row = this.db.query<{ person: string }, [string, number]>('SELECT person FROM sessions WHERE hash = ? AND expires_at > ?').get(hash, this.now());
    return row && this.member(row.person);
  }
  endSession(hash: string): void {
    this.db.query('DELETE FROM sessions WHERE hash = ?').run(hash);
  }

  close = () => this.db.close();
}
