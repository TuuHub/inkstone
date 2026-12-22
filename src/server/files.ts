// Pictures, sound and film that belong to posts. Named after their own content,
// so an address never changes meaning and the same file is kept once. In a text
// they always stand under this server's address, `/media/…`; where the bytes
// lie, here or in a bucket, can change without touching a word.

import { createHash } from 'node:crypto';

import type { Database } from './db.ts';
import { bucketFrom, BucketTrouble, hosted, S3, type Bucket, type BucketField, type BucketInput } from './s3.ts';

const TYPES: Record<string, string> = {
  'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
  'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/mp3': 'mp3', 'image/jpg': 'jpg',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};
/** What widgets are made of. Only the server puts these here, and gives them out as nothing but text. */
const OWN: Record<string, string> = { 'text/jsx': 'jsx', 'text/html': 'html', 'text/javascript': 'js' };
/** A phone's film of a few minutes. */
export const MEDIA_LIMIT = 500 * 1024 * 1024;
const NAME = /^[a-f0-9]{32}\.(\w+)$/u;
export const HERE = 'here';

export const typeOf = (name: string): string | null => {
  const ending = name.match(NAME)?.[1];
  return Object.entries(TYPES).find(([, value]) => value === ending)?.[0] ?? (ending && Object.values(OWN).includes(ending) ? 'text/plain; charset=utf-8' : null);
};

/** What came from an address, by what its name says where the sender does not know. */
export const asNamed = (response: Response, address: string): Response => {
  if (TYPES[response.headers.get('content-type')?.split(';')[0]?.trim() ?? '']) return response;
  const ending = URL.parse(address)?.pathname.match(/\.(\w+)$/u)?.[1]?.toLowerCase().replace('jpeg', 'jpg');
  const type = /^(?:application|binary)\/octet-stream|^$/u.test(response.headers.get('content-type') ?? '') && Object.entries(TYPES).find(([, value]) => value === ending)?.[0];
  return type ? new Response(response.body, { headers: { 'Content-Type': type } }) : response;
};

/** A file on its way in: whole, counted and summed, but without a place yet. */
export interface Coming {
  hash: string;
  size: number;
  /** All of it from the start, as often as asked. Its length is known to whoever sends it on. */
  open(): BodyInit | Promise<BodyInit>;
  /** It has its place, or gets none. */
  drop(): Promise<void>;
}

/** What Inkstone stands on: a disk, or a bucket bound to it at the edge. */
export interface Ground {
  readonly kind: 'disk' | 'r2';
  /** Takes in a file of any size without holding it whole. Null when it is empty or larger than the limit. */
  take(body: ReadableStream<Uint8Array>, limit: number, length: number | null): Promise<Coming | null>;
  put(name: string, coming: Coming, type: string): Promise<void>;
  read(name: string, part?: [number, number]): Promise<BodyInit | null>;
  size(name: string): Promise<number | null>;
  remove(name: string): Promise<void>;
}

interface FileRow { name: string; size: number; place: string }
interface BucketRow extends Bucket { id: string; used: number }

/** What the owner sees of it. The secret stays here. */
export interface Storage {
  here: Ground['kind'];
  /** Null when files stay on the ground. */
  bucket: { address: string; region: string; prefix: string; key: string; public: string; /** From the environment, so not to be changed here. */ fixed: boolean } | null;
  files: number;
  bytes: number;
  /** How many lie somewhere other than where new ones go. */
  elsewhere: number;
  moving: { done: number; of: number } | null;
  /** How many the last move left behind. */
  failed: number;
}

/** Why a bucket will not do: a field, or what went wrong on trying it. */
export type Refusal = { field: BucketField; code?: string } | { trouble: 'unreachable' | 'denied' | 'public' | 'other'; code?: string };

const idOf = ({ address, prefix }: Bucket) => createHash('sha256').update(`${address}|${prefix}`).digest('hex').slice(0, 16);

export const mediaHeaders = (type: string): Record<string, string> => ({
  'Accept-Ranges': 'bytes',
  'Content-Type': type === 'video/quicktime' ? 'video/mp4' : type,
  'Cache-Control': 'public, max-age=31536000, immutable',
  'Access-Control-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff',
  // An SVG can hold a script; opened on its own it must not run one here.
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
});

