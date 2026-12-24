// Telling an agent that waits at an address of its own: a signed POST for each
// event, as MCP Events and Standard Webhooks have it. Who may be told what is
// events.ts; here is where to, how often to try, and that the address wants it.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import { hash } from './auth.ts';
import type { Database } from './db.ts';
import { isInside, leadsOut, namesAreElsewhere } from './face.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SHORTEST = 5 * MINUTE;
const USUAL = 60 * MINUTE;
const MOST = 20;
const LIMIT = 64 * 1024;
const PATIENCE = 8_000;
/** Between one try and the next. After the last it is given up. */
const WAITS = [5_000, 30_000, 2 * MINUTE, 8 * MINUTE];
const SECRET = /^whsec_([A-Za-z0-9+/]+={0,2})$/u;

export type Send = (url: string, headers: Record<string, string>, body: string | Uint8Array<ArrayBuffer>) => Promise<{ status: number; text: string }>;
export type Trouble = 'connection_refused' | 'timeout' | 'tls_error' | 'http_4xx' | 'http_5xx' | 'challenge_failed';
export interface Hook { id: string; agent: string; name: string; wanted: Record<string, unknown>; url: string; secret: string; /** The last place in the log it has been told of. */ told: number }
interface Row extends Omit<Hook, 'wanted'> { wanted: string; expires_at: number }
interface Health { active: boolean; lastDeliveryAt: string | null; lastError: Trouble | null; failedSince?: string }
export const REVOKED = { code: -32024, message: 'Forbidden', data: { reason: 'Access revoked' } };
export class HookError extends Error {
  constructor(readonly trouble: Trouble) { super(trouble); }
}

/** The same whatever order its keys come in. */
const canonical = (value: unknown): string => (Array.isArray(value) ? `[${value.map(canonical).join()}]`
  : value && typeof value === 'object' ? `{${Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => `${JSON.stringify(key)}:${canonical(one)}`).join()}}`
    : JSON.stringify(value));

export const isSecret = (value: unknown): value is string => {
  const size = Buffer.from(typeof value === 'string' ? value.match(SECRET)?.[1] ?? '' : '', 'base64').length;
  return size >= 24 && size <= 64;
};
export const isAddress = (value: unknown): value is string => {
  const url = typeof value === 'string' && value.length <= 2000 ? URL.parse(value) : null;
  return url?.protocol === 'https:' && !url.username && !url.password && !url.hash;
};

/**
 * Out into the world only. The name is looked up here and the call goes to what
 * was found, so it cannot lead somewhere else between the two.
 */
export const sendOut: Send = async (address, headers, body) => {
  if (!(await leadsOut(address))) throw new HookError('connection_refused');
  const url = new URL(address);
  const name = url.hostname;
  if (!namesAreElsewhere() && !isIP(name.replace(/^\[|\]$/gu, ''))) {
    const found = await lookup(name).catch(() => null);
    if (!found || isInside(found.address)) throw new HookError('connection_refused');
    url.hostname = found.family === 6 ? `[${found.address}]` : found.address;
  }
  try {
    const response = await fetch(url, {
      method: 'POST', redirect: 'manual', body, signal: AbortSignal.timeout(PATIENCE),
      headers: { ...headers, Host: new URL(address).host }, tls: { serverName: name },
    } as RequestInit);
    return { status: response.status, text: Number(response.headers.get('content-length') ?? 0) > LIMIT ? '' : (await response.text()).slice(0, LIMIT) };
  } catch (error) {
    const { name: kind, code = '' } = error as Error & { code?: string };
    throw new HookError(kind === 'TimeoutError' ? 'timeout' : /CERT|TLS|SSL/u.test(code) ? 'tls_error' : 'connection_refused');
  }
};

export class Hooks {
  private busy = new Set<string>();
  private health = new Map<string, Health>();
  /** Those waiting to try again, and how to wake them. */
  private naps = new Map<string, () => void>();
  /** Addresses that said yes, for this agent. */
  private wanted = new Map<string, number>();
  private asked: number[] = [];

  constructor(
    private db: Database,
    /** What is next for this hook: an event, nothing up to a place in the log, or null when it may not be told any more. */
    private next: (hook: Hook) => { event: { eventId: string } & Record<string, unknown> | null; at: number } | null,
    private reached: (hook: Hook, at: number) => void,
    private changed: () => void,
    private send: Send = sendOut,
    private waits: number[] = WAITS,
  ) {}

  /** Whether somebody is being told, or will be tried again. */
  get going(): boolean { return this.busy.size > 0 || this.naps.size > 0; }

  private read = (row: Row | null): Hook | null => {
    if (!row) return null;
    const { expires_at, ...hook } = row;
    if (expires_at > Date.now()) return { ...hook, wanted: JSON.parse(row.wanted) as Record<string, unknown> };
    this.drop(row.id);
    return null;
  };

  private get = (id: string) => this.read(this.db.query<Row, [string]>('SELECT * FROM hooks WHERE id = ?').get(id));

  all = (): Hook[] => this.db.query<Row, []>('SELECT * FROM hooks').all().map(this.read).filter((hook) => hook !== null);

  ends = (): number[] => this.db.query<{ expires_at: number }, []>('SELECT expires_at FROM hooks').all().map(({ expires_at }) => expires_at);

  /** Whether word reaches it, as far as anybody knows. */
  works = (id: string): boolean => this.health.get(id)?.active !== false;

  idOf = (agent: string, url: string, name: string, wanted: object) => `sub_${hash(canonical([agent, url, name, wanted])).slice(0, 24)}`;

  private drop(id: string): boolean {
    this.health.delete(id);
    const gone = this.db.query('DELETE FROM hooks WHERE id = ? RETURNING id').get(id) !== null;
    this.naps.get(id)?.();
    return gone;
  }

