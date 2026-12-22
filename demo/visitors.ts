// The demo for everybody at once: whoever opens it has a library of their own,
// copied from the demo, and it is deleted when they stay away. Nobody sees what
// another writes. Without a cookie there is only the demo itself, to be read.

import * as sqlite from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { createApp, type App, type Pages } from '../src/server/app.ts';
import { hash, OWNER } from '../src/server/auth.ts';
import { Backups } from '../src/server/backup.ts';
import type { Config } from '../src/server/config.ts';
import type { Coming } from '../src/server/files.ts';
import { SETTINGS } from '../src/shared/model.ts';
import { Folder, openDatabase, sockets, type Peer } from '../src/server/machine.ts';
import { Colleague } from './colleague.ts';
import { fill } from './fill.ts';
import { FIRST } from './library.ts';
import { readyHere } from './ready.ts';

const MB = 1024 * 1024;
const HOUR = 60 * 60_000;
const COOKIE = 'inkstone-demo';

export interface Limits {
  /** How long a library waits for whoever left it. */
  hours: number;
  /** How many there are at most, and how many are held ready. */
  visitors: number;
  open: number;
  /** New ones for one address in an hour. */
  each: number;
  /** What widgets and readings put together may take, and what they write. Files of their own nobody can put in. */
  code: number;
  writing: number;
  /** The header that whatever stands in front puts a visitor's address in. Without one, whoever connects is the visitor. */
  addressIn: string | null;
}
const LIMITS: Limits = { hours: 24, visitors: 300, open: 60, each: 20, code: 6 * MB, writing: 8 * MB, addressIn: null };
/** Whoever was here this lately is not sent away for somebody new. */
const LATELY = HOUR;
/** Copies of a library that are kept beside it. */
const BACKUPS = 2;
/** One that is closed again so soon would only be opened again. */
const RESTS = 2 * 60_000;

/** The demo's own files lie in one place for all, and nobody can change them. Only what the server made for a visitor is kept beside: the code of widgets, and readings. */
class Shelf extends Folder {
  constructor(private own: string, private shared: Folder, private limits: Limits) { super(own); }
  private last: Promise<unknown> = Promise.resolve();
  /** One after another, or each of many at once would find the same room. */
  override take(body: ReadableStream<Uint8Array>, limit: number): Promise<Coming | null> {
    const next = this.last.then(() => this.takeOne(body, limit));
    this.last = next.catch(() => undefined);
    return next;
  }
  private async takeOne(body: ReadableStream<Uint8Array>, limit: number): Promise<Coming | null> {
    const room = this.limits.code - this.taken();
    return room > 0 ? super.take(body, Math.min(limit, room)) : null;
  }
  /** With those that came whole and have no name yet. */
  private taken(): number {
    const sizes = readdirSync(this.own).map((name) => statSync(join(this.own, name), { throwIfNoEntry: false })?.size);
    // One got its name between the two looks, and would count for nothing.
    return sizes.includes(undefined) ? this.taken() : sizes.reduce<number>((sum, size) => sum + size!, 0);
  }
  override read = async (name: string, part?: [number, number]) => await super.read(name, part) ?? await this.shared.read(name, part);
  override size = async (name: string) => await super.size(name) ?? await this.shared.size(name);
  has = (name: string) => existsSync(join(this.own, name));
}

interface Visitor { id: string; app: App; wren: Colleague; backups: Backups; db: { close(): void }; usedAt: number; /** Requests on their way. */ going: number }

export class Visitors {
  private open = new Map<string, Visitor>();
  private came = new Map<string, number[]>();
  /** Programs that made themselves known, by the address they came from. */
  private apps = new Map<string, number[]>();
  private list: sqlite.Database;
  private shared: Folder;
  private limits: Limits;