/** A film is asked for in parts, and Safari plays none that comes whole. */
export async function answerWith(request: Request, type: string, size: number, read: (part?: [number, number]) => Promise<BodyInit | null>): Promise<Response> {
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/u);
  const asked = range && (range[1] || range[2]) ? range : null;
  const from = asked?.[1] ? Number(asked[1]) : asked ? Math.max(0, size - Number(asked[2])) : 0;
  const to = asked?.[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1;
  if (asked && from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const body = request.method === 'HEAD' ? null : await read(asked ? [from, to] : undefined);
  if (!body && request.method !== 'HEAD') return new Response(null, { status: 404 });
  return new Response(body, {
    status: asked ? 206 : 200,
    headers: { ...mediaHeaders(type), 'Content-Length': String(to - from + 1), ...(asked ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}) },
  });
}

export class Files {
  private clients = new Map<string, S3>();
  private moving: { done: number; of: number } | null = null;
  private failed = 0;

  constructor(private db: Database, private ground: Ground, private fixed: Bucket | null, private origin: string) {}

  // --- Where they lie ------------------------------------------------------------

  /** The bucket new files go to. One chosen in the app goes before the environment's. */
  private get used(): BucketRow | null {
    return this.db.query<BucketRow, []>('SELECT * FROM buckets WHERE used = 1').get() ?? (this.fixed && { ...this.fixed, id: idOf(this.fixed), used: 1 });
  }

  private bucket(id: string): Bucket | null {
    const used = this.used;
    if (used?.id === id) return used;
    return this.db.query<BucketRow, [string]>('SELECT * FROM buckets WHERE id = ?').get(id) ?? (this.fixed && idOf(this.fixed) === id ? this.fixed : null);
  }

  private at(place: string): Pick<S3, 'read' | 'size'> | Ground | null {
    if (place === HERE) return this.ground;
    const bucket = this.bucket(place);
    if (!bucket) return null;
    let client = this.clients.get(place);
    if (client?.bucket.key !== bucket.key || client.bucket.secret !== bucket.secret || client.bucket.region !== bucket.region) this.clients.set(place, client = new S3(bucket));
    return client;
  }

  private note(name: string, size: number, place: string): void {
    this.db.query('INSERT INTO files (name, size, place) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET size = excluded.size, place = excluded.place').run(name, size, place);
  }

  /** Those that were on the ground before there was a list of them. */
  learn(found: { name: string; size: number }[]): void {
    this.db.transaction(() => {
      const add = this.db.query('INSERT INTO files (name, size, place) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING');
      for (const { name, size } of found) if (typeOf(name)) add.run(name, size, HERE);
    })();
  }

  private async find(name: string): Promise<FileRow | null> {
    if (!typeOf(name)) return null;
    const known = this.db.query<FileRow, [string]>('SELECT * FROM files WHERE name = ?').get(name);
    if (known) return known;
    // The list can be older than the files, when the database came out of a backup.
    for (const place of [HERE, this.used?.id]) {
      const size = place ? await this.at(place)!.size(name) : null;
      if (place && size !== null) { this.note(name, size, place); return { name, size, place }; }
    }
    return null;
  }

  // --- In and out --------------------------------------------------------------------

  async keep({ headers, body }: Request | Response, limit = MEDIA_LIMIT): Promise<{ url: string; type: string } | { error: string; status: number }> {
    const type = headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    const ending = TYPES[type];
    if (!ending) return { error: 'type', status: 415 };
    return this.store(type, ending, headers, body, limit);
  }

  /** Something the server made, or read before it kept it. Gives its address. */
  async keepOwn(type: string, bytes: Uint8Array): Promise<string> {
    const kept = await this.store(type, OWN[type]!, new Headers({ 'content-length': String(bytes.length) }), new Response(bytes as Uint8Array<ArrayBuffer>).body, MEDIA_LIMIT);
    if ('error' in kept) throw new Error(kept.error);
    return kept.url;
  }

  private async store(type: string, ending: string, headers: Headers, body: ReadableStream<Uint8Array> | null, limit: number): Promise<{ url: string; type: string } | { error: string; status: number }> {
    const length = headers.get('content-length');
    const coming = body && await this.ground.take(body, limit, length && !headers.has('content-encoding') ? Number(length) : null);
    if (!coming) return { error: 'size', status: 413 };
    try {
      const name = `${coming.hash.slice(0, 32)}.${ending}`;
      if (!await this.find(name)) await this.place(name, coming, this.used?.id ?? HERE);
      return { url: `/media/${name}`, type };
    } finally {
      await coming.drop();
    }
  }