  private post({ id, secret, url }: Pick<Hook, 'id' | 'secret' | 'url'>, message: string, body: string) {
    const at = String(Math.floor(Date.now() / 1000));
    const signed = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${message}.${at}.${body}`).digest('base64');
    return this.send(url, { 'Content-Type': 'application/json', 'User-Agent': 'Inkstone', 'webhook-id': message, 'webhook-timestamp': at, 'webhook-signature': `v1,${signed}`, 'X-MCP-Subscription-Id': id }, body);
  }

  /** Nobody is written to who did not say they want it. */
  private async verify(hook: Hook): Promise<void> {
    const key = `${hook.agent} ${hook.url}`;
    if ((this.wanted.get(key) ?? 0) > Date.now()) return;
    this.asked = this.asked.filter((at) => at > Date.now() - MINUTE);
    if (this.asked.push(Date.now()) > 30) throw new HookError('timeout');
    const challenge = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
    const { status, text } = await this.post(hook, `msg_verification_${crypto.randomUUID()}`, JSON.stringify({ type: 'verification', challenge }));
    if (status >= 500) throw new HookError('http_5xx');
    if (status < 200 || status >= 300) throw new HookError('http_4xx');
    let said = '';
    try { said = String((JSON.parse(text) as { challenge?: unknown }).challenge ?? ''); } catch { /* not what was asked for */ }
    const [a, b] = [Buffer.from(said), Buffer.from(challenge)];
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HookError('challenge_failed');
    this.wanted.set(key, Date.now() + DAY);
  }

  full = (agent: string, id: string) => !this.get(id) && this.all().filter((hook) => hook.agent === agent).length >= MOST ? MOST : null;

  /** Begins to tell, or goes on for longer. `ttl`: how long it asks for, null for ever. */
  async add(hook: Hook, ttl: number | null | undefined): Promise<{ id: string; until: string; told: number; status: Health | null }> {
    const before = this.get(hook.id);
    await this.verify(hook);
    const until = Date.now() + Math.min(DAY, Math.max(SHORTEST, ttl === null ? DAY : ttl ?? USUAL));
    const told = this.get(hook.id)?.told ?? hook.told;
    this.db.query(`INSERT INTO hooks (id, agent, name, wanted, url, secret, told, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET secret = excluded.secret, expires_at = excluded.expires_at`)
      .run(hook.id, hook.agent, hook.name, JSON.stringify(hook.wanted), hook.url, hook.secret, told, until);
    const status = before && (this.health.get(hook.id) ?? null);
    if (status && !status.active) this.health.set(hook.id, { ...status, active: true });
    this.naps.get(hook.id)?.();
    void this.run(hook.id);
    this.changed();
    return { id: hook.id, until: new Date(until).toISOString(), told, status };
  }

  remove(id: string): boolean {
    const gone = this.drop(id);
    if (gone) this.changed();
    return gone;
  }

  /** Something happened, or the server is back. */
  wake(): void { for (const { id } of this.all()) void this.run(id); }

  /** It may not be told any more, and hears that as the last thing. */
  end(hook: Hook, error: object): void {
    if (!this.remove(hook.id)) return;
    void this.post(hook, `msg_terminated_${crypto.randomUUID()}`, JSON.stringify({ type: 'terminated', error })).catch(() => undefined);
  }

  private nap = (id: string, ms: number) => new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); this.naps.delete(id); resolve(); };
    const timer = setTimeout(done, ms);
    timer.unref?.();
    this.naps.set(id, done);
  });

  /** One after another and in order, so what was told last is as far as it got. */
  private async run(id: string): Promise<void> {
    if (this.busy.has(id)) return;
    this.busy.add(id);
    try {
      for (let hook = this.get(id); hook; hook = this.get(id)) {
        const next = this.next(hook);
        if (!next) { this.end(hook, REVOKED); return; }
        if (next.event && await this.deliver(hook, next.event)) this.reached(hook, next.at);
        if (next.at > hook.told) this.db.query('UPDATE hooks SET told = ?1 WHERE id = ?2 AND told < ?1').run(next.at, id);
        if (!next.event) return;
      }
    } catch (error) {
      console.error('hook', error);
    } finally {
      this.busy.delete(id);
    }
  }

  private async deliver(hook: Hook, event: { eventId: string } & Record<string, unknown>): Promise<boolean> {
    // One name for the message and for the event, this hook's own: some look at the one, some at the other.
    const message = `evt_${hash(`${hook.id} ${event.eventId}`).slice(0, 32)}`;
    const body = JSON.stringify({ ...event, eventId: message });
    for (let tries = 0; ; tries++) {
      // Stopped, renewed with another secret, or not wanted any more.
      const now = this.get(hook.id);
      if (!now) return false;
      let trouble: Trouble;
      try {
        const { status } = await this.post(now, message, body);
        if (status >= 200 && status < 300) {
          const was = this.works(hook.id);
          this.health.set(hook.id, { active: true, lastDeliveryAt: new Date().toISOString(), lastError: null });
          if (!was) this.changed();
          return true;
        }
        trouble = status >= 500 ? 'http_5xx' : 'http_4xx';
        // It has seen this one, and does not want it.
        if (status === 410 || status === 413) return false;
      } catch (error) {
        trouble = error instanceof HookError ? error.trouble : 'connection_refused';
      }
      const before = this.health.get(hook.id);
      this.health.set(hook.id, { active: false, lastDeliveryAt: before?.lastDeliveryAt ?? null, lastError: trouble, failedSince: before?.failedSince ?? new Date().toISOString() });
      if (before?.active !== false) this.changed();
      if (tries >= this.waits.length) return false;
      await this.nap(hook.id, this.waits[tries]!);
    }
  }
}