  private constructor(private folder: string, private config: Config, private pages: Pages, limits: Partial<Limits>, private now: () => number) {
    this.limits = { ...LIMITS, ...limits };
    this.config = { ...config, demo: { hours: this.limits.hours, first: FIRST } };
    this.shared = new Folder(join(folder, 'media'));
    this.list = new sqlite.Database(join(folder, 'visitors.db'), { create: true, strict: true });
    this.list.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, used_at INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS keys (hash TEXT PRIMARY KEY, visitor TEXT NOT NULL REFERENCES visitors (id) ON DELETE CASCADE) STRICT;
      PRAGMA foreign_keys = ON;`);
    // When a post of somebody who is not here is to go out.
    if (!this.list.query("SELECT 1 FROM pragma_table_info('visitors') WHERE name = 'due'").get()) this.list.exec('ALTER TABLE visitors ADD COLUMN due INTEGER');
  }

  /** Makes the demo anew each time, so that it is always the one this code comes with. */
  static async start(folder: string, config: Config, pages: Pages, limits: Partial<Limits> = {}, now = Date.now): Promise<Visitors> {
    mkdirSync(join(folder, 'visitors'), { recursive: true });
    const media = new Map<string, string>();
    const all = new Visitors(folder, { ...config, ready: readyHere((name) => media.get(name)!) }, pages, limits, now);
    const db = openDatabase(':memory:');
    all.demo = createApp(all.config, { db, ground: all.shared, pages });
    for (const [name, address] of await fill(all.demo)) media.set(name, address);
    await all.setAside(db, 'zh');
    all.sweep();
    return all;
  }
  private demo!: App;
  /** The same for those who read English, whose notes are in English too: made when the first of them comes, so that the server is up sooner. */
  private inEnglish(): Promise<void> {
    return this.english ??= (async () => {
      const db = openDatabase(':memory:');
      const app = createApp(this.config, { db, ground: this.shared, pages: this.pages });
      try { await fill(app, 'en'); await this.setAside(db, 'en', app); }
      finally { app.close(); db.close(); }
    })().catch((error: unknown) => { this.english = null; throw error; });
  }
  private english: Promise<void> | null = null;
  private pattern = (lang: 'zh' | 'en') => join(this.folder, `demo-${lang}.db`);
  private async setAside(db: ReturnType<typeof openDatabase>, lang: 'zh' | 'en', app = this.demo): Promise<void> {
    // With a way to sign in, the app does not ask for one. Nobody knows it, and nobody needs to.
    await app.auth.setPassword(OWNER, randomBytes(24).toString('base64url'));
    rmSync(this.pattern(lang), { force: true });
    db.query('VACUUM INTO ?').run(this.pattern(lang));
  }
  private home = (id: string) => join(this.folder, 'visitors', id);

  // --- One and all -------------------------------------------------------------------

  /** Whose copy it is. The name on the disk does not let anybody in. */
  private of(request: Request): string | null {
    const token = request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`, 'u'))?.[1];
    return token ? this.known(hash(token)) : null;
  }
  private known = (id: string) => this.list.query<{ id: string }, [string]>('SELECT id FROM visitors WHERE id = ?').get(id)?.id ?? null;
  get count(): number { return this.list.query<{ n: number }, []>('SELECT COUNT(*) AS n FROM visitors').get()!.n; }

  /** Whether there would be one for whoever asks from there. */
  private room(from: string): boolean {
    const lately = (this.came.get(from) ?? []).filter((at) => at > this.now() - HOUR);
    if (lately.length) this.came.set(from, lately); else this.came.delete(from);
    return lately.length < this.limits.each && (this.count < this.limits.visitors || this.oldest() !== null);
  }
  /** Who has been away longest, if anybody has been for a while. */
  private oldest(): string | null {
    for (const visitor of this.open.values()) this.note(visitor);
    return this.list.query<{ id: string }, [number]>('SELECT id FROM visitors WHERE used_at < ? ORDER BY used_at LIMIT 1').get(this.now() - LATELY)?.id ?? null;
  }

  /** Gives what the browser has to keep, or null when there is no room. */
  private make(from: string, lang: 'zh' | 'en'): string | null {
    if (!this.room(from)) return null;
    this.came.set(from, [...(this.came.get(from) ?? []), this.now()]);
    if (this.count >= this.limits.visitors) { const old = this.oldest(); if (old) this.remove(old); }
    const token = randomBytes(24).toString('base64url');
    const id = hash(token);
    mkdirSync(this.home(id), { recursive: true });
    const path = join(this.home(id), 'inkstone.db');
    copyFileSync(this.pattern(lang), path);
    // A browser that had another copy has to see that this is not the same.
    const db = new sqlite.Database(path);
    db.query('UPDATE about SET id = ?').run(crypto.randomUUID());
    db.close();
    this.list.query('INSERT INTO visitors (id, used_at) VALUES (?, ?)').run(id, this.now());
    return token;
  }

  /** What the visitor said at the door: the site goes by it, and they are who wrote the posts. */
  private introduce(id: string, { site, name, avatar }: { site?: unknown; name?: unknown; avatar?: unknown }): void {
    const { auth, store } = this.visitor(id).app;
    const words = (said: unknown) => String(typeof said === 'string' ? said : '').trim().slice(0, 80);
    const before = auth.person(OWNER)!;
    const [first, ...others] = store.settings.authors;
    auth.setPerson(OWNER, words(name) || before.name, before.email, avatar);
    const called = auth.person(OWNER)!.name;
    store.set('settings', SETTINGS, {
      ...(words(site) ? { name: words(site) } : {}),
      ...(called !== before.name ? { authors: [{ ...first!, name: called, avatar: '', bio: '' }, ...others] } : {}),
    }, OWNER);
  }

  private visitor(id: string): Visitor {
    let visitor = this.open.get(id);
    if (!visitor) {
      for (const other of [...this.open.values()].sort((a, b) => a.usedAt - b.usedAt)) {
        if (this.open.size < this.limits.open) break;
        if (this.rests(other)) this.shut(other);
      }
      const db = openDatabase(join(this.home(id), 'inkstone.db'));
      const { page_size: page } = db.query<{ page_size: number }, []>('PRAGMA page_size').get()!;
      db.exec(`PRAGMA max_page_count = ${Math.floor(this.limits.writing / page)}`);
      const backups = new Backups(db, join(this.home(id), 'backups'), BACKUPS);
      const app = createApp(this.config, { db, ground: new Shelf(join(this.home(id), 'media'), this.shared, this.limits), pages: this.pages, backups });
      // Pictures, sound and film stay in the visitor's browser. A public server that takes them in holds anything.
      app.files.keep = () => Promise.resolve({ error: 'demo', status: 403 });
      // An address that opens for anybody comes without a cookie, so whose it is has to be known here.
      const offer = app.exports.offer.bind(app.exports);
      app.exports.offer = (agent) => { const address = offer(agent); this.keep(address.split('/').at(-1)!, id); return address; };
      app.resume();
      this.open.set(id, visitor = { id, app, wren: new Colleague(app), backups, db, usedAt: 0, going: 0 });
      this.backUp(visitor);
    }
    visitor.usedAt = this.now();
    return visitor;
  }

  private rests = ({ app, going }: Visitor) => !going && !app.lines.size && !app.busy;
  private note = ({ id, usedAt, app }: Visitor) => { this.list.query('UPDATE visitors SET used_at = ?, due = ? WHERE id = ?').run(usedAt, app.next, id); };
  private backUp({ backups }: Visitor): void {
    try { backups.run(new Date(this.now())); } catch (error) { console.error('Backup failed:', error); }
  }

  /** Sends out what somebody chose a time for, also when they are not here. */
  async keepTime(): Promise<void> {
    const now = this.now();
    for (const { id, used_at: usedAt } of this.list.query<{ id: string; used_at: number }, [number]>('SELECT id, used_at FROM visitors WHERE due <= ?').all(now)) {
      // Nobody came back, so it is no older or younger for that.
      if (!this.open.has(id)) this.visitor(id).usedAt = usedAt;
    }
    await Promise.all([...this.open.values()].filter(({ app }) => app.next !== null && app.next <= now).map(async (visitor) => {
      visitor.going += 1;
      try { await visitor.app.keepTime(); } catch (error) { console.error('schedule', error); } finally { visitor.going -= 1; }
    }));
  }

  private shut(visitor: Visitor): void {
    this.note(visitor);
    this.open.delete(visitor.id);
    visitor.wren.go();
    visitor.app.close();
    visitor.db.close();
  }

  private remove(id: string): void {
    const visitor = this.open.get(id);
    if (visitor) this.shut(visitor);
    this.list.query('DELETE FROM visitors WHERE id = ?').run(id);
    rmSync(this.home(id), { recursive: true, force: true });
  }

  /** Deletes what nobody came back to, and closes what nobody is in. */
  sweep(): void {
    for (const visitor of [...this.open.values()]) {
      this.note(visitor);
      this.backUp(visitor);
      if (this.rests(visitor) && visitor.usedAt < this.now() - RESTS) this.shut(visitor);
    }
    for (const { id } of this.list.query<{ id: string }, [number]>('SELECT id FROM visitors WHERE used_at < ?').all(this.now() - this.limits.hours * HOUR)) this.remove(id);
    // One that was only half made, or half deleted.
    for (const id of readdirSync(join(this.folder, 'visitors'))) if (!this.known(id)) rmSync(this.home(id), { recursive: true, force: true });
    for (const from of [...this.came.keys()]) this.room(from);
    for (const [from, times] of this.apps) if (times.at(-1)! < this.now() - HOUR) this.apps.delete(from);
  }

  stop(): void {
    for (const visitor of [...this.open.values()]) this.shut(visitor);
    this.list.close();
  }

  // --- What they ask for -----------------------------------------------------------------

  private cookie = (token: string) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${this.config.origin.startsWith('https:') ? '; Secure' : ''}`;

  /** With the visitor in it as the owner of what is theirs. */
  private async enter(request: Request, id: string, token?: string): Promise<Response> {
    const { app } = this.visitor(id);
    const session = app.auth.personOf(request) === null ? app.auth.startSession(request, OWNER) : null;
    const headers = new Headers(request.headers);
    if (session) headers.set('cookie', session.split(';')[0]!);
    const answer = await app.fetch(new Request(new URL('/api/me', request.url), { headers }), { upgrade: () => null, wait: () => undefined }) as Response;
    if (session) { answer.headers.delete('set-cookie'); answer.headers.append('Set-Cookie', session); }
    if (token) answer.headers.append('Set-Cookie', this.cookie(token));
    return answer;
  }

  async fetch(request: Request, server: Bun.Server<Peer>): Promise<Response | undefined> {
    const { pathname } = new URL(request.url);
    const [, area, ...rest] = pathname.split('/');
    if (area === 'oauth' || area === '.well-known') return this.signIn(request, rest[0], this.from(request, server));
    if (area === 'takeout') {
      const id = this.behind(rest[0]);
      return id ? this.pass(request, id, server) : new Response(null, { status: 404 });
    }
    if (area === 'mcp' || area === 'v1') {
      const key = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/iu)?.[1];
      const id = this.behind(key);
      return id ? this.pass(request, id, server) : Response.json({ error: 'key' }, { status: 401, headers: { 'WWW-Authenticate': this.demo.oauth.challenge(Boolean(key)) } });
    }

    const id = this.of(request);
    const asks = area === 'api' && rest.length === 1 ? rest[0] : null;
    const inside = /^(?:same-origin|none)$/u.test(request.headers.get('sec-fetch-site') ?? 'none') && [null, this.config.origin].includes(request.headers.get('origin'));
    if (asks === 'me' && request.method === 'GET') {
      if (id) return this.enter(request, id);
      const { name, logo, logoInk } = this.demo.store.settings;
      return Response.json({ in: false, owner: false, passkeys: 0, passwords: false, named: false, name, logo, logoInk, demo: this.config.demo }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (asks === 'demo') {
      if (!inside) return Response.json({ error: 'origin' }, { status: 403 });
      const from = this.from(request, server);
      if (request.method === 'DELETE') {
        // Whoever starts over has not come twice.
        if (id) { this.remove(id); this.came.get(from)?.pop(); }
        return Response.json({ ok: true });
      }
      if (request.method !== 'POST') return Response.json({ error: '' }, { status: 405 });
      // Another tab was faster.
      if (id) return this.enter(request, id);
      const said = await request.json().catch(() => ({})) as { site?: unknown; name?: unknown; avatar?: unknown; lang?: unknown };
      const lang = said.lang === 'en' ? 'en' : 'zh';
      if (lang === 'en') await this.inEnglish();
      const token = this.make(from, lang);
      if (!token) return Response.json({ error: 'full' }, { status: 503 });
      this.introduce(hash(token), said);
      return this.enter(request, hash(token), token);
    }
    if (id) {
      const answer = await this.pass(request, id, server);
      answer?.headers.set('X-Robots-Tag', 'noindex');
      return answer;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD' || area === 'sync') return Response.json({ error: 'login' }, { status: 401 });
    if (request.headers.get('sec-fetch-dest') === 'document' && !/^(?:read|draft|n|widget|media|face)$/u.test(area ?? '') && !this.room(this.from(request, server))) return full(request);
    const answer = await this.demo.fetch(request, { upgrade: () => null, wait: () => undefined }) as Response;
    // Posts nobody wrote are not for a search engine. What is, share.ts says.
    if (area === 'read' || area === 'draft') answer.headers.set('X-Robots-Tag', 'noindex');
    // The code of a widget is asked for by a frame, and a frame that comes from nowhere has no cookies.
    return answer.status === 404 && area === 'widget' && /^[a-f0-9]{32}\.js$/u.test(rest[0] ?? '') ? await this.code(rest[0]!, request) ?? answer : answer;
  }

  // --- Programs that sign in ---------------------------------------------------------------

  /** Whose library a key opens. A program says nothing else of where it belongs. */
  private behind = (key: string | null | undefined) => (key ? this.list.query<{ visitor: string }, [string]>('SELECT visitor FROM keys WHERE hash = ?').get(hash(key))?.visitor : undefined);
  private keep = (key: string, id: string) => { this.list.query('INSERT INTO keys (hash, visitor) VALUES (?, ?)').run(hash(key), id); };

  /** They make themselves known to the demo, as nobody knows yet whom they come for. That is the visitor who says yes to them. */
  private async signIn(request: Request, action: string | undefined, from: string): Promise<Response> {
    const { oauth } = this.demo;
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/oauth/')) {
      const said = oauth.describe(pathname);
      if (!said) return new Response(null, { status: 404 });
      const about = await said.json() as Record<string, unknown>;
      // One that is known by an address would have to be looked up there.
      if ('client_id_metadata_document_supported' in about) about.client_id_metadata_document_supported = false;
      return Response.json(about, { headers: said.headers });
    }
    if (request.method !== 'POST') return oauth.handle(request, action);
    if (action === 'register') {
      const lately = (this.apps.get(from) ?? []).filter((at) => at > this.now() - HOUR);
      if (lately.length >= this.limits.each) return Response.json({ error: 'temporarily_unavailable' }, { status: 503, headers: { 'Access-Control-Allow-Origin': '*' } });
      this.apps.set(from, [...lately, this.now()]);
      return oauth.handle(request, action);
    }
    const body = await request.text();
    const asked = new URLSearchParams(body);
    const id = ['code', 'refresh_token', 'token'].map((name) => this.behind(asked.get(name))).find(Boolean);
    const answer = await (id ? this.visitor(id).app : this.demo).oauth.handle(new Request(request.url, { method: 'POST', headers: request.headers, body }), action);
    if (id && action === 'token' && answer.ok) {
      const { access_token: access, refresh_token: refresh } = await answer.clone().json() as { access_token: string; refresh_token: string };
      for (const key of [access, refresh]) this.keep(key, id);
    }
    return answer;
  }

  /** The visitor's library hears of the program they are asked about. */
  private async tellOf(request: Request, id: string): Promise<void> {
    const { asked } = await request.json().catch(() => ({})) as { asked?: { client_id?: unknown } };
    const client = this.demo.store.db.query<{ id: string; name: string; redirects: string; created_at: string }, [string]>('SELECT id, name, redirects, created_at FROM oauth_clients WHERE id = ?').get(String(asked?.client_id ?? ''));
    if (client) this.visitor(id).app.store.db.query('INSERT INTO oauth_clients (id, name, redirects, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING').run(client.id, client.name, client.redirects, client.created_at);
  }

  /** A library looks at its own public page to see that a post is live. From outside that would be the demo's, so it is answered from here. */
  look = async (address: URL): Promise<Response | null> => {
    const release = address.origin === this.config.origin && address.pathname.startsWith('/read/') && address.searchParams.get('inkstone');
    const visitor = release && [...this.open.values()].find(({ app }) => app.store.get('release', release));
    return visitor ? await visitor.app.fetch(new Request(address), { upgrade: () => null, wait: () => undefined }) as Response : null;
  };

  private from = (request: Request, server: Bun.Server<Peer>): string => {
    const address = (this.limits.addressIn && request.headers.get(this.limits.addressIn)?.split(',').at(-1)?.trim()) || server.requestIP(request)?.address || '';
    // Whoever has one address of the long kind has a whole network of them.
    return address.includes(':') ? address.split(':').slice(0, 4).join(':') : address;
  };

  private async code(name: string, request: Request): Promise<Response | null> {
    const has = this.list.query<{ id: string }, []>('SELECT id FROM visitors').all().find(({ id }) => existsSync(join(this.home(id), 'media', name)));
    return has ? await this.pass(request, has.id) ?? null : null;
  }

  private async pass(request: Request, id: string, server?: Bun.Server<Peer>): Promise<Response | undefined> {
    const visitor = this.visitor(id);
    const { app } = visitor;
    // Writing keeps it, a page that is only left open does not.
    const to: Peer['to'] = { lines: app.lines, leave: (line) => { app.leave(line); visitor.wren.look(); }, hear: (line, message) => {
      if (message !== '{"type":"ping"}') visitor.usedAt = this.now();
      app.hear(line, message);
      if (typeof message === 'string' && message.startsWith('{"type":"here"')) visitor.wren.look();
    } };
    const { pathname } = new URL(request.url);
    visitor.going += 1;
    try {
      if (pathname.startsWith('/api/oauth/')) await this.tellOf(request.clone(), id);
      const answer = await app.fetch(request, {
        upgrade: (session) => (server?.upgrade(request, { data: { to, session } }) ? undefined : null),
        wait: () => server?.timeout(request, 0),
      });
      if (!answer) return undefined;
      if (pathname === '/api/agents' && answer.status === 201) {
        const { key } = await answer.clone().json() as { key: string };
        this.keep(key, id);
      }
      if (pathname === '/api/oauth/allow' && answer.ok) {
        const { to } = await answer.clone().json() as { to?: string };
        const code = to && new URL(to).searchParams.get('code');
        if (code) this.keep(code, id);
      }
      // What stands in between must not hand it to others, or keep it for longer than it is here.
      if (/^\/(?:media|widget)\//u.test(pathname) && answer.headers.get('cache-control')?.startsWith('public')) answer.headers.set('Cache-Control', 'private, max-age=600');
      return answer;
    } finally {
      visitor.going -= 1;
    }
  }

  serve(port: number): Bun.Server<Peer> {
    return Bun.serve<Peer>({
      port, maxRequestBodySize: MB,
      fetch: (request, server) => this.fetch(request, server).catch((error: unknown) => { console.error(request.method, new URL(request.url).pathname, error); return new Response(null, { status: 500 }); }),
      websocket: { ...sockets, maxPayloadLength: 4 * MB },
    });
  }
}

function full(request: Request): Response {
  const zh = request.headers.get('accept-language')?.toLowerCase().startsWith('zh');
  const said = zh ? '现在来的人太多了，过一会儿再来' : 'Too many people are here right now. Come back in a while';
  return new Response(`<!doctype html><html lang="${zh ? 'zh' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${said}</title><style>:root{color-scheme:light dark}body{display:grid;place-items:center;min-height:100svh;margin:0;padding:24px;box-sizing:border-box;font:16px/1.6 system-ui,sans-serif;text-align:center}</style><p>${said}</p></html>`, {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '600' },
  });
}