  private async place(name: string, coming: Coming, place: string): Promise<void> {
    const type = typeOf(name)!;
    if (place === HERE) await this.ground.put(name, coming, type);
    else await (this.at(place) as S3).put(name, await coming.open(), { ...coming, type });
    this.note(name, coming.size, place);
  }

  async serve(name: string, request: Request): Promise<Response> {
    try {
      const file = await this.find(name);
      const place = file && this.at(file.place);
      return place ? await answerWith(request, typeOf(name)!, file.size, (part) => place.read(name, part)) : new Response(null, { status: 404 });
    } catch (error) {
      if (!(error instanceof BucketTrouble)) throw error;
      console.error('bucket', name, error.message);
      return new Response(null, { status: 502 });
    }
  }

  /** One file to read as often as needed, or null when it is gone. */
  async open(name: string): Promise<{ stream(): Promise<ReadableStream<Uint8Array>> } | null> {
    const file = await this.find(name);
    const place = file && this.at(file.place);
    if (!place) return null;
    if (await place.size(name) === null) return null;
    return {
      stream: async () => {
        const body = await place.read(name);
        if (!body) throw new Error(`${name} is gone`);
        return new Response(body).body!;
      },
    };
  }

  /** For readers: files that anybody can have from their bucket are named by its address there. */
  outside<Of>(content: Of): Of {
    const { origin } = this;
    const whole = JSON.stringify(content);
    if (!whole.includes(`${origin}/media/`)) return content;
    const open = new Map<string, string>();
    for (const { id, public: address, prefix } of [...this.db.query<BucketRow, []>('SELECT * FROM buckets').all(), ...(this.fixed ? [{ ...this.fixed, id: idOf(this.fixed) }] : [])]) if (address) open.set(id, `${address}/${prefix}`);
    if (!open.size) return content;
    const place = this.db.query<{ place: string }, [string]>('SELECT place FROM files WHERE name = ?');
    return JSON.parse(whole.replaceAll(new RegExp(`${origin.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}/media/([a-f0-9]{32}\\.\\w+)`, 'gu'), (address, name: string) => {
      const base = open.get(place.get(name)?.place ?? '');
      return base ? `${base}${name}` : address;
    })) as Of;
  }

  // --- The owner's choice -------------------------------------------------------------

  storage(): Storage {
    const used = this.used;
    const { n, bytes } = this.db.query<{ n: number; bytes: number | null }, []>('SELECT COUNT(*) AS n, SUM(size) AS bytes FROM files').get()!;
    const fixed = Boolean(used && this.fixed && !this.db.query('SELECT 1 FROM buckets WHERE used = 1').get());
    return {
      here: this.ground.kind,
      bucket: used && { address: used.address, region: used.region, prefix: used.prefix, key: used.key, public: used.public, fixed },
      files: n,
      bytes: bytes ?? 0,
      elsewhere: this.db.query<{ n: number }, [string]>('SELECT COUNT(*) AS n FROM files WHERE place <> ?').get(used?.id ?? HERE)!.n,
      moving: this.moving && { ...this.moving },
      failed: this.failed,
    };
  }

  /** Tries a bucket with a file of its own, and only then puts new ones there. Null when all is well. */
  async connect(input: BucketInput): Promise<Refusal | null> {
    // A change to the one there is need not say its secret again.
    const used = this.db.query<BucketRow, []>('SELECT * FROM buckets WHERE used = 1').get();
    const wanted = bucketFrom({ ...input, secret: input.secret || (used && used.key === String(input.key ?? '').trim() ? used.secret : '') });
    if (typeof wanted === 'string') return { field: wanted };
    // The secret of one place is not sent on to another.
    if (!input.secret && used && new URL(used.address).host.split('.').slice(-2).join('.') !== new URL(wanted.address).host.split('.').slice(-2).join('.')) return { field: 'secret' };
    const found = await settle(wanted);
    if (!('address' in found)) return found;
    this.db.transaction(() => {
      this.db.query('UPDATE buckets SET used = 0').run();
      this.db.query(`INSERT INTO buckets (id, address, region, prefix, key, secret, public, used) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT (id) DO UPDATE SET region = excluded.region, key = excluded.key, secret = excluded.secret, public = excluded.public, used = 1`)
        .run(idOf(found), found.address, found.region, found.prefix, found.key, found.secret, found.public);
    })();
    this.failed = 0;
    return null;
  }

