// Who gets in. The first way in is a link the server prints, good once and for
// ten minutes; after that, a passkey, or an email address with a password. No
// mail is ever sent: an address is what somebody goes by here, and what proves
// who they are is having been handed the link. What each may do and see is in
// people.ts. Agents have names, and get in with a key or by asking the owner on
// a page (oauth.ts).

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server';

import { isLook, newLook } from '../shared/face/address.ts';
import { ABILITIES, ASKABLE, LEVELS, may, type Ability, type Permission } from '../shared/may.ts';
import { ID, isPerson, OWNER } from '../shared/model.ts';
import type { Database } from './db.ts';
import { deviceOf } from './device.ts';

const DAY = 24 * 60 * 60_000;
const SESSION_MS = 90 * DAY;
export const LINK_MINUTES = 10;
const COOKIE = 'inkstone';
/** How often it is worth writing down that somebody is still here. */
const NOTED_MS = 10 * 60_000;

/** `spaces`: the ones it is let into, or null for all there are and will be. */
export interface Agent { id: string; name: string; may: Permission; without: Ability[]; asks: Ability[] | null; spaces: string[] | null; createdAt: string; seenAt: string | null }
export interface Leave { may?: Permission; without?: Ability[]; asks?: Ability[] | null; spaces?: string[] | null }
type AgentRow = Omit<Agent, 'spaces' | 'without' | 'asks'> & { spaces: string | null; without: string | null; asks: string | null };
const COLUMNS = 'id, name, may, without, asks, spaces, created_at AS createdAt, seen_at AS seenAt';
const toAgent = (row: AgentRow): Agent => ({ ...row, without: row.without === null ? [] : JSON.parse(row.without) as Ability[], asks: row.asks === null ? null : JSON.parse(row.asks) as Ability[], spaces: row.spaces === null ? null : JSON.parse(row.spaces) as string[] });
/** `empty`: there may be none, where something else was shared with them. */
export const isLeave = ({ may, without, asks, spaces }: Leave, empty = false) => (may === undefined || LEVELS.includes(may))
  && (without === undefined || (Array.isArray(without) && without.length <= ABILITIES.length && without.every((one) => ABILITIES.includes(one))))
  && (asks === undefined || asks === null || (Array.isArray(asks) && asks.length <= ASKABLE.length && asks.every((one) => ASKABLE.includes(one))))
  && (spaces === undefined || spaces === null || (Array.isArray(spaces) && (empty || spaces.length > 0) && spaces.length <= 200 && spaces.every((id) => typeof id === 'string' && ID.test(id))));

export interface Session { id: string; device: string; createdAt: string | null; seenAt: string | null; here: boolean }
export interface PasskeyInfo { id: string; device: string; createdAt: string }

export const secret = (prefix = '') => prefix + Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
export const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** These are how the log names other hands. */
export const cleanName = (name: string) => {
  const clean = name.replace(/\s+/gu, ' ').trim().slice(0, 40);
  return /^(?:owner|server|guest|person)$/iu.test(clean) || isPerson(clean) ? '' : clean;
};

export { may, OWNER, type Ability, type Permission };
export interface Person { id: string; name: string; email: string; /** Whether there is one. */ password: boolean; /** What they look like: shared/face/address.ts. */ avatar: string; /** They were invited, and have not said who they are. */ isNew: boolean }

/** As it is compared: nobody has two accounts that differ in capitals. */
export const cleanEmail = (email: string): string => {
  const clean = email.trim().toLowerCase();
  return clean.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(clean) ? clean : '';
};
export const LEAST_PASSWORD = 8;
const MOST_PASSWORD = 200;
/** Slow on purpose, and in 16 MB, so that it also runs at the edge. */
const COST = { N: 2 ** 14, r: 8, p: 5 };
const stretch = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, 32, COST, (error, key) => { if (error) reject(error); else resolve(key); });
});
/** Compared with when there is no such account, so that the answer takes as long. */
const NOBODY = `${Buffer.alloc(16).toString('base64url')}.${Buffer.alloc(32).toString('base64url')}`;
/** So many wrong ones are free; each after that has to wait twice as long as the one before. */
const FREE_TRIES = 5;
const LONGEST_WAIT_MS = 15 * 60_000;
const MOST_AT_ONCE = 4;
/** What tries of the key are counted under. No address is without an @. */
const KEY = 'key';
/** So many are remembered. Whoever is to be forgotten here has to be pushed out by as many others first. */
const MOST_REMEMBERED = 100_000;

