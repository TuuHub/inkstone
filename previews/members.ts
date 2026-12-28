// Who gets in: a few people, each with a passkey. The first way in is a link that
// `link.ts` prints on the server, and everybody after that is invited by the first.

import { Database } from 'bun:sqlite';

import { deviceOf, hashToken, newToken, storedChallenges, type KeptPasskey } from '@bunizao/sign-in';

const DAY = 24 * 60 * 60_000;
export const SESSION_DAYS = 90;
const LINK_DAYS = 7;
/** Anybody may ask for one, so there are only so many at a time. */
const MOST_CHALLENGES = 1000;

export interface Member { id: string; name: string; /** Came first, and says who else may. */ first: boolean }
interface PasskeyRow { person: string; id: string; public_key: Uint8Array; counter: number; transports: string }

export class Members {
  private db: Database;
  /** What the door signs its passes with. */
  readonly secret: string;

  constructor(file: string, private now = Date.now) {
    this.db = new Database(file, { create: true, strict: true });
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE, device TEXT NOT NULL, expires_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, person TEXT REFERENCES people (id) ON DELETE CASCADE, expires_at INTEGER NOT NULL) STRICT;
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
    return this.db.query<{ id: string; name: string }, []>('SELECT id, name FROM people ORDER BY created_at, rowid').all().map((row, at) => ({ ...row, first: at === 0 }));
  }
  private member = (id: string): Member | null => this.list().find((one) => one.id === id) ?? null;

  /** Also those they are signed in with somewhere else. */
  remove(id: string): boolean {
    return this.db.query('DELETE FROM people WHERE id = ?').run(id).changes > 0;
  }

  // --- Links ------------------------------------------------------------------------

  /** For somebody new, or for another device of somebody who is here. */
  makeLink(person: string | null = null): string {
    const code = newToken();
    this.db.query('DELETE FROM links WHERE expires_at < ?').run(this.now());
    this.db.query('INSERT INTO links VALUES (?, ?, ?)').run(hashToken(code), person, this.now() + LINK_DAYS * DAY);
    return code;
  }

  /** Whom it is for: null for somebody new. It stays good until a passkey is made with it. */
  linkFor(code: string): { person: Member | null } | null {
    const row = this.db.query<{ person: string | null }, [string, number]>('SELECT person FROM links WHERE hash = ? AND expires_at > ?').get(hashToken(code), this.now());
    return row && { person: row.person === null ? null : this.member(row.person) };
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
