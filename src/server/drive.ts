// Copies in a drive of the owner's own: Dropbox, OneDrive, Google Drive, a
// WebDAV folder or a private bucket. restic makes them: it encrypts everything
// before it leaves, and sends only what is new. rclone brings them there. Both
// are programs beside this one, so what they made can be read without Inkstone.

import * as sqlite from 'bun:sqlite';
import { randomBytes } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { Database } from './db.ts';
import { bucketFrom } from './s3.ts';

export const KINDS = ['dropbox', 'onedrive', 'google', 'webdav', 's3'] as const;
export type DriveKind = typeof KINDS[number];
/** Those that ask on a page of their own whether Inkstone may. */
const SIGN_IN: Partial<Record<DriveKind, string>> = { dropbox: 'dropbox', onedrive: 'onedrive', google: 'drive' };

export type DriveTrouble =
  /** No room left there. */
  | 'full'
  /** It does not let Inkstone in, or no longer. */
  | 'denied'
  | 'unreachable'
  /** There are copies that this recovery key does not open. */
  | 'key'
  /** There are copies already, and no recovery key was given. */
  | 'found'
  /** A recovery key was given, and there is nothing it could open. */
  | 'none'
  | 'damaged' | 'busy' | 'code' | 'media' | 'other';

export interface DriveCopy { id: string; at: string }
export interface DriveInput {
  kind?: unknown; folder?: unknown; key?: unknown;
  /** Where the browser ended up after signing in. */
  came?: unknown;
  client?: unknown; clientSecret?: unknown;
  address?: unknown; user?: unknown; password?: unknown;
  endpoint?: unknown; bucket?: unknown; region?: unknown; access?: unknown; secret?: unknown;
}
/** What the owner sees of it. No key and no password is ever in here. */
export interface DriveState {
  kinds: readonly DriveKind[];
  drive: { kind: DriveKind; folder: string; /** Where it is, when it says so itself. */ at: string } | null;
  busy: { what: 'copy' | 'restore'; part: number | null } | null;
  last: string | null;
  trouble: DriveTrouble | null;
  copies: DriveCopy[];
  /** Whether the owner has said that the recovery key is in a safe place. */
  keySafe: boolean;
}
/** What the rest asks of it. The demo has another that goes nowhere. */
export interface Away {
  state(): DriveState;
  /** The address to go to, or null when there is nothing to ask. */
  signIn(input: DriveInput): Promise<string | null>;
  /** Gives the new recovery key, or null when the one that was given, or was here, goes on. */
  connect(input: DriveInput): Promise<string | null>;
  leave(): void;
  newKey(): Promise<string>;
  keySafe(): void;
  /** Whether it began. */
  copy(): boolean;
  /** Takes everything back to that copy. Whether it began. */
  restore(id: string): boolean;
  /** Makes a copy when it is time for one. */
  keepTime(now: Date, every: 'day' | 'week' | 'off', keep: number | null): void;
  close(): void;
}

export class DriveRefusal extends Error {
  constructor(readonly trouble: DriveTrouble, readonly field?: keyof DriveInput) { super(`The drive will not do: ${field ?? trouble}`); }
}

interface Kept { kind: DriveKind; folder: string; at: string; /** After `drive:`. */ path: string; last: string | null; tidied: string | null; trouble: DriveTrouble | null; copies: DriveCopy[]; keySafe: boolean }

/** What restic ends with when somebody else is at it. */
const LOCKED = 11;
const DAY_MS = 24 * 60 * 60_000;
const SIGN_IN_MS = 20 * 60_000;
const PORT_MS = 3000;
/** rclone listens there, and it is the only address its app may send people to. */
const LISTENS = 'http://127.0.0.1:53682';
const ASKED = /http:\/\/127\.0\.0\.1:53682\/auth\?state=[\w-]+/u;

/** Without the letters that are taken for others. */
const SIGNS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const makeKey = (): string => [...randomBytes(32)].map((byte) => SIGNS[byte % 32]).join('').replace(/.{4}(?=.)/gu, '$&-');
/** As it was made, however it was typed. */
export const keyFrom = (typed: string): string | null => {
  const signs = typed.toUpperCase().replace(/[\s-]/gu, '').replaceAll('O', '0').replace(/[IL]/gu, '1');
  return signs.length === 32 && [...signs].every((sign) => SIGNS.includes(sign)) ? signs.replace(/.{4}(?=.)/gu, '$&-') : null;
};