interface Passkey { person: string; id: string; public_key: Uint8Array; counter: number; transports: string }

export class Auth {
  private checking = 0;
  private rp: { id: string; origin: string; secure: boolean };

  constructor(private db: Database, origin: string, private linkKey: string | null = null) {
    const url = new URL(origin);
    this.rp = { id: url.hostname, origin: url.origin, secure: url.protocol === 'https:' };
  }

  // --- People ------------------------------------------------------------------

  person(id: string): Person | null {
    const row = this.db.query<{ id: string; name: string; email: string; password: string | null; avatar: string; met: number }, [string]>('SELECT id, name, email, password, avatar, met FROM people WHERE id = ? AND left_at IS NULL').get(id);
    if (!row) return null;
    const { met, ...person } = row;
    // Whoever was invited by name alone has none, and their id stands in its place.
    return { ...person, email: row.email === id ? '' : row.email, password: row.password !== null, isNew: !met || !row.name };
  }

  /** The faces that are taken, for a new one that is like none of them. */
  looks = (): string[] => this.db.query<{ avatar: string }, []>('SELECT avatar FROM people WHERE left_at IS NULL AND avatar IS NOT NULL').all().map(({ avatar }) => avatar);

  /** What they go by, and the face they chose. Says which of the two names will not do. */
  setPerson(id: string, name: string, email: string, avatar?: unknown): 'name' | 'email' | null {
    // It is to sign in with, and somebody who was invited may leave that for later.
    const [clean, address] = [name.replace(/\s+/gu, ' ').trim().slice(0, 80), id !== OWNER && !email.trim() ? id : cleanEmail(email)];
    if (!clean) return 'name';
    // A password goes with the address.
    if (address === id && this.person(id)?.password) return 'email';
    if (!address || this.db.query('SELECT 1 FROM people WHERE email = ? AND id <> ?').get(address, id)) return 'email';
    this.db.query(`INSERT INTO people (id, name, email, created_at, avatar) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, email = excluded.email, met = 1`).run(id, clean, address, new Date().toISOString(), newLook(this.looks()));
    this.setLook(id, avatar);
    return null;
  }

  setLook(id: string, avatar: unknown): boolean {
    return isLook(avatar) && this.db.query('UPDATE people SET avatar = ? WHERE id = ?').run(avatar, id).changes > 0;
  }

  async setPassword(id: string, password: string): Promise<boolean> {
    if (password.length < LEAST_PASSWORD || password.length > MOST_PASSWORD) return false;
    const salt = randomBytes(16);
    const key = await stretch(password, salt);
    return this.db.query('UPDATE people SET password = ? WHERE id = ?').run(`${salt.toString('base64url')}.${key.toString('base64url')}`, id).changes > 0;
  }

  dropPassword(id: string): void {
    this.db.query('UPDATE people SET password = NULL WHERE id = ?').run(id);
  }

  passwords(): boolean {
    return this.db.query('SELECT 1 FROM people WHERE password IS NOT NULL').get() !== null;
  }

  /** Whose they are, null when they are wrong, or how long to wait before asking again. */
  async knows(email: string, password: string): Promise<{ person: string } | { wait: number } | null> {
    const address = cleanEmail(email);
    if (!address || !password || password.length > MOST_PASSWORD) return null;
    const wait = this.waits(address) || (this.checking >= MOST_AT_ONCE ? 1000 : 0);
    if (wait) return { wait };
    this.count(address);
    this.checking += 1;
    try {
      const row = this.db.query<{ id: string; password: string | null }, [string]>('SELECT id, password FROM people WHERE email = ?').get(address);
      const [salt, key] = (row?.password ?? NOBODY).split('.').map((part) => Buffer.from(part, 'base64url')) as [Buffer, Buffer];
      if (!timingSafeEqual(await stretch(password, salt), key) || !row?.password) return null;
      this.forget(address);
      return { person: row.id };
    } finally {
      this.checking -= 1;
    }
  }

  /** How long there is no use in trying again. */
  private waits = (what: string): number => Math.max(0, (this.tried(what)?.until ?? 0) - Date.now());

  private tried = (what: string) => this.db.query<{ wrong: number; until: number }, [string]>('SELECT wrong, until FROM tries WHERE what = ?').get(hash(what));

  private forget(what: string): void {
    this.db.query('DELETE FROM tries WHERE what = ?').run(hash(what));
  }

