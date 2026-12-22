// One owner. The first way in is a link the server prints, good once and for
// ten minutes; after that, a passkey. Agents have names and keys of their own.

import type { Database } from 'bun:sqlite';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server';

const DAY = 24 * 60 * 60_000;
const SESSION_MS = 90 * DAY;
export const LINK_MINUTES = 10;
const COOKIE = 'inkstone';

export type Permission = 'read' | 'write' | 'publish';
const LEVELS: Permission[] = ['read', 'write', 'publish'];
export interface Agent { id: string; name: string; may: Permission; createdAt: string; seenAt: string | null }

const secret = (prefix = '') => prefix + Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
const hash = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex');

interface Passkey { id: string; public_key: Uint8Array; counter: number; transports: string }

export class Auth {
  /** What a passkey was asked to sign, and until when. Anyone can ask, so there may be several. */
  private challenges = new Map<string, number>();
  private rp: { id: string; origin: string; secure: boolean };

  constructor(private db: Database, origin: string) {
    const url = new URL(origin);
    this.rp = { id: url.hostname, origin: url.origin, secure: url.protocol === 'https:' };
  }

  // --- The owner ---------------------------------------------------------------

  /** A way in for whoever can read the server's own output. */
  makeLink(minutes = LINK_MINUTES): string {
    const code = secret();
    this.db.query('DELETE FROM links WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO links (hash, expires_at) VALUES (?, ?)').run(hash(code), Date.now() + minutes * 60_000);
    // After the #, so it stays out of every log on the way.
    return `${this.rp.origin}/login#${code}`;
  }

  useLink(code: string): boolean {
    const used = this.db.query('DELETE FROM links WHERE hash = ? AND expires_at > ? RETURNING hash').get(hash(code), Date.now());
    return used !== null;
  }

  startSession(): string {
    const token = secret();
    this.db.query('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO sessions (hash, expires_at) VALUES (?, ?)').run(hash(token), Date.now() + SESSION_MS);
    return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${this.rp.secure ? '; Secure' : ''}`;
  }

  private sessionOf(request: Request): string | null {
    const token = request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`, 'u'))?.[1];
    return token ? hash(token) : null;
  }

  isOwner(request: Request): boolean {
    const session = this.sessionOf(request);
    return session !== null && this.db.query('SELECT 1 FROM sessions WHERE hash = ? AND expires_at > ?').get(session, Date.now()) !== null;
  }

  endSession(request: Request): string {
    const session = this.sessionOf(request);
    if (session) this.db.query('DELETE FROM sessions WHERE hash = ?').run(session);
    return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }

  /** A page elsewhere must not be able to use the owner's cookie. */
  sameOrigin(request: Request): boolean {
    const origin = request.headers.get('origin');
    return origin === null || origin === this.rp.origin || origin === new URL(request.url).origin;
  }

  // --- Passkeys ------------------------------------------------------------------

  passkeys(): number {
    return this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM passkeys').get()!.n;
  }

  private keep(challenge: string): void {
    this.challenges.set(challenge, Date.now() + 5 * 60_000);
    while (this.challenges.size > 1000) this.challenges.delete(this.challenges.keys().next().value!);
  }

  private takeChallenge = (challenge: string): boolean => {
    const until = this.challenges.get(challenge) ?? 0;
    this.challenges.delete(challenge);
    return until > Date.now();
  };

  async registerOptions(name: string) {
    const keys = this.db.query<Passkey, []>('SELECT * FROM passkeys').all();
    const options = await generateRegistrationOptions({
      rpName: name,
      rpID: this.rp.id,
      userName: name,
      userID: new TextEncoder().encode('owner'),
      excludeCredentials: keys.map((key) => ({ id: key.id, transports: JSON.parse(key.transports) })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    });
    this.keep(options.challenge);
    return options;
  }

  async register(response: RegistrationResponseJSON): Promise<boolean> {
    const { verified, registrationInfo } = await verifyRegistrationResponse({
      response, expectedChallenge: this.takeChallenge, expectedOrigin: this.rp.origin, expectedRPID: this.rp.id, requireUserVerification: false,
    });
    if (!verified || !registrationInfo) return false;
    const { credential } = registrationInfo;
    this.db.query('INSERT INTO passkeys (id, public_key, counter, transports, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(credential.id, credential.publicKey, credential.counter, JSON.stringify(credential.transports ?? []), new Date().toISOString());
    return true;
  }

  async loginOptions() {
    const options = await generateAuthenticationOptions({ rpID: this.rp.id, userVerification: 'preferred' });
    this.keep(options.challenge);
    return options;
  }

  async login(response: AuthenticationResponseJSON): Promise<boolean> {
    const key = this.db.query<Passkey, [string]>('SELECT * FROM passkeys WHERE id = ?').get(response.id);
    if (!key) return false;
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response,
      expectedChallenge: this.takeChallenge,
      expectedOrigin: this.rp.origin,
      expectedRPID: this.rp.id,
      requireUserVerification: false,
      credential: { id: key.id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
    });
    if (verified) this.db.query('UPDATE passkeys SET counter = ? WHERE id = ?').run(authenticationInfo.newCounter, key.id);
    return verified;
  }

  // --- Agents --------------------------------------------------------------------

  agents(): Agent[] {
    return this.db.query<Agent, []>('SELECT id, name, may, created_at AS createdAt, seen_at AS seenAt FROM agents ORDER BY created_at').all();
  }

  /** The key is shown once; only its hash stays. */
  addAgent(name: string, may: Permission): { agent: Agent; key: string } | null {
    const clean = name.trim().slice(0, 40);
    // `owner` and `server` are how the log names other hands.
    if (!clean || /^(?:owner|server)$/iu.test(clean) || !LEVELS.includes(may)) return null;
    if (this.db.query('SELECT 1 FROM agents WHERE name = ?').get(clean)) return null;
    const key = secret('ink_');
    const agent: Agent = { id: crypto.randomUUID(), name: clean, may, createdAt: new Date().toISOString(), seenAt: null };
    this.db.query('INSERT INTO agents (id, name, hash, may, created_at) VALUES (?, ?, ?, ?, ?)').run(agent.id, clean, hash(key), may, agent.createdAt);
    return { agent, key };
  }

  allowAgent(id: string, may: Permission): boolean {
    return LEVELS.includes(may) && this.db.query('UPDATE agents SET may = ? WHERE id = ?').run(may, id).changes > 0;
  }

  removeAgent(id: string): void {
    this.db.query('DELETE FROM agents WHERE id = ?').run(id);
  }

  agentOf(request: Request): Agent | null {
    const key = request.headers.get('authorization')?.match(/^Bearer\s+(ink_\S+)$/u)?.[1];
    if (!key) return null;
    return this.db.query<Agent, [string, string]>(
      'UPDATE agents SET seen_at = ? WHERE hash = ? RETURNING id, name, may, created_at AS createdAt, seen_at AS seenAt',
    ).get(new Date().toISOString(), hash(key));
  }
}

export const may = (agent: Agent, need: Permission) => LEVELS.indexOf(agent.may) >= LEVELS.indexOf(need);