  /** New files stay on the ground from here on. Those in the bucket are still read from there. */
  leave(): void {
    this.db.query('UPDATE buckets SET used = 0').run();
    this.failed = 0;
    this.forget();
  }

  /** Keys to a bucket that holds nothing of ours any more are not kept. */
  private forget(): void {
    this.db.query('DELETE FROM buckets WHERE used = 0 AND id NOT IN (SELECT place FROM files)').run();
  }

  get busy(): boolean { return this.moving !== null; }

  /** Brings every file to where new ones go. Says at once whether there is anything to do. */
  move(done: () => void = () => undefined): boolean {
    if (this.moving) return true;
    const waiting = this.db.query<FileRow, [string]>('SELECT * FROM files WHERE place <> ? ORDER BY name').all(this.used?.id ?? HERE);
    if (!waiting.length) return false;
    this.moving = { done: 0, of: waiting.length };
    this.failed = 0;
    void (async () => {
      for (const file of waiting) {
        await this.bring(file).catch((error: unknown) => { this.failed += 1; console.error('move', file.name, error instanceof Error ? error.message : error); });
        this.moving!.done += 1;
      }
      this.moving = null;
      this.forget();
      done();
    })();
    return true;
  }

  private async bring({ name, place }: FileRow): Promise<void> {
    const to = this.used?.id ?? HERE;
    if (place === to) return;
    const from = this.at(place);
    const body = await from?.read(name);
    const coming = body && await this.ground.take(new Response(body).body!, Infinity, await from!.size(name));
    if (!coming) throw new Error('is not where it was');
    try {
      if (coming.hash.slice(0, 32) !== name.slice(0, 32)) throw new Error('is not what it was');
      await this.place(name, coming, to);
    } finally {
      await coming.drop();
    }
    // Pages out there may still show what is in a bucket. What is here is only ours,
    // and goes once the bucket says that it has all of it.
    if (place === HERE && await this.at(to)!.size(name) === coming.size) await this.ground.remove(name);
  }
}

async function attempt(bucket: Bucket): Promise<BucketTrouble | null> {
  try {
    await probe(bucket);
    return null;
  } catch (error) {
    if (error instanceof BucketTrouble) return error;
    throw error;
  }
}

/** Writes a file, reads it back and takes it away again. */
async function probe(bucket: Bucket): Promise<void> {
  const s3 = new S3(bucket);
  const name = `.inkstone-${crypto.randomUUID()}`;
  const word = new TextEncoder().encode(name);
  await s3.put(name, word, { type: 'text/plain', size: word.length, hash: createHash('sha256').update(word).digest('hex') });
  try {
    if (await new Response(await s3.read(name)).text() !== name) throw new BucketTrouble(200, 'other');
    if (bucket.public) {
      const seen = await fetch(`${bucket.public}/${bucket.prefix}${name}`, { signal: AbortSignal.timeout(15_000) }).then((response) => (response.ok ? response.text() : null), () => null);
      if (seen !== name) throw new BucketTrouble(0, 'public');
    }
  } finally {
    // A key that may not delete will do.
    await s3.remove(name).catch(() => undefined);
  }
}

/** The bucket as it answers: some want its name in front, some know their region better. */
async function settle(bucket: Bucket): Promise<Bucket | Refusal> {
  let first: BucketTrouble | null = null;
  for (const way of [bucket, hosted(bucket)]) {
    if (!way) continue;
    let trouble = await attempt(way);
    if (!trouble) return way;
    const region = trouble.said.match(/<Region>([\w-]+)/u)?.[1];
    if (region && region !== way.region) {
      const there = { ...way, region };
      trouble = await attempt(there);
      if (!trouble) return there;
    }
    // What it says of the first way is the thing to tell, unless that way was the trouble.
    if (!first || trouble.code === 'public') first = trouble;
    if (/^(?:public|InvalidAccessKeyId|SignatureDoesNotMatch|AccessDenied|NoSuchBucket)$/u.test(trouble.code)) break;
  }
  const { status, code } = first!;
  if (code === 'unreachable' || code === 'public') return { trouble: code };
  if (code === 'InvalidAccessKeyId') return { field: 'key', code };
  if (code === 'SignatureDoesNotMatch') return { field: 'secret', code };
  if (code === 'NoSuchBucket') return { field: 'bucket', code };
  if (code === 'AuthorizationHeaderMalformed') return { field: 'region', code };
  return { trouble: status === 401 || status === 403 ? 'denied' : 'other', code: code || String(status) };
}