  /** As a wrong one, and before it is looked at, so that many at once do not slip by. */
  private count(what: string): void {
    const wrong = (this.tried(what)?.wrong ?? 0) + 1;
    // Put in anew, so that it is the last to make room.
    this.db.query('INSERT OR REPLACE INTO tries (what, wrong, until) VALUES (?, ?, ?)')
      .run(hash(what), wrong, wrong < FREE_TRIES ? 0 : Date.now() + Math.min(LONGEST_WAIT_MS, 1000 * 2 ** (wrong - FREE_TRIES)));
    // The key is one, and tries of other things are no way to begin with it again.
    this.db.query('DELETE FROM tries WHERE rowid <= (SELECT MAX(rowid) FROM tries) - ? AND what <> ?').run(MOST_REMEMBERED, hash(KEY));
  }

  // --- Getting in ----------------------------------------------------------------

  /** Nobody has an account yet, so whoever this belongs to is still to come. */
  isNew(): boolean {
    return !this.passkeys() && !this.passwords();
  }

  /** Whether it is the key that whoever set this up chose, or how long to wait before asking again. */
  fits(key: string): boolean | { wait: number } {
    if (!this.linkKey) return false;
    const wait = this.waits(KEY);
    if (wait) return { wait };
    this.count(KEY);
    if (hash(key.trim()) !== hash(this.linkKey)) return false;
    this.forget(KEY);
    return true;
  }

  /** A way in for whoever can read the server's own output. */
  makeLink(minutes = LINK_MINUTES, person = OWNER): string {
    const code = secret();
    this.db.query('DELETE FROM links WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO links (hash, expires_at, person) VALUES (?, ?, ?)').run(hash(code), Date.now() + minutes * 60_000, person);
    // After the #, so it stays out of every log on the way.
    return `${this.rp.origin}/login#${code}`;
  }

  /** Whom it lets in. */
  useLink(code: string): string | null {
    return this.db.query<{ person: string }, [string, number]>('DELETE FROM links WHERE hash = ? AND expires_at > ? RETURNING person').get(hash(code), Date.now())?.person ?? null;
  }

