// How an app that speaks MCP is let in without a key being copied: it sends the
// owner here, the owner says yes and how much it may do, and it comes back with
// tokens of its own. OAuth 2.1 as MCP asks for it: public clients, PKCE, and a
// client that is either an address with its own description (CIMD) or one that
// registered itself (DCR).

import { createHash } from 'node:crypto';

import { cleanName, hash, secret, type Agent, type Auth, type Permission } from './auth.ts';
import type { Database } from './db.ts';
import { askOut } from './face.ts';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const CODE_MS = 10 * 60_000;
const ACCESS_MS = DAY;
const REFRESH_MS = 180 * DAY;
/** An answer can get lost on the way; the token before it still works this long. */
const GRACE_MS = 2 * 60_000;
const MOST_CLIENTS = 500;
const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;
/** Schemes a browser would run or open itself. */
const NOT_AN_APP = /^(?:https?|javascript|data|vbscript|file|blob|about|view-source|ws|wss|ftp|mailto|tel|sms):$/iu;

interface Client { id: string; name: string; redirects: string[] }
interface Code { client: string; redirect: string; challenge: string; agent: string; until: number }

/** What the app put in the address when it sent the owner here. */
export type AskedFor = Record<string, string>;
export interface Look { name: string; host: string; local: boolean; may: Permission | null; spaces: string[] | null }

const isRedirect = (address: string) => {
  const url = URL.parse(address);
  if (!url || url.hash) return false;
  return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.test(url.hostname)) || !NOT_AN_APP.test(url.protocol);
};

/** The same place. A program on this computer takes whatever port is free. */
function leadsBack(asked: string, known: string[]): boolean {
  if (!isRedirect(asked)) return false;
  if (known.includes(asked)) return true;
  const url = new URL(asked);
  if (url.protocol !== 'http:' || !LOCAL.test(url.hostname)) return false;
  return known.some((one) => {
    const other = URL.parse(one);
    return other?.protocol === 'http:' && other.hostname === url.hostname && other.pathname === url.pathname && other.search === url.search;
  });
}