/** What went wrong, from what restic and rclone say about it. What they said goes no further: an address or a key may be in it. */
export function troubleIn(said: string): DriveTrouble | null {
  if (/insufficient[_ ]?(?:space|storage|quota)|storage_?quota_?exceeded|quotaLimitReached|quota (?:has been )?exceeded|\b507\b|over quota/iu.test(said)) return 'full';
  if (/invalid_grant|(?:invalid|expired)_access_token|token (?:has been |is |was )?(?:expired|revoked)|couldn't fetch token|empty token|unauthori[sz]ed|\b401\b|InvalidAccessKeyId|SignatureDoesNotMatch|AccessDenied/iu.test(said) || (/\b403\b|forbidden/iu.test(said) && !/rate.?limit|too many/iu.test(said))) return 'denied';
  if (/no such host|connection refused|dial tcp|i\/o timeout|network is unreachable|no route to host|x509|tls:/iu.test(said)) return 'unreachable';
  if (/ciphertext verification failed|repository contains errors|pack .* (?:not found|damaged)|invalid data returned/iu.test(said)) return 'damaged';
  return null;
}

/** One line of a value, or nothing. */
const line = (value: unknown, most = 2000): string => (typeof value === 'string' && value.length <= most && !/\p{Cc}/u.test(value.trim()) ? value.trim() : '');

export class Drive implements Away {
  private kept: Kept | null;
  private busy: DriveState['busy'] = null;
  private asking: { kind: DriveKind; child: Bun.Subprocess<'ignore', 'pipe', 'pipe'>; state: string; client: [string, string] | null; token: Promise<string | null> } | null = null;
  private running = new Set<{ kill(signal?: number | NodeJS.Signals): void }>();
  private keep: { every: 'day' | 'week'; n: number | null } = { every: 'day', n: 14 };
  private readonly home: string;
  private readonly data: string;

  /** `takeBack`: puts that database in the place of the one in use. */
  constructor(private db: Database, data: string, private takeBack: (path: string) => void, private env: Record<string, string | undefined> = process.env) {
    this.data = resolve(data);
    this.home = join(this.data, 'drive');
    const path = join(this.home, 'state.json');
    this.kept = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as Kept : null;
  }

  /** Whether both programs are here. */
  static able(env: Record<string, string | undefined> = process.env): boolean {
    return ['restic', 'rclone'].every((name) => Bun.which(name, { PATH: env.PATH ?? '' }));
  }

  state(): DriveState {
    const { kept } = this;
    return {
      kinds: KINDS,
      drive: kept && { kind: kept.kind, folder: kept.folder, at: kept.at },
      busy: this.busy && { ...this.busy },
      last: kept?.last ?? null,
      trouble: kept?.trouble ?? null,
      copies: kept?.copies ?? [],
      keySafe: kept?.keySafe ?? true,
    };
  }

  private write(change: Partial<Kept>): void {
    if (!this.kept) return;
    this.kept = { ...this.kept, ...change };
    const path = join(this.home, 'state.json');
    writeFileSync(`${path}.new`, JSON.stringify(this.kept), { mode: 0o600 });
    renameSync(`${path}.new`, path);
  }

  // --- The two programs ---------------------------------------------------------------

  /** They are told what they need, and nothing of what else this server knows. */
  private around(home: string): Record<string, string> {
    const passed = Object.entries(this.env).filter(([name, value]) => value !== undefined && /^(?:PATH|TMPDIR|LANG|TZ|SSL_CERT_\w+|(?:https?|no|all)_proxy|RCLONE_\w+)$/iu.test(name)) as [string, string][];
    return {
      ...Object.fromEntries(passed),
      HOME: home,
      RCLONE_CONFIG: join(home, 'rclone.conf'),
      // What restic no longer needs should make room at once.
      RCLONE_DRIVE_USE_TRASH: 'false',
      RESTIC_PASSWORD_FILE: join(home, 'key'),
      RESTIC_CACHE_DIR: join(this.home, 'cache'),
      RESTIC_PROGRESS_FPS: '1',
    };
  }

  private async restic(args: string[], { home = this.home, path = this.kept!.path, heard, fine = [] }: { home?: string; path?: string; heard?: (said: Record<string, unknown>) => void; fine?: number[] } = {}): Promise<{ code: number; out: string; /** What could not be put back. */ lost: string[] }> {
    const child = Bun.spawn(['restic', '-r', `rclone:drive:${path}`, '--json', '--retry-lock', '2m', ...args], { cwd: this.data, env: this.around(home), stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
    this.running.add(child);
    let trouble: DriveTrouble | null = null;
    const lost: string[] = [];
    let asked: Promise<void> | null = null;
    const complaints = (async () => {
      for await (const said of linesOf(child.stderr)) {
        const found = troubleIn(said);
        const item = said.match(/"item":"\/([\w.]+)"/u)?.[1];
        if (item) lost.push(item);
        trouble = found ?? trouble;
        // It would go on trying for a quarter of an hour, and there will not be more room by then.
        if (found === 'full' || found === 'denied') stop(child);
        // From behind rclone it often only hears that something went wrong, and goes on trying.
        else if (!found && /retrying after/u.test(said)) asked ??= this.why(home, path).then((why) => { trouble ??= why; if (why === 'denied') stop(child); });
      }
      await asked;
    })();
    let out = '';
    for await (const said of linesOf(child.stdout)) {
      if (heard) { try { heard(JSON.parse(said) as Record<string, unknown>); } catch { /* Not for us. */ } } else out += `${said}\n`;
    }
    const code = await child.exited;
    await complaints;
    this.running.delete(child);
    if (code !== 0 && !fine.includes(code)) throw new DriveRefusal(trouble ?? (code === 12 ? 'key' : 'other'));
    return { code, out, lost };
  }

  /** Asks the drive itself what is the matter. */
  private async why(home: string, path: string): Promise<DriveTrouble | null> {
    const child = Bun.spawn(['rclone', 'lsf', '--max-depth', '1', '--retries', '1', '--low-level-retries', '1', `drive:${path}`], { env: this.around(home), stdin: 'ignore', stdout: 'ignore', stderr: 'pipe', timeout: 30_000 });
    this.running.add(child);
    const said = await new Response(child.stderr).text();
    this.running.delete(child);
    return await child.exited === 0 ? null : troubleIn(said);
  }

  private async rclone(args: string[], input: string): Promise<string> {
    const child = Bun.spawn(['rclone', ...args], { env: this.around(this.home), stdin: new Blob([input]), stdout: 'pipe', stderr: 'ignore' });
    const out = await new Response(child.stdout).text();
    if (await child.exited !== 0) throw new DriveRefusal('other');
    return out.trim();
  }

  // --- Which drive ---------------------------------------------------------------------

  async signIn(input: DriveInput): Promise<string | null> {
    const kind = input.kind as DriveKind;
    const type = SIGN_IN[kind];
    if (!type) throw new DriveRefusal('other', 'kind');
    const client: [string, string] | null = line(input.client) ? [line(input.client), line(input.clientSecret)] : null;
    // The app that rclone comes with is about to be turned off by Google.
    if (kind === 'google' && !client && !this.env.RCLONE_DRIVE_CLIENT_ID) throw new DriveRefusal('other', 'client');
    if (kind === 'google' && client && !client[1]) throw new DriveRefusal('other', 'clientSecret');
    await this.stopAsking();
    let { child, token, own } = await this.listen(type, kind, client);
    // Any connection of this machine can be given that port for a moment.
    for (const until = Date.now() + PORT_MS; !own && Date.now() < until;) {
      await Bun.sleep(200);
      ({ child, token, own } = await this.listen(type, kind, client));
    }
    const answer = own ? await fetch(own, { redirect: 'manual', proxy: '' }).catch(() => null) : null;
    const address = URL.parse(answer?.headers.get('location') ?? '');
    if (address?.protocol !== 'https:') { stop(child); throw new DriveRefusal(own ? 'other' : 'busy'); }
    this.asking = { kind, child, state: new URL(own).searchParams.get('state')!, client, token };
    return address.href;
  }

  /** Without an address of its own, somebody else has the port. */
  private async listen(type: string, kind: DriveKind, client: [string, string] | null) {
    const child = Bun.spawn(['rclone', 'authorize', type, '--auth-no-open-browser'], {
      env: { ...this.around(this.home), RCLONE_CONFIG: '', ...appOf(kind, client) },
      stdin: 'ignore', stdout: 'pipe', stderr: 'pipe', timeout: SIGN_IN_MS,
    });
    const token = new Response(child.stdout).text().then((out) => out.match(/\{[^\n]*"access_token"[^\n]*\}/u)?.[0] ?? null);
    // Read to its end: it would not outlive somebody who stops listening.
    const own = await new Promise<string>((found) => void (async () => {
      for await (const said of linesOf(child.stderr)) { const address = said.match(ASKED)?.[0]; if (address) found(address); }
      found('');
    })());
    return { child, token, own };
  }

  private async stopAsking(): Promise<void> {
    if (!this.asking) return;
    const { child } = this.asking;
    this.asking = null;
    stop(child);
    await child.exited;
  }

  /** The browser could not open the last address, as it leads to this server and not to theirs. So it is brought here by hand. */
  private async token(came: string): Promise<string> {
    const { asking } = this;
    if (!asking) throw new DriveRefusal('code', 'came');
    const said = URL.parse(came)?.searchParams;
    if (asking.child.exitCode === null) {
      const code = said?.get('code');
      if (!code || said!.get('state') !== asking.state) throw new DriveRefusal('code', 'came');
      await fetch(`${LISTENS}/?${new URLSearchParams({ state: asking.state, code })}`, { proxy: '' }).catch(() => null);
    }
    const token = await Promise.race([asking.token, Bun.sleep(60_000).then(() => null)]);
    if (!token) { await this.stopAsking(); throw new DriveRefusal('code', 'came'); }
    return token;
  }
  /** Once it is there it can be used again, should the folder turn out to be the wrong one. */
  private got: { kind: DriveKind; came: string; lines: Record<string, string> } | null = null;

  /** What rclone has to know, and where in the drive the copies are. */
  private async described(input: DriveInput, folder: string): Promise<{ lines: Record<string, string>; path: string; at: string }> {
    const kind = input.kind as DriveKind;
    const type = SIGN_IN[kind];
    if (type) {
      const came = line(input.came, 8000);
      if (came && this.got?.came !== came) {
        const token = await this.token(came);
        const client = this.asking!.client;
        const lines: Record<string, string> = { type, token, ...(client ? { client_id: client[0], client_secret: client[1] } : {}), ...(kind === 'google' ? { scope: 'drive.file' } : {}) };
        if (kind === 'onedrive') {
          const { access_token: access } = JSON.parse(token) as { access_token: string };
          const drive = await fetch('https://graph.microsoft.com/v1.0/me/drive', { headers: { Authorization: `Bearer ${access}` }, signal: AbortSignal.timeout(20_000) }).then((answer) => (answer.ok ? answer.json() : null), () => null) as { id?: string; driveType?: string } | null;
          if (!drive?.id) throw new DriveRefusal('denied');
          Object.assign(lines, { drive_id: line(drive.id), drive_type: line(drive.driveType) });
        }
        await this.stopAsking();
        this.got = { kind, came, lines };
      }
      if (this.got?.kind !== kind) throw new DriveRefusal('code', 'came');
      return { lines: this.got.lines, path: folder, at: '' };
    }
    if (kind === 'webdav') {
      const address = URL.parse(line(input.address));
      if (!address || !/^https?:$/u.test(address.protocol) || address.username) throw new DriveRefusal('other', 'address');
      const user = line(input.user);
      const password = line(input.password);
      if (!password) throw new DriveRefusal('other', 'password');
      const vendor = /\/remote\.php\/(?:web)?dav/u.test(address.pathname) ? 'nextcloud' : 'other';
      return { lines: { type: 'webdav', url: address.href, vendor, user, pass: await this.rclone(['obscure', '-'], password) }, path: folder, at: address.host };
    }
    if (kind !== 's3') throw new DriveRefusal('other', 'kind');
    const bucket = bucketFrom({ endpoint: input.endpoint, bucket: input.bucket, region: input.region, key: input.access, secret: line(input.secret) });
    if (typeof bucket === 'string') throw new DriveRefusal('other', bucket === 'key' ? 'access' : bucket as keyof DriveInput);
    const url = new URL(bucket.address);
    const inPath = url.pathname.length > 1;
    const name = inPath ? url.pathname.slice(1) : url.hostname.split('.')[0]!;
    // Anybody may be able to read what is in there.
    const known = this.db.query<{ address: string }, []>('SELECT address FROM buckets').all().map(({ address }) => address);
    if ([...known, ...mediaBucket(this.env)].some((address) => sameBucket(address, bucket.address))) throw new DriveRefusal('media', 'bucket');
    return {
      lines: { type: 's3', provider: 'Other', endpoint: inPath ? url.origin : `${url.protocol}//${url.host.slice(name.length + 1)}`, region: line(bucket.region), access_key_id: line(bucket.key), secret_access_key: line(bucket.secret), force_path_style: String(inPath), no_check_bucket: 'true', acl: 'private' },
      path: `${name}/${folder}`, at: `${url.host}${inPath ? url.pathname : ''}`,
    };
  }

  async connect(input: DriveInput): Promise<string | null> {
    if (this.busy) throw new DriveRefusal('busy');
    if (!KINDS.includes(input.kind as DriveKind)) throw new DriveRefusal('other', 'kind');
    const kind = input.kind as DriveKind;
    const folder = (line(input.folder, 200) || 'Inkstone').replace(/^\/+|\/+$/gu, '');
    if (!folder || /[\\:*?"<>|]/u.test(folder) || folder.split('/').some((part) => !part || /^\.+$/u.test(part))) throw new DriveRefusal('other', 'folder');
    const typed = line(input.key);
    const given = typed ? keyFrom(typed) : null;
    if (typed && !given) throw new DriveRefusal('key', 'key');
    this.busy = { what: 'copy', part: null };
    // Made beside the one in use, which goes on until this one is known to work.
    const coming = join(this.data, '.drive');
    try {
      const { lines, path, at } = await this.described(input, folder);
      const same = this.kept?.kind === kind && this.kept.path === path && this.kept.at === at;
      const old = same ? readFileSync(join(this.home, 'key'), 'utf8') : null;
      const key = given ?? old ?? makeKey();
      rmSync(coming, { recursive: true, force: true });
      mkdirSync(coming, { recursive: true, mode: 0o700 });
      writeFileSync(join(coming, 'key'), key, { mode: 0o600 });
      writeFileSync(join(coming, 'rclone.conf'), `[drive]\n${Object.entries(lines).map(([name, value]) => `${name} = ${value}\n`).join('')}`, { mode: 0o600 });
      const there = { home: coming, path };
      const why = await this.why(coming, path);
      if (why) throw new DriveRefusal(why);
      const { code } = await this.restic(['cat', 'config'], { ...there, fine: [10, 12] });
      if (code === 12) throw new DriveRefusal(given || old ? 'key' : 'found', 'key');
      if (code === 10 && given) throw new DriveRefusal('none', 'key');
      if (code === 10) await this.restic(['init'], there);
      const copies = await this.listed(there);
      rmSync(this.home, { recursive: true, force: true });
      renameSync(coming, this.home);
      this.got = null;
      this.kept = { kind, folder, path, at, last: copies[0]?.at ?? null, tidied: code === 10 ? null : new Date().toISOString(), trouble: null, copies, keySafe: same ? this.kept!.keySafe : code !== 10 };
      this.write({});
      return code === 10 ? key : null;
    } finally {
      this.busy = null;
      rmSync(coming, { recursive: true, force: true });
    }
  }

  /** What is there stays there. */
  leave(): void {
    if (this.busy) throw new DriveRefusal('busy');
    this.kept = null;
    rmSync(this.home, { recursive: true, force: true });
  }

  keySafe(): void { this.write({ keySafe: true }); }

  /** The old one opens nothing from then on. */
  async newKey(): Promise<string> {
    if (this.busy || !this.kept) throw new DriveRefusal('busy');
    this.busy = { what: 'copy', part: null };
    const path = join(this.home, 'key.new');
    try {
      const old = (await this.keys()).find(({ current }) => current)!.id;
      const key = makeKey();
      writeFileSync(path, key, { mode: 0o600 });
      await this.restic(['key', 'add', '--new-password-file', path]);
      // Whichever is in its place opens it, wherever this stops.
      renameSync(path, join(this.home, 'key'));
      this.write({ keySafe: false });
      await this.restic(['key', 'remove', old]);
      return key;
    } finally {
      this.busy = null;
      rmSync(path, { force: true });
    }
  }
  private async keys(): Promise<{ id: string; current: boolean }[]> { return JSON.parse((await this.restic(['key', 'list'])).out) as { id: string; current: boolean }[]; }

  // --- There ------------------------------------------------------------------------------

  /** The last one first. */
  private async listed(at: { home?: string; path?: string } = {}): Promise<DriveCopy[]> {
    const { out } = await this.restic(['snapshots', '--tag', 'inkstone'], at);
    return (JSON.parse(out) as { id: string; time: string }[]).map(({ id, time }) => ({ id, at: new Date(time).toISOString() })).sort((a, b) => b.at.localeCompare(a.at));
  }

  keepTime(now: Date, every: 'day' | 'week' | 'off', keep: number | null): void {
    if (every !== 'off') this.keep = { every, n: keep };
    const last = this.kept?.last;
    if (every === 'off' || !this.kept || (last && Date.parse(now.toISOString().slice(0, 10)) - Date.parse(last.slice(0, 10)) < (every === 'week' ? 7 : 1) * DAY_MS)) return;
    this.copy(now);
  }

  copy(now = new Date()): boolean {
    if (this.busy || !this.kept) return false;
    this.busy = { what: 'copy', part: null };
    void this.send(now).then(
      (done) => done,
      (error: unknown): Partial<Kept> => {
        const trouble = error instanceof DriveRefusal ? error.trouble : 'other';
        // Another program's words, or a path: either may say more than a log should have.
        console.error('drive', trouble, error instanceof DriveRefusal ? '' : error);
        return { trouble };
      },
    ).then((change) => { this.busy = null; this.write(change); });
    return true;
  }

  private async send(now: Date): Promise<Partial<Kept>> {
    const folder = join(this.data, 'copy');
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    mkdirSync(join(this.data, 'media'), { recursive: true });
    try {
      copyDatabase(this.db, join(folder, 'inkstone.db'));
      // Names that begin with a dot are on their way in, or can be made again.
      await this.restic(['backup', '--tag', 'inkstone', '--host', 'inkstone', '--exclude', 'media/.*', 'copy', 'media', ...(existsSync(join(this.data, 'config.json')) ? ['config.json'] : [])], {
        heard: ({ message_type: type, percent_done: part }) => { if (type === 'status' && this.busy) this.busy.part = Number(part); },
      });
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    const done = { last: now.toISOString(), trouble: null };
    this.write({ ...done, copies: await this.listed() });
    if (this.busy) this.busy.part = null;
    if (this.kept!.tidied && now.getTime() - Date.parse(this.kept!.tidied) < 7 * DAY_MS) return {};
    // Once a week: takes away what nobody wants any more, and looks whether all the rest is there.
    const { every, n } = this.keep;
    // One that was killed left its lock behind. This takes away only those nobody holds.
    await this.restic(['unlock']);
    if (n !== null && (await this.restic(['forget', '--tag', 'inkstone', '--group-by', 'host', `--keep-${every === 'week' ? 'weekly' : 'daily'}`, String(n), '--prune'], { fine: [LOCKED] })).code === LOCKED) return {};
    const { code } = await this.restic(['check'], { fine: [1, LOCKED] });
    if (code === LOCKED) return {};
    if (code !== 0) return { trouble: 'damaged' };
    return { tidied: now.toISOString(), copies: await this.listed() };
  }

  restore(id: string): boolean {
    if (this.busy || !this.kept?.copies.some((copy) => copy.id === id)) return false;
    this.busy = { what: 'restore', part: null };
    void this.fetch(id).then(({ path, whole }) => {
      this.busy = null;
      this.write({ trouble: whole ? null : 'damaged' });
      this.takeBack(path);
    }).catch((error: unknown) => {
      const trouble = error instanceof DriveRefusal ? error.trouble : 'other';
      console.error('drive', trouble, error instanceof DriveRefusal ? '' : error);
      this.busy = null;
      this.write({ trouble });
    }).finally(() => rmSync(join(this.data, 'back'), { recursive: true, force: true }));
    return true;
  }

  /** The files go to their places, where they harm nobody. The database waits until all of them are there. */
  private async fetch(id: string): Promise<{ path: string; whole: boolean }> {
    const back = join(this.data, 'back');
    rmSync(back, { recursive: true, force: true });
    await this.restic(['restore', `${id}:/copy`, '--target', back, '--verify']);
    // The texts are worth having also when a picture is lost.
    const { code, lost } = await this.restic(['restore', `${id}:/media`, '--target', join(this.data, 'media'), '--overwrite', 'if-changed', '--verify'], {
      fine: [1],
      heard: ({ message_type: type, percent_done: part }) => { if (type === 'status' && this.busy) this.busy.part = Number(part); },
    });
    for (const name of lost) rmSync(join(this.data, 'media', name), { force: true });
    await this.restic(['restore', id, '--target', this.data, '--include', '/config.json', '--overwrite', 'never']);
    return { path: join(back, 'inkstone.db'), whole: code === 0 };
  }

  close(): void {
    void this.stopAsking();
    for (const child of this.running) child.kill('SIGINT');
  }
}

const appOf = (kind: DriveKind, client: [string, string] | null): Record<string, string> => ({
  ...(kind === 'google' ? { RCLONE_DRIVE_SCOPE: 'drive.file' } : {}),
  // No more than it needs, where that can be said.
  ...(kind === 'onedrive' ? { RCLONE_ONEDRIVE_ACCESS_SCOPES: 'Files.ReadWrite offline_access' } : {}),
  ...(client ? { [`RCLONE_${SIGN_IN[kind]!.toUpperCase()}_CLIENT_ID`]: client[0], [`RCLONE_${SIGN_IN[kind]!.toUpperCase()}_CLIENT_SECRET`]: client[1] } : {}),
});

function mediaBucket(env: Record<string, string | undefined>): string[] {
  const bucket = env.S3_ENDPOINT ? bucketFrom({ endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, key: 'k', secret: 's' }) : 'endpoint';
  return typeof bucket === 'string' ? [] : [bucket.address];
}
/** Its name can stand in front of the host or behind it. */
function sameBucket(one: string, other: string): boolean {
  const [a, b] = [one, other].map((address) => { const url = new URL(address); return url.pathname.length > 1 ? `${url.pathname.slice(1)}.${url.host}` : url.host; });
  return a!.toLowerCase() === b!.toLowerCase();
}

/** Asks it to end, so that it takes its lock away, and does not wait for long. */
function stop(child: Bun.Subprocess): void {
  child.kill('SIGINT');
  const timer = setTimeout(() => child.kill('SIGKILL'), 10_000);
  timer.unref();
  void child.exited.then(() => clearTimeout(timer));
}

async function* linesOf(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of stream as unknown as AsyncIterable<Uint8Array>) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop()!;
    yield* lines;
  }
  if (rest) yield rest;
}

/**
 * The file as it is, page by page, and not made anew: then only the pages that
 * changed are new to restic, and a day of writing is a few megabytes of a large
 * library and not all of it. Nothing else can write in between, as nothing here waits.
 */
export function copyDatabase(db: Database, to: string): void {
  const from = db.query<{ file: string }, []>("SELECT file FROM pragma_database_list WHERE name = 'main'").get()!.file;
  const whole = from && db.query<{ busy: number }, []>('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy === 0;
  if (whole) copyFileSync(from, to, constants.COPYFILE_FICLONE);
  else db.query('VACUUM INTO ?').run(to);
  const copy = new sqlite.Database(to);
  try { copy.exec('PRAGMA journal_mode = DELETE; PRAGMA secure_delete = ON; DELETE FROM speech_keys;'); } finally { copy.close(); }
}