  private cookie(token: string, age = SESSION_MS / 1000): string {
    return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${this.rp.secure ? '; Secure' : ''}`;
  }

  startSession(request: Request, person: string): string {
    const token = secret();
    const now = new Date();
    this.db.query('DELETE FROM sessions WHERE expires_at < ?').run(now.getTime());
    this.db.query('INSERT INTO sessions (hash, expires_at, device, created_at, seen_at, person) VALUES (?, ?, ?, ?, ?, ?)')
      .run(hash(token), now.getTime() + SESSION_MS, deviceOf(request.headers.get('user-agent')), now.toISOString(), now.toISOString(), person);
    return this.cookie(token);
  }

  private tokenOf(request: Request): string | null {
    return request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`, 'u'))?.[1] ?? null;
  }

  /** Whose browser this is, by a name that is no secret. */
  sessionOf(request: Request): string | null {
    const token = this.tokenOf(request);
    if (!token) return null;
    const name = hash(token);
    const session = this.db.query<{ seen_at: string | null }, [string, number]>('SELECT seen_at FROM sessions WHERE hash = ? AND expires_at > ?').get(name, Date.now());
    if (!session) return null;
    // Ninety days without a visit end it, not ninety days.
    if (!session.seen_at || Date.now() - Date.parse(session.seen_at) > NOTED_MS) {
      this.db.query("UPDATE sessions SET seen_at = ?, expires_at = ?, device = CASE device WHEN '' THEN ? ELSE device END WHERE hash = ?")
        .run(new Date().toISOString(), Date.now() + SESSION_MS, deviceOf(request.headers.get('user-agent')), name);
    }
    return name.slice(0, 16);
  }

  /** Who is asking, by their id. */
  personOf(request: Request): string | null {
    if (!this.sessionOf(request)) return null;
    return this.db.query<{ person: string }, [string]>('SELECT person FROM sessions WHERE hash = ?').get(hash(this.tokenOf(request)!))?.person ?? null;
  }

  isOwner(request: Request): boolean {
    return this.personOf(request) === OWNER;
  }

  /** Whose browser it is, by the name `sessionOf` gave. */
  personIn(session: string): string | null {
    return this.db.query<{ person: string }, [string, number]>('SELECT person FROM sessions WHERE substr(hash, 1, 16) = ? AND expires_at > ?').get(session, Date.now())?.person ?? null;
  }

  /** The same cookie again, so that the browser keeps it as long as the server does. */
  renewed(request: Request): string {
    return this.cookie(this.tokenOf(request)!);
  }

  sessions(request: Request): Session[] {
    const here = this.sessionOf(request);
    return this.db.query<{ hash: string; device: string; created_at: string | null; seen_at: string | null }, [string | null, number]>(
      'SELECT hash, device, created_at, seen_at FROM sessions WHERE person = ? AND expires_at > ? ORDER BY seen_at DESC',
    ).all(this.personOf(request), Date.now()).map(({ hash: name, device, created_at, seen_at }) => ({ id: name.slice(0, 16), device, createdAt: created_at, seenAt: seen_at, here: name.startsWith(here ?? ' ') }));
  }

  endSession(id: string, person: string): boolean {
    return this.db.query('DELETE FROM sessions WHERE substr(hash, 1, 16) = ? AND person = ?').run(id, person).changes > 0;
  }

  leave(request: Request): string {
    const [session, person] = [this.sessionOf(request), this.personOf(request)];
    if (session && person) this.endSession(session, person);
    return this.cookie('', 0);
  }

  /** A page elsewhere must not be able to use the owner's cookie. */
  sameOrigin(request: Request): boolean {
    const origin = request.headers.get('origin');
    return origin === null || origin === this.rp.origin || origin === new URL(request.url).origin;
  }

  // --- Passkeys ------------------------------------------------------------------

  /** How many there are, or how many are theirs. */
  passkeys(person: string | null = null): number {
    return this.db.query<{ n: number }, [string | null, string | null]>('SELECT COUNT(*) AS n FROM passkeys WHERE ? IS NULL OR person = ?').get(person, person)!.n;
  }

  passkeyList(person: string): PasskeyInfo[] {
    return this.db.query<PasskeyInfo, [string]>('SELECT id, device, created_at AS createdAt FROM passkeys WHERE person = ? ORDER BY created_at').all(person);
  }

  removePasskey(id: string, person: string): void {
    this.db.query('DELETE FROM passkeys WHERE id = ? AND person = ?').run(id, person);
  }

  /** Anyone can ask, so there may be several. */
  private keep(challenge: string): void {
    this.db.query('DELETE FROM challenges WHERE expires_at <= ?').run(Date.now());
    this.db.query('INSERT OR REPLACE INTO challenges (challenge, expires_at) VALUES (?, ?)').run(challenge, Date.now() + 5 * 60_000);
    this.db.query('DELETE FROM challenges WHERE rowid <= (SELECT MAX(rowid) FROM challenges) - ?').run(MOST_REMEMBERED);
  }

  private takeChallenge = (challenge: string): boolean =>
    this.db.query('DELETE FROM challenges WHERE challenge = ? AND expires_at > ? RETURNING 1').get(challenge, Date.now()) !== null;

  /** `site` is what the browser says it is for, in its list of passkeys. */
  async registerOptions(site: string, id: string) {
    const keys = this.db.query<Passkey, [string]>('SELECT * FROM passkeys WHERE person = ?').all(id);
    const person = this.person(id);
    const options = await generateRegistrationOptions({
      rpName: site,
      rpID: this.rp.id,
      userName: person?.email || person?.name || site,
      userDisplayName: person?.name ?? site,
      userID: new TextEncoder().encode(id),
      excludeCredentials: keys.map((key) => ({ id: key.id, transports: JSON.parse(key.transports) })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    this.keep(options.challenge);
    return options;
  }

  async register(response: RegistrationResponseJSON, request: Request, person: string): Promise<boolean> {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response, expectedChallenge: this.takeChallenge, expectedOrigin: this.rp.origin, expectedRPID: this.rp.id, requireUserVerification: false,
    });
    if (!verified || !registrationInfo) return false;
    const { credential } = registrationInfo;
    this.db.query('INSERT INTO passkeys (id, public_key, counter, transports, created_at, device, person) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(credential.id, credential.publicKey, credential.counter, JSON.stringify(credential.transports ?? []), new Date().toISOString(), deviceOf(request.headers.get('user-agent')), person);
    return true;
  }

  async loginOptions() {
    const options = await generateAuthenticationOptions({ rpID: this.rp.id, userVerification: 'preferred' });
    this.keep(options.challenge);
    return options;
  }

  /** Whose passkey it is. */
  async login(response: AuthenticationResponseJSON): Promise<string | null> {
    const key = this.db.query<Passkey, [string]>('SELECT * FROM passkeys WHERE id = ?').get(response.id);
    if (!key) return null;
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response,
      expectedChallenge: this.takeChallenge,
      expectedOrigin: this.rp.origin,
      expectedRPID: this.rp.id,
      requireUserVerification: false,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    });
    if (!verified) return null;
    this.db.query('UPDATE passkeys SET counter = ? WHERE id = ?').run(authenticationInfo.newCounter, key.id);
    return key.person;
  }

  // --- Agents --------------------------------------------------------------------

  agents(): Agent[] {
    return this.db.query<AgentRow, []>(`SELECT ${COLUMNS} FROM agents ORDER BY created_at`).all().map(toAgent);
  }

  agent = (id: string): Agent | null => this.agents().find((agent) => agent.id === id) ?? null;

  /** The key is shown once; only its hash stays. */
  addAgent(name: string, may: Permission, spaces: string[] | null = null): { agent: Agent; key: string } | null {
    const clean = cleanName(name);
    if (!clean || !isLeave({ may, spaces })) return null;
    if (this.db.query('SELECT 1 FROM agents WHERE name = ?').get(clean)) return null;
    const key = secret('ink_');
    const agent: Agent = { id: crypto.randomUUID(), name: clean, may, without: [], asks: null, spaces, createdAt: new Date().toISOString(), seenAt: null };
    this.db.query('INSERT INTO agents (id, name, hash, may, spaces, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(agent.id, clean, hash(key), may, spaces && JSON.stringify(spaces), agent.createdAt);
    return { agent, key };
  }

  /** The agent that goes by `name`, made when there is none. It has no key of its own: see oauth.ts. */
  agentNamed(name: string, may: Permission, spaces: string[] | null = null): Agent | null {
    const known = this.agents().find((agent) => agent.name === cleanName(name));
    if (!known) return this.addAgent(name, may, spaces)?.agent ?? null;
    // What was taken from it stays taken, unless it is given another level now.
    const { without, asks } = known.may === may ? known : { without: [], asks: null };
    return this.allowAgent(known.id, { may, without, asks, spaces }) ? { ...known, may, without, asks, spaces } : null;
  }

  /** A new key for the one of this name, which stays in the spaces it was put in. The key it had before is good no more. */
  keyFor(name: string, may: Permission): string | null {
    const agent = this.agentNamed(name, may, this.agents().find((one) => one.name === cleanName(name))?.spaces ?? null);
    if (!agent) return null;
    const key = secret('ink_');
    this.db.query('UPDATE agents SET hash = ? WHERE id = ?').run(hash(key), agent.id);
    return key;
  }

  allowAgent(id: string, leave: Leave): boolean {
    const agent = this.agents().find((entry) => entry.id === id);
    if (!agent || !isLeave(leave)) return false;
    const { may, without, asks, spaces } = { ...agent, ...Object.fromEntries(Object.entries(leave).filter(([, value]) => value !== undefined)) } as Agent;
    this.db.query('UPDATE agents SET may = ?, without = ?, asks = ?, spaces = ? WHERE id = ?').run(may, without.length ? JSON.stringify([...new Set(without)]) : null, asks && JSON.stringify([...new Set(asks)]), spaces && JSON.stringify(spaces), id);
    return true;
  }

  removeAgent(id: string): void {
    this.db.query('DELETE FROM agents WHERE id = ?').run(id);
    this.db.query('DELETE FROM oauth_tokens WHERE agent = ?').run(id);
    this.db.query('DELETE FROM seen WHERE agent = ?').run(id);
    this.db.query('DELETE FROM wants WHERE agent = ?').run(id);
    this.db.query('DELETE FROM once WHERE agent = ?').run(id);
    this.db.query('DELETE FROM takeouts WHERE agent = ?').run(id);
  }

  agentOf(request: Request): Agent | null {
    const key = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/iu)?.[1];
    if (!key) return null;
    const now = new Date();
    const row = this.db.query<AgentRow, [string, number]>(
      `SELECT ${COLUMNS} FROM agents WHERE hash = ?1 OR id = (SELECT agent FROM oauth_tokens WHERE hash = ?1 AND kind = 'access' AND expires_at > ?2)`,
    ).get(hash(key), now.getTime());
    if (!row) return null;
    const seenAt = now.toISOString();
    // One that asks a hundred things is not written down a hundred times.
    if (!row.seenAt || now.getTime() - Date.parse(row.seenAt) > NOTED_MS) this.db.query('UPDATE agents SET seen_at = ? WHERE id = ?').run(seenAt, row.id);
    return toAgent({ ...row, seenAt });
  }
}