const json = (value: object, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
const wrong = (error: string, description: string, status = 400) => json({ error, error_description: description }, status);

export class OAuth {
  private described = new Map<string, { client: Client; until: number }>();
  readonly resource: string;

  constructor(private db: Database, private auth: Auth, private origin: string, private site: () => string) {
    this.resource = `${origin}/mcp`;
  }

  /** What to say to whoever comes without a token, so that they find the way. */
  challenge(tried: boolean): string {
    return `Bearer resource_metadata="${this.origin}/.well-known/oauth-protected-resource/mcp"${tried ? ', error="invalid_token"' : ''}`;
  }

  // --- What there is ------------------------------------------------------------------

  describe(path: string): Response | null {
    if (/^\/\.well-known\/oauth-protected-resource(?:\/mcp\/?)?$/u.test(path)) {
      return json({ resource: this.resource, resource_name: this.site(), authorization_servers: [this.origin], bearer_methods_supported: ['header'] });
    }
    // Some look for it under the path of the server they came for.
    if (/^\/\.well-known\/(?:oauth-authorization-server|openid-configuration)(?:\/mcp\/?)?$/u.test(path)) {
      return json({
        issuer: this.origin,
        authorization_endpoint: `${this.origin}/authorize`,
        token_endpoint: `${this.origin}/oauth/token`,
        registration_endpoint: `${this.origin}/oauth/register`,
        revocation_endpoint: `${this.origin}/oauth/revoke`,
        response_types_supported: ['code'],
        response_modes_supported: ['query'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        revocation_endpoint_auth_methods_supported: ['none'],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
      });
    }
    return null;
  }

  // --- Who asks -------------------------------------------------------------------------

  private register(asked: { client_name?: unknown; redirect_uris?: unknown }): Response {
    const redirects = Array.isArray(asked.redirect_uris) ? asked.redirect_uris.map(String) : [];
    if (!redirects.length || redirects.length > 20 || redirects.some((one) => one.length > 2000 || !isRedirect(one))) return wrong('invalid_redirect_uri', 'redirect_uris has to list https or loopback addresses.');
    const client = { id: secret('app_'), name: cleanName(String(asked.client_name ?? '')), redirects };
    // Anyone may register. The ones nobody ever said yes to make room.
    this.db.query('DELETE FROM oauth_clients WHERE created_at < ? AND id NOT IN (SELECT client FROM oauth_tokens) AND (SELECT COUNT(*) FROM oauth_clients) > ?')
      .run(new Date(Date.now() - DAY).toISOString(), MOST_CLIENTS);
    if (this.db.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM oauth_clients').get()!.n > MOST_CLIENTS * 4) return wrong('temporarily_unavailable', 'Too many apps registered today.', 503);
    this.db.query('INSERT INTO oauth_clients (id, name, redirects, created_at) VALUES (?, ?, ?, ?)').run(client.id, client.name, JSON.stringify(redirects), new Date().toISOString());
    return json({
      client_id: client.id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: client.name, redirect_uris: redirects,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none',
    }, 201);
  }

  private async client(id: string): Promise<Client | null> {
    if (!/^https:\/\//iu.test(id)) {
      const row = this.db.query<{ name: string; redirects: string }, [string]>('SELECT name, redirects FROM oauth_clients WHERE id = ?').get(id);
      return row ? { id, name: row.name, redirects: JSON.parse(row.redirects) as string[] } : null;
    }
    const known = this.described.get(id);
    if (known && known.until > Date.now()) return known.client;
    if (id.length > 1000 || new URL(id).pathname === '/') return null;
    try {
      const response = await askOut(id, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
      const text = response?.ok && Number(response.headers.get('content-length') ?? 0) < 64 * 1024 ? await response.text() : '';
      if (!text || text.length > 64 * 1024) return null;
      const said = JSON.parse(text) as { client_id?: string; client_name?: string; redirect_uris?: string[] };
      if (said.client_id !== id || !Array.isArray(said.redirect_uris)) return null;
      const client = { id, name: cleanName(String(said.client_name ?? '')), redirects: said.redirect_uris.map(String) };
      this.described.set(id, { client, until: Date.now() + HOUR });
      while (this.described.size > 200) this.described.delete(this.described.keys().next().value!);
      return client;
    } catch {
      return null;
    }
  }

  // --- What the owner sees and says ---------------------------------------------------------

  private async read(asked: AskedFor): Promise<{ client: Client; redirect: string } | { problem: 'app' | 'address' | 'request' }> {
    const client = await this.client(asked.client_id ?? '');
    if (!client) return { problem: 'app' };
    const redirect = asked.redirect_uri ?? (client.redirects.length === 1 ? client.redirects[0]! : '');
    if (!leadsBack(redirect, client.redirects)) return { problem: 'address' };
    if (asked.response_type !== 'code' || asked.code_challenge_method !== 'S256' || !/^[\w-]{43}$/u.test(asked.code_challenge ?? '') || !this.isOurs(asked.resource)) return { problem: 'request' };
    return { client, redirect };
  }

  /** Clients differ in whether they name the server or its endpoint. */
  private isOurs = (resource: string | undefined | null) => !resource || [this.resource, this.origin].includes(resource.replace(/\/$/u, ''));

  private nameOf = (client: Client, redirect: string) => client.name || (/^https:/u.test(client.id) ? new URL(client.id).hostname : new URL(redirect).hostname) || 'Agent';

  async look(asked: AskedFor): Promise<Look | { problem: string }> {
    const found = await this.read(asked);
    if ('problem' in found) return found;
    const url = new URL(found.redirect);
    const name = this.nameOf(found.client, found.redirect);
    const known = this.auth.agents().find((agent) => agent.name === name);
    return {
      name, local: LOCAL.test(url.hostname) || !/^https?:$/u.test(url.protocol), host: url.hostname || url.protocol.slice(0, -1),
      may: known?.may ?? null, spaces: known?.spaces ?? null,
    };
  }

  /** Where the owner's browser goes next. `may` is null for a no. */
  async answer(asked: AskedFor, name: string, may: Permission | null, spaces: string[] | null = null): Promise<{ to: string } | { problem: string }> {
    const found = await this.read(asked);
    if ('problem' in found) return found;
    const to = new URL(found.redirect);
    if (asked.state !== undefined) to.searchParams.set('state', asked.state);
    to.searchParams.set('iss', this.origin);
    if (!may) {
      to.searchParams.set('error', 'access_denied');
      return { to: to.href };
    }
    const agent = this.auth.agentNamed(name || this.nameOf(found.client, found.redirect), may, spaces);
    if (!agent) return { problem: 'name' };
    const code = secret();
    this.db.query('DELETE FROM oauth_codes WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO oauth_codes (hash, client, redirect, challenge, agent, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(hash(code), found.client.id, found.redirect, asked.code_challenge!, agent.id, Date.now() + CODE_MS);
    to.searchParams.set('code', code);
    return { to: to.href };
  }

  // --- Tokens -----------------------------------------------------------------------------------

  private issue(agent: string, client: string): Response {
    const [access, refresh] = [secret('inkt_'), secret('inkr_')];
    const now = Date.now();
    this.db.query('DELETE FROM oauth_tokens WHERE expires_at < ?').run(now);
    const add = this.db.query('INSERT INTO oauth_tokens (hash, kind, agent, client, expires_at) VALUES (?, ?, ?, ?, ?)');
    add.run(hash(access), 'access', agent, client, now + ACCESS_MS);
    add.run(hash(refresh), 'refresh', agent, client, now + REFRESH_MS);
    return json({ access_token: access, token_type: 'Bearer', expires_in: ACCESS_MS / 1000, refresh_token: refresh });
  }

  private token(asked: URLSearchParams): Response {
    const client = asked.get('client_id') ?? '';
    if (!this.isOurs(asked.get('resource'))) return wrong('invalid_target', 'There is nothing by that address here.');
    if (asked.get('grant_type') === 'authorization_code') {
      // Taken as it is looked at, so that it is good once.
      const code = this.db.query<Code, [string]>('DELETE FROM oauth_codes WHERE hash = ? RETURNING client, redirect, challenge, agent, expires_at AS until')
        .get(hash(asked.get('code') ?? ''));
      if (!code || code.until < Date.now() || (client && code.client !== client)) return wrong('invalid_grant', 'The code is not valid, or not any more.');
      if (asked.get('redirect_uri') && asked.get('redirect_uri') !== code.redirect) return wrong('invalid_grant', 'redirect_uri is not the one the code went to.');
      const proof = createHash('sha256').update(asked.get('code_verifier') ?? '').digest('base64url');
      if (proof !== code.challenge) return wrong('invalid_grant', 'code_verifier does not match.');
      return this.auth.agents().some((agent) => agent.id === code.agent) ? this.issue(code.agent, code.client) : wrong('invalid_grant', 'The owner took this back.');
    }
    if (asked.get('grant_type') === 'refresh_token') {
      const key = hash(asked.get('refresh_token') ?? '');
      const known = this.db.query<{ agent: string; client: string }, [string, number]>("SELECT agent, client FROM oauth_tokens WHERE hash = ? AND kind = 'refresh' AND expires_at > ?").get(key, Date.now());
      if (!known || (client && known.client !== client)) return wrong('invalid_grant', 'The refresh token is not valid, or not any more.');
      this.db.query('UPDATE oauth_tokens SET expires_at = min(expires_at, ?) WHERE hash = ?').run(Date.now() + GRACE_MS, key);
      return this.issue(known.agent, known.client);
    }
    return wrong('unsupported_grant_type', 'authorization_code or refresh_token.');
  }

  /** `/oauth/…`: what apps call themselves, without the owner. */
  async handle(request: Request, action: string | undefined): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type, mcp-protocol-version', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (Number(request.headers.get('content-length') ?? 0) > 64 * 1024) return wrong('invalid_request', 'Too long.', 413);
    if (action === 'register') return this.register((await request.json().catch(() => ({}))) as object);
    const asked = new URLSearchParams(await request.text());
    if (action === 'token') return this.token(asked);
    if (action === 'revoke') {
      this.db.query('DELETE FROM oauth_tokens WHERE hash = ?').run(hash(asked.get('token') ?? ''));
      return json({});
    }
    return new Response(null, { status: 404 });
  }
}

export type { Agent };
