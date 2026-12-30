// Pictures, sound, film and papers that belong to posts. Named after their own content,
// so an address never changes meaning and the same file is kept once. In a text
// they always stand under this server's address, `/media/…`; where the bytes
// lie, here or in a bucket, can change without touching a word.

import { createHash } from 'node:crypto';

import { clean } from 'unheic/clean';

import { PAPERS } from '../shared/attachments.ts';
import { TRASH_DAYS } from '../shared/model.ts';
import type { Kind } from '../shared/usage.ts';
import type { Part } from '../shared/crop.ts';
import { watch, type Database, type Watched } from './db.ts';
import { packedIn } from './packed.ts';
import { bucketFrom, BucketTrouble, hosted, S3, type Bucket, type BucketField, type BucketInput } from './s3.ts';

const TYPES: Record<string, string> = {
  'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
  'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/mp3': 'mp3', 'image/jpg': 'jpg',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  ...Object.fromEntries(Object.entries(PAPERS).map(([ending, type]) => [type, ending])),
};
/** What widgets are made of. Only the server puts these here, and gives them out as nothing but text. */
const OWN: Record<string, string> = { 'text/jsx': 'jsx', 'text/html': 'html', 'text/javascript': 'js', 'audio/mpeg': 'mp3' };
/** A phone's film of a few minutes. */
export const MEDIA_LIMIT = 500 * 1024 * 1024;
export const PREVIEW_LIMIT = 4096;
/** A picture is looked through as a whole. A larger one is kept unread. */
const PICTURE_LIMIT = 64 * 1024 * 1024;
/** So much out of a bucket may be read whole before it goes out. */
const AT_ONCE = 4 * 1024 * 1024;
/** As long a copy of a larger one stays after it was last asked for, and as much room all of them may take. */
const [COPY_MS, COPIES] = [60_000, 1024 * 1024 * 1024];
/** Pictures that Ghost takes. */
export const IN_GHOST = /\.(?:jpe?g|png|gif|webp|svg)$/u;
/** How wide the smaller ones of a picture are, for whoever has a small screen. */
export const WIDTHS = [480, 800, 1320];
/** What each kind starts with. No SVG: that one can be drawn small as it is. */
const BEGINS = { 'image/webp': /^RIFF.{4}WEBP/su, 'image/png': /^\x89PNG\r\n/u, 'image/jpeg': /^\xff\xd8\xff/u };
export const MEDIA_NAME = /^[a-f0-9]{32}\.(\w+)$/u;
const IN_SIZES = /\.(?:webp|png|jpg)$/u;
/** From how many bytes on a picture is worth another look: a JPEG as large as this was made by a camera, not for a page. */
const HEAVY: Record<string, number> = { jpg: 800_000, png: 300_000, webp: 1_500_000 };
/** On its way in, one that a phone made for sending is looked at too. One that was made for a page gains too little, and stays. */
const COMING: Record<string, number> = { ...HEAVY, jpg: 200_000 };
/** What has to be gained by it. */
const GAIN = 0.2;
const isWorth = (size: number, before: number) => size <= before * (1 - GAIN);
/** A file nobody names may still be on its way into a text: a browser that was offline remembers it for so long. */
const REST_MS = TRASH_DAYS * 24 * 60 * 60_000;
export const HERE = 'here';
/** What needs no more than the bucket says of it. A paper is taken away under its name, an SVG may run nothing, and a MOV is called an MP4: that is said in `mediaHeaders`. */
const PLAIN = /\.(?:webp|png|jpg|gif|avif|mp3|m4a|wav|ogg|mp4|webm)$/u;

export const typeOf = (name: string): string | null => {
  const ending = name.match(MEDIA_NAME)?.[1];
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
  /** How many bytes may lie there, where more would cost something. */
  readonly most?: number;
  /** Where anybody may read what lies there, without asking this server. No stroke at its end. */
  readonly openAt?: string;
  /** Takes in a file of any size without holding it whole. Null when it is empty or larger than the limit. */
  take(body: ReadableStream<Uint8Array>, limit: number, length: number | null): Promise<Coming | null>;
  put(name: string, coming: Coming, type: string): Promise<void>;
  read(name: string, part?: [number, number]): Promise<BodyInit | null>;
  size(name: string): Promise<number | null>;
  remove(name: string): Promise<void>;
  /** The same picture as a WebP no larger than a page needs. Null for one that has to stay as it is. */
  lean?(picture: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null>;
  /** Lets go of what `small` and `finer` made of it. */
  forget?(name: string): Promise<void>;
  /** Cuts a picture down, where there is something that can open one. Null for a kind it cannot. `choose` is told the measures and gives the part in pixels. */
  /** The same picture no wider than this, made the first time it is asked for. Null for one that has to stay as it is. */
  small?(name: string, width: number, whole: () => Promise<Uint8Array<ArrayBuffer>>): Promise<Blob | null>;
  /** The same as AVIF, in this width or whole. Takes seconds, so it is made in the background once it was asked for. `ahead`: nobody waits for it yet, so it may also be put off. */
  finer?(name: string, width: number | null, whole: () => Promise<Uint8Array<ArrayBuffer>>, ahead?: boolean): Promise<Finer>;
  /** As Word can show it: JPEG or PNG, upright, and no larger than a page needs. Null for one that cannot be opened. */
  forWord?(picture: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null>;
  cut?(picture: Uint8Array<ArrayBuffer>, choose: (w: number, h: number) => Part): Promise<{ picture: Response; w: number; h: number } | null>;
}

/** An AVIF; or not yet; or never, as nothing would be gained or this machine is too small. */
export type Finer = Blob | 'later' | 'never';

/** All of it, or nothing when there is more than that. */
async function upTo(body: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of body) {
    size += part.length;
    if (size > limit) return null;
    parts.push(part);
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
}

export interface FileRow { name: string; size: number; place: string; at: string | null; lean: 'yes' | 'no' | 'now' | null }
interface BucketRow extends Bucket { id: string; used: number }

export const kindOf = (name: string): Kind => (typeOf(name)?.match(/^(image|video|audio)\//u)?.[1] as Kind | undefined) ?? 'other';

/** What the owner sees of it. The secret stays here. */
export interface Storage {
  here: Ground['kind'];
  /** Null when files stay on the ground. */
  bucket: { address: string; region: string; prefix: string; key: string; public: string; /** From the environment, so not to be changed here. */ fixed: boolean } | null;
  /** Every bucket that is known, the one in use too. */
  buckets: { id: string; address: string; prefix: string; used: boolean }[];
  files: number;
  bytes: number;
  /** How many there may be, where more would cost something. */
  most?: number;
  /** How much of it is what. */
  kinds: Record<Kind, number>;
  /** How many lie somewhere other than where new ones go. */
  elsewhere: number;
  moving: { done: number; of: number } | null;
  /** How many the last move left behind. */
  failed: number;
  /** Pictures that are being made smaller, and how many bytes that gave so far. */
  leaning: { done: number; of: number; saved: number } | null;
  /** What it gave the last time. */
  saved: number;
}

/** Why a bucket will not do: a field, or what went wrong on trying it. */
export type Refusal = { field: BucketField; code?: string } | { trouble: 'unreachable' | 'denied' | 'public' | 'other'; code?: string };

const idOf = ({ address, prefix }: Bucket) => createHash('sha256').update(`${address}|${prefix}`).digest('hex').slice(0, 16);

/** Papers are taken away and not opened here, whatever is in them. Called as they were, but never as another kind. */
const takenAway = (type: string, address: string): Record<string, string> => {
  const ending = Object.entries(PAPERS).find(([, paper]) => paper === type)?.[0];
  if (!ending) return {};
  const name = (new URL(address).searchParams.get('name') ?? '').replace(/\.\w+$/u, '').replace(/[\p{C}/\\]/gu, '').slice(0, 200).trim();
  const whole = encodeURIComponent(`${name || 'file'}.${ending}`.toWellFormed()).replace(/['()*]/gu, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);
  return { 'Content-Disposition': `attachment; filename*=UTF-8''${whole}` };
};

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
    headers: { ...mediaHeaders(type), ...takenAway(type, request.url), 'Content-Length': String(to - from + 1), ...(asked ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}) },
  });
}

/** Of a file in a bucket, on the disk for a moment. */
interface Copy { size: number; coming: Promise<Coming>; timer?: ReturnType<typeof setTimeout> }
type Out = { read(name: string, part?: [number, number]): Promise<BodyInit | null> };

export class Gone extends Error {}

export class Files {
  private clients = new Map<string, S3>();
  private moving: { done: number; of: number } | null = null;
  private failed = 0;
  private leaning: { done: number; of: number; saved: number } | null = null;
  private saved = 0;
  /** Files on their way out. The same one can come in again only once it is gone. */
  private dropping: Promise<unknown> = Promise.resolve();

  private db: Watched;
  constructor(db: Database, private ground: Ground, private fixed: Bucket | null, private origin: string) { this.db = watch(db); }

  /** Another word whenever an address that readers are given may be another one. */
  changed(): string {
    const buckets = this.db.turn('buckets');
    if (this.reach.turn !== buckets) this.reach = { turn: buckets, any: Boolean(this.ground.openAt || this.fixed?.public) || this.db.query("SELECT 1 FROM buckets WHERE public IS NOT NULL AND public <> ''").get() !== null };
    // Only then does it say where each of them lies.
    return this.reach.any ? `${buckets}:${this.db.turn('files')}` : `${buckets}`;
  }
  private reach = { turn: -1, any: false };

  // --- Where they lie ------------------------------------------------------------

  /** The bucket new files go to. One chosen in the app goes before the environment's. */
  /** What kind of place new ones go to. */
  get kept(): Ground['kind'] | 'bucket' { return this.used ? 'bucket' : this.ground.kind; }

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
    const here = (file: { size: number; place: string } | null) => (file?.place === HERE ? file.size : 0);
    const by = here({ size, place }) - here(this.db.query<{ size: number; place: string }, [string]>('SELECT size, place FROM files WHERE name = ?').get(name));
    this.counting(by, () => this.db.query('INSERT INTO files (name, size, place, at) VALUES (?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET size = excluded.size, place = excluded.place').run(name, size, place, new Date().toISOString()));
  }

  /** What lies on the ground, as it is: the list may be missing, or be from before a picture was made smaller. */
  learn(found: { name: string; size: number; at: string }[]): void {
    this.db.transaction(() => {
      const known = new Map(this.all().map((file) => [file.name, file]));
      const add = this.db.query('INSERT INTO files (name, size, place, at) VALUES (?, ?, ?, ?)');
      const when = this.db.query('UPDATE files SET at = ? WHERE name = ?');
      for (const { name, size, at } of found) {
        const file = known.get(name);
        if (!typeOf(name) || (file && file.place !== HERE)) continue;
        if (!file) { add.run(name, size, HERE, at); continue; }
        if (!file.at) when.run(at, name);
        if (file.size !== size || file.lean === 'now') this.found(file, size);
      }
    })();
  }

  /** A picture that is smaller than was written down is one that was made so. */
  private found({ name, size: before }: FileRow, size: number): void {
    this.db.query('UPDATE files SET size = ?, lean = ? WHERE name = ?').run(size, size !== before && IN_SIZES.test(name) ? 'yes' : null, name);
  }

  /** Looks again at pictures in a bucket that were being made smaller when the server stopped. `all`: at every one that may have been, as the list came out of a backup. */
  async mend(all = false): Promise<void> {
    const those = all ? this.all() : this.db.query<FileRow, []>("SELECT name, size, place, at, lean FROM files WHERE lean = 'now'").all();
    const unsure = those.filter(({ name, size, place, lean }) => place !== HERE && (lean === 'now' || (all && !lean && this.isHeavy(name, size))));
    for (const file of unsure) {
      const size = await this.at(file.place)?.size(file.name);
      if (typeof size === 'number') this.found(file, size);
    }
  }

  all(): FileRow[] { return this.db.query<FileRow, []>('SELECT name, size, place, at, lean FROM files').all(); }
  private isHeavy = (name: string, size: number, from = HEAVY) => IN_SIZES.test(name) && size >= from[name.split('.')[1]!]! && size <= PICTURE_LIMIT;

  private async find(name: string): Promise<FileRow | null> {
    if (!typeOf(name)) return null;
    const known = this.db.query<FileRow, [string]>('SELECT * FROM files WHERE name = ?').get(name);
    if (known) return known;
    // One that is on its way out is not there to be found, or it would be written down and then go.
    await this.dropping;
    // The list can be older than the files, when the database came out of a backup.
    for (const place of [HERE, this.used?.id]) {
      const size = place ? await this.at(place)!.size(name) : null;
      if (place && size !== null) { this.note(name, size, place); return this.db.query<FileRow, [string]>('SELECT * FROM files WHERE name = ?').get(name); }
    }
    return null;
  }

  // --- In and out --------------------------------------------------------------------

  /** A picture larger than a page needs is made smaller first. `asIs`: not this one, as earlier versions kept them. */
  async keep({ headers, body }: Request | Response, limit = MEDIA_LIMIT, asIs = false): Promise<{ url: string; type: string; size: number } | { error: string; status: number }> {
    const type = headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    const ending = TYPES[type];
    if (!ending) return { error: 'type', status: 415 };
    if (!body || !type.startsWith('image/') || headers.has('content-encoding') || Number(headers.get('content-length')) > PICTURE_LIMIT) return this.store(type, ending, headers, body, limit);
    // A picture is on a public page before long. Where it was taken stays out of it, whoever sends it.
    const bytes = await upTo(body, Math.min(limit, PICTURE_LIMIT));
    if (!bytes?.length) return { error: 'size', status: 413 };
    const file = new Blob([bytes], { type });
    const bare = await clean(file).catch(() => file);
    const less = !asIs && this.ground.lean && this.isHeavy(`.${ending}`, bare.size, COMING) ? await this.ground.lean(new Uint8Array(await bare.arrayBuffer())) : null;
    const kept = less && isWorth(less.length, bare.size) ? new Blob([less], { type: 'image/webp' }) : bare;
    return this.store(kept.type, TYPES[kept.type]!, new Headers({ 'content-length': String(kept.size) }), kept.stream(), limit);
  }

  /** Has the AVIFs of a picture that just came in made before the first reader asks. */
  prepare(url: string): void {
    const name = url.split('/').at(-1)!;
    const { finer } = this.ground;
    if (!finer || !IN_SIZES.test(name)) return;
    void (async () => { for (const width of [null, ...WIDTHS]) await this.ground.finer!(name, width, () => this.whole(name), true); })().catch((error: unknown) => console.error('avif', name, error));
  }

  private async whole(name: string): Promise<Uint8Array<ArrayBuffer>> {
    const file = await this.open(name);
    if (!file) throw new Error(`${name} is gone`);
    return new Response(await file.stream()).bytes();
  }

  /** Something the server made, or read before it kept it. Gives its address. `held`: lets go of the room that was held for it. */
  async keepOwn(type: string, bytes: Uint8Array, held?: () => void): Promise<string> {
    // A few letters of code always find room, and so does what room was held for, also where it came out larger than was thought: it is paid for, and the next one is refused.
    const kept = await this.store(type, OWN[type]!, new Headers({ 'content-length': String(bytes.length) }), new Response(bytes as Uint8Array<ArrayBuffer>).body, MEDIA_LIMIT, type.startsWith('text/'), held);
    if ('error' in kept) throw new Error(kept.error);
    return kept.url;
  }

  private async store(type: string, ending: string, headers: Headers, body: ReadableStream<Uint8Array> | null, limit: number, always = false, held?: () => void): Promise<{ url: string; type: string; size: number } | { error: string; status: number }> {
    const length = headers.get('content-length');
    const full = (size: number) => !always && !held && !this.hasRoom(size);
    // Before it is on its way, where it says how large it is. One of just that size may be the same once more.
    if (full(Number(length) || 0) && !this.db.query('SELECT 1 FROM files WHERE size = ? LIMIT 1').get(Number(length) || 0)) { await body?.cancel(); return { error: 'full', status: 413 }; }
    const coming = body && await this.ground.take(body, limit, length && !headers.has('content-encoding') ? Number(length) : null);
    if (!coming) return { error: 'size', status: 413 };
    try {
      const name = `${coming.hash.slice(0, 32)}.${ending}`;
      await this.dropping;
      if (!await this.find(name)) {
        if (full(coming.size)) return { error: 'full', status: 413 };
        // From here on it counts as on its way, and not twice.
        held?.();
        await this.place(name, coming, this.used?.id ?? HERE);
      // Whoever sends it once more means to use it.
      } else this.counting(0, () => this.db.query('UPDATE files SET at = ? WHERE name = ?').run(new Date().toISOString(), name));
      return { url: `/media/${name}`, type, size: coming.size };
    } finally {
      await coming.drop();
    }
  }

  /** Whether there is room on the ground for so many bytes more, beside those that are on their way. */
  private fits(size: number): boolean {
    return this.ground.most === undefined || this.lying() + this.onTheWay + size <= this.ground.most;
  }
  private onTheWay = 0;
  /** Whether so many bytes more would be kept. A bucket of one's own takes what it is given. */
  hasRoom(size: number): boolean { return Boolean(this.used) || this.fits(size); }

  /** Holds room for what is yet to be made, until it is told to let go. Null where there is none. */
  hold(size: number): (() => void) | null {
    if (!this.hasRoom(size)) return null;
    this.onTheWay += size;
    let left = size;
    return () => { this.onTheWay -= left; left = 0; };
  }

  /** How many bytes lie on the ground. Added up once, and again after any of it went. */
  private lying(): number {
    const packed = packedIn(this.db);
    const known = packed.get<number>('lying');
    if (known) return known.it;
    const bytes = this.db.query<{ bytes: number | null }, [string]>('SELECT SUM(size) AS bytes FROM files WHERE place = ?').get(HERE)!.bytes ?? 0;
    packed.put('lying', 0, bytes);
    return bytes;
  }
  /** Does what makes it so many bytes more. What is known of it stays known, or many files one after another would each have all of them added up. */
  private counting(by: number, work: () => void): void {
    const known = packedIn(this.db).get<number>('lying');
    work();
    if (known) packedIn(this.db).put('lying', 0, known.it + by);
  }

  private async place(name: string, coming: Coming, place: string, type = typeOf(name)!): Promise<void> {
    if (place === HERE) {
      this.onTheWay += coming.size;
      try { await this.ground.put(name, coming, type); } finally { this.onTheWay -= coming.size; }
    } else await (this.at(place) as S3).put(name, await coming.open(), { ...coming, type });
    this.note(name, coming.size, place);
  }

  async serve(name: string, request: Request): Promise<Response> {
    try {
      const file = await this.find(name);
      const place = file && this.at(file.place);
      const asked = Number(new URL(request.url).searchParams.get('w'));
      const width = WIDTHS.includes(asked) ? asked : null;
      const whole = async () => new Uint8Array(await new Response(await place!.read(name)).arrayBuffer());
      const asBlob = (blob: Blob, type: string) => answerWith(request, type, blob.size, (part) => Promise.resolve(part ? blob.slice(part[0], part[1] + 1) : blob));
      const comesFiner = place && this.ground.finer && IN_SIZES.test(name);
      // Only browsers ask for one, for a picture on a page. A program gets the file that is there.
      const finer = comesFiner && request.headers.get('accept')?.includes('image/avif') ? await this.ground.finer!(name, width, whole) : null;
      const said = (answer: Response): Response => {
        if (comesFiner) answer.headers.set('Vary', 'Accept');
        // Before long there is a better one.
        if (finer === 'later') answer.headers.set('Cache-Control', 'public, max-age=60');
        return answer;
      };
      if (finer instanceof Blob) {
        const answer = said(await asBlob(finer, 'image/avif'));
        // Not every cache between here and the reader minds `Vary`, and one that does not would give this to those who cannot open it.
        answer.headers.set('Cache-Control', 'private, max-age=31536000, immutable');
        return answer;
      }
      if (place && width && this.ground.small && IN_SIZES.test(name)) {
        const small = await this.ground.small(name, width, whole);
        if (small) return said(await asBlob(small, 'image/webp'));
      }
      // While it is being made smaller, what was written down of it may be a moment old.
      const size = place && (file.lean === 'now' ? await place.size(name) : file.size);
      return place && size !== null ? said(await answerWith(request, typeIn(file), size, (part) => (place === this.ground ? place.read(name, part) : this.fromBucket(place, name, size, part)))) : new Response(null, { status: 404 });
    } catch (error) {
      if (!(error instanceof BucketTrouble)) throw error;
      console.error('bucket', name, error.message);
      return new Response(null, { status: 502 });
    }
  }

  private copies = new Map<string, Copy>();

  /**
   * Out of a bucket, but with its length. Bun leaves that out for what streams,
   * and a cache in front of the server that was not told it, such as
   * Cloudflare's, gives nobody a part of a film: Safari then plays none. So what
   * is small is read first, and what is large goes over the disk.
   */
  private async fromBucket(place: Out, name: string, size: number, part?: [number, number]): Promise<BodyInit | null> {
    if ((part ? part[1] - part[0] + 1 : size) <= AT_ONCE) {
      const body = await place.read(name, part);
      return body && new Uint8Array(await new Response(body).arrayBuffer());
    }
    // Whoever asks for a part is told where it lies, and need not wait for all of it.
    const copy = part || this.ground.kind !== 'disk' ? null : await this.copyOf(place, name, size);
    return copy ? copy.open() : place.read(name, part);
  }

  private async copied(place: Out, name: string, size: number): Promise<Coming> {
    const body = await place.read(name);
    const coming = body === null ? null : await this.ground.take(new Response(body).body!, size, size);
    if (coming?.size === size) return coming;
    await coming?.drop();
    throw new Error(`${name} did not come whole`);
  }

  /** Null when it cannot be had, or there is no room for it. */
  private async copyOf(place: Out, name: string, size: number): Promise<Coming | null> {
    let copy = this.copies.get(name);
    if (!copy) {
      if ([...this.copies.values()].reduce((sum, one) => sum + one.size, size) > COPIES) return null;
      copy = { size, coming: this.copied(place, name, size) };
      this.copies.set(name, copy);
    }
    // It was made smaller since.
    if (copy.size !== size) return null;
    try {
      const coming = await copy.coming;
      clearTimeout(copy.timer);
      copy.timer = setTimeout(() => { this.copies.delete(name); void coming.drop(); }, COPY_MS);
      // The server does not stay up for this.
      (copy.timer as { unref?(): void }).unref?.();
      return coming;
    } catch (error) {
      if (this.copies.get(name) === copy) this.copies.delete(name);
      console.error('copy', error instanceof Error ? error.message : error);
      return null;
    }
  }

  /** Where nothing can open a picture it stays as it is. */
  forWord = (picture: Uint8Array<ArrayBuffer>): Promise<Uint8Array | null> => this.ground.forWord?.(picture) ?? Promise.resolve(picture);

  get cuts(): boolean { return Boolean(this.ground.cut); }

  /** A part of a picture as a picture of its own. The whole one stays. Null when it is no picture that can be opened. */
  async cut(picture: Response, choose: (w: number, h: number) => Part, limit: number): Promise<{ url: string; w: number; h: number } | { error: string } | null> {
    const type = picture.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    // One that moves would stand still, and a drawing would turn into dots.
    if (!type.startsWith('image/') || /gif|svg/u.test(type) || Number(picture.headers.get('content-length')) > limit) { await picture.body?.cancel(); return null; }
    const bytes = await picture.bytes();
    const done = bytes.length <= limit && await this.ground.cut!(bytes, choose);
    if (!done) return null;
    const kept = await this.keep(done.picture, limit);
    return 'error' in kept ? kept : { url: kept.url, w: done.w, h: done.h };
  }

  /** Made by the first browser that had the whole picture, as nothing here can open one. */
  keepPreview(name: string, bytes: Uint8Array): boolean {
    const type = Object.entries(BEGINS).find(([, begin]) => begin.test(Buffer.from(bytes.subarray(0, 12)).toString('latin1')))?.[0];
    if (!type || bytes.length > PREVIEW_LIMIT || !typeOf(name)?.startsWith('image/')) return false;
    this.db.query('INSERT INTO previews (name, type, bytes) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM files WHERE name = ?) ON CONFLICT (name) DO NOTHING').run(name, type, bytes, name);
    return true;
  }

  /** Nothing is an answer too: whoever asks can make one. */
  preview(name: string): Response {
    const kept = this.db.query<{ type: string; bytes: Uint8Array }, [string]>('SELECT type, bytes FROM previews WHERE name = ?').get(name);
    if (!kept) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    return new Response(kept.bytes as Uint8Array<ArrayBuffer>, { headers: mediaHeaders(kept.type) });
  }

  /** The first bytes of a file, at most so many. */
  async begins(name: string, most: number): Promise<Uint8Array<ArrayBuffer> | null> {
    const file = await this.find(name);
    const body = file && file.size > 0 && await this.at(file.place)?.read(name, [0, Math.min(most, file.size) - 1]);
    return body ? new Response(body).bytes() : null;
  }

  /** One file to read as often as needed, or null when it is gone. `look`: without it that is only found out when it is read, as Gone. */
  async open(name: string, look = true): Promise<{ stream(): Promise<ReadableStream<Uint8Array>> } | null> {
    const file = await this.find(name);
    const place = file && this.at(file.place);
    if (!place) return null;
    if (look && await place.size(name) === null) return null;
    return {
      stream: async () => {
        const body = await place.read(name);
        if (!body) throw new Gone(`${name} is gone`);
        return new Response(body).body!;
      },
    };
  }

  /** For readers: files that anybody can have from their bucket are named by its address there, and pictures from here come in several sizes. */
  outside<Of>(content: Of): Of {
    const { origin } = this;
    const said = JSON.stringify(content);
    if (!said.includes(`${origin}/media/`)) return content;
    const open = new Map<string, string>(this.ground.openAt ? [[HERE, `${this.ground.openAt}/`]] : []);
    for (const { id, public: address, prefix } of [...this.db.query<BucketRow, []>('SELECT * FROM buckets').all(), ...(this.fixed ? [{ ...this.fixed, id: idOf(this.fixed) }] : [])]) if (address) open.set(id, `${address}/${prefix}`);
    const place = this.db.query<{ place: string }, [string]>('SELECT place FROM files WHERE name = ?');
    const baseOf = (name: string) => {
      const at = open.size ? place.get(name)?.place : undefined;
      return at === undefined || (at === HERE && !PLAIN.test(name)) ? undefined : open.get(at);
    };
    const media = `${origin.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}/media/([a-f0-9]{32}\\.\\w+)`;
    // In JSON, where every quote has a stroke before it.
    const whole = !this.ground.small ? said : said.replaceAll(new RegExp(`<img (?:[^<>]*? )?src=\\\\"${media}\\\\"[^<>]*>`, 'gu'), (image, name: string) => {
      const wide = Number(image.match(/ width=\\"(\d+)\\"/u)?.[1]);
      // One from a bucket is read there, and this server may be out of a reader's reach.
      const sizes = !IN_SIZES.test(name) || / srcset=/u.test(image) || baseOf(name) ? [] : WIDTHS.filter((width) => width * 1.2 < wide);
      return sizes.length ? image.replace('<img ', `<img srcset=\\"${[...sizes.map((width) => `${origin}/media/${name}?w=${width} ${width}w`), `${origin}/media/${name} ${wide}w`].join(', ')}\\" sizes=\\"${/ loading=\\"lazy\\"/u.test(image) ? 'auto, ' : ''}100vw\\" `) : image;
    });
    if (!open.size) return whole === said ? content : JSON.parse(whole) as Of;
    return JSON.parse(whole.replaceAll(new RegExp(media, 'gu'), (address, name: string) => {
      const base = baseOf(name);
      return base ? `${base}${name}` : address;
    })) as Of;
  }

  // --- The owner's choice -------------------------------------------------------------

  storage(): Storage {
    const used = this.used;
    const all = this.db.query<{ name: string; size: number }, []>('SELECT name, size FROM files').all();
    const kinds: Storage['kinds'] = { image: 0, video: 0, audio: 0, other: 0 };
    for (const { name, size } of all) kinds[kindOf(name)] += size;
    const fixed = Boolean(used && this.fixed && !this.db.query('SELECT 1 FROM buckets WHERE used = 1').get());
    const elsewhere = this.db.query<{ n: number }, [string]>('SELECT COUNT(*) AS n FROM files WHERE place <> ?').get(used?.id ?? HERE)!.n;
    return {
      here: this.ground.kind,
      bucket: used && { address: used.address, region: used.region, prefix: used.prefix, key: used.key, public: used.public, fixed },
      buckets: this.known().map(({ id, address, prefix }) => ({ id, address, prefix, used: id === used?.id })),
      files: all.length,
      bytes: all.reduce((sum, { size }) => sum + size, 0),
      // Beside what lies elsewhere it would be held against more than counts for it.
      ...(used || elsewhere || !this.ground.most ? {} : { most: this.ground.most }),
      kinds,
      elsewhere,
      moving: this.moving && { ...this.moving },
      failed: this.failed,
      leaning: this.leaning && { ...this.leaning },
      saved: this.saved,
    };
  }

  private known(): (Bucket & { id: string })[] {
    const rows = this.db.query<BucketRow, []>('SELECT * FROM buckets ORDER BY rowid').all();
    const { fixed } = this;
    return fixed && !rows.some(({ id }) => id === idOf(fixed)) ? [{ ...fixed, id: idOf(fixed) }, ...rows] : rows;
  }

  /** New files go to this bucket again, if it still takes them. */
  async use(id: string): Promise<Refusal | null | undefined> {
    const bucket = this.known().find((one) => one.id === id);
    if (!bucket) return undefined;
    const trouble = await attempt(bucket);
    if (trouble) return refusal(trouble);
    this.db.transaction(() => {
      this.db.query('UPDATE buckets SET used = 0').run();
      // The one from the environment has no row, and is used when no other one is.
      this.db.query('UPDATE buckets SET used = 1 WHERE id = ?').run(id);
    })();
    this.failed = 0;
    this.forget();
    return null;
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

  get busy(): boolean { return this.moving !== null || this.leaning !== null; }

  /** Brings every file to where new ones go. Says at once whether there is anything to do. */
  move(done: () => void = () => undefined): boolean {
    if (this.moving) return true;
    if (this.leaning) return false;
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
    })().catch((error: unknown) => console.error('move', error));
    return true;
  }

  private async bring(file: FileRow): Promise<void> {
    const { name, place } = file;
    const to = this.used?.id ?? HERE;
    if (place === to) return;
    if (to === HERE && !this.fits(file.size)) throw new Error('has no room here');
    const from = this.at(place);
    const body = await from?.read(name);
    const coming = body && await this.ground.take(new Response(body).body!, Infinity, await from!.size(name));
    if (!coming) throw new Error('is not where it was');
    try {
      // One that was made smaller is no longer what its name was made of.
      if (file.lean === 'yes' ? coming.size !== file.size : coming.hash.slice(0, 32) !== name.slice(0, 32)) throw new Error('is not what it was');
      // Something else may have come while it was on its way.
      if (to === HERE && !this.fits(coming.size)) throw new Error('has no room here');
      await this.place(name, coming, to, typeIn(file));
    } finally {
      await coming.drop();
    }
    // Pages out there may still show what is in a bucket. What is here is only ours,
    // and goes once the bucket says that it has all of it.
    if (place === HERE && await this.at(to)!.size(name) === coming.size) await this.ground.remove(name);
  }

  // --- Room ---------------------------------------------------------------------------

  /** Whether something here can make pictures smaller. */
  get canLighten(): boolean { return Boolean(this.ground.lean); }

  /** Pictures that are larger than a page can show, where something here can make them smaller. */
  heavy(): FileRow[] {
    return this.ground.lean ? this.all().filter(({ name, size, lean }) => !lean && this.isHeavy(name, size)) : [];
  }

  /**
   * Makes them smaller, one after another. Each keeps its name and place, so no
   * text, no page out there and no version has to change. Says whether there is
   * anything to do.
   */
  lighten(): boolean {
    if (this.leaning) return true;
    const waiting = this.moving ? [] : this.heavy();
    if (!waiting.length) return false;
    this.leaning = { done: 0, of: waiting.length, saved: 0 };
    void (async () => {
      for (const file of waiting) {
        this.leaning!.saved += await this.lean(file).catch((error: unknown) => { console.error('smaller', file.name, error instanceof Error ? error.message : error); return 0; });
        this.leaning!.done += 1;
      }
      this.saved = this.leaning!.saved;
      this.leaning = null;
    })().catch((error: unknown) => console.error('smaller', error));
    return true;
  }

  /** How many bytes it gave. */
  private async lean({ name, place }: FileRow): Promise<number> {
    const from = this.at(place);
    const body = await from?.read(name);
    if (!body) return 0;
    const picture = new Uint8Array(await new Response(body).arrayBuffer());
    const less = await this.ground.lean!(picture);
    const note = this.db.query('UPDATE files SET lean = ? WHERE name = ?');
    const coming = less && isWorth(less.length, picture.length) && await this.ground.take(new Response(less).body!, Infinity, less.length);
    if (!coming) { note.run('no', name); return 0; }
    try {
      // Taken away in the meantime, it must not come back.
      if (!note.run('now', name).changes) return 0;
      await this.place(name, coming, place, 'image/webp');
      note.run('yes', name);
      return picture.length - coming.size;
    } finally {
      await coming.drop();
    }
  }

  /** Whether a file that nobody names has been here long enough for that to mean something. */
  rests = ({ at }: Pick<FileRow, 'at'>, now = Date.now()): boolean => at !== null && now - Date.parse(at) > REST_MS;
  /** Nobody knows since when these are here, so it counts from now on. */
  date(): void { this.db.query('UPDATE files SET at = ? WHERE at IS NULL').run(new Date().toISOString()); }

  /** Takes files away for good. */
  async drop(names: string[]): Promise<void> {
    const gone = this.db.transaction(() => names.flatMap((name) => {
      const file = this.db.query<FileRow, [string]>('SELECT * FROM files WHERE name = ?').get(name);
      for (const table of ['files', 'previews']) this.db.query(`DELETE FROM ${table} WHERE name = ?`).run(name);
      return file ?? [];
    }))();
    const before = this.dropping;
    this.dropping = (async () => {
      // Behind those still on their way, so that who waits for the last one waits for all.
      await before.catch(() => undefined);
      for (const { name, place } of gone) {
        await Promise.all([(this.at(place) as Ground | S3 | null)?.remove(name), this.ground.forget?.(name)]).catch((error: unknown) => console.error('drop', name, error instanceof Error ? error.message : error));
      }
    })();
    await this.dropping;
    this.forget();
  }

  /** What it is now, whatever its name says. */
  typeOf(name: string): string {
    return typeIn({ name, lean: this.db.query<Pick<FileRow, 'lean'>, [string]>('SELECT lean FROM files WHERE name = ?').get(name)?.lean ?? null });
  }

  /** What to call a copy of it, by what it is now. */
  called(name: string): string {
    const lean = this.db.query<{ lean: string | null }, [string]>('SELECT lean FROM files WHERE name = ?').get(name)?.lean;
    return lean === 'yes' ? name.replace(/\w+$/u, 'webp') : name;
  }
}

const typeIn = ({ name, lean }: Pick<FileRow, 'name' | 'lean'>): string => (lean === 'yes' ? 'image/webp' : typeOf(name)!);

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
  return refusal(first!);
}

function refusal({ status, code }: BucketTrouble): Refusal {
  if (code === 'unreachable' || code === 'public') return { trouble: code };
  if (code === 'InvalidAccessKeyId') return { field: 'key', code };
  if (code === 'SignatureDoesNotMatch') return { field: 'secret', code };
  if (code === 'NoSuchBucket') return { field: 'bucket', code };
  if (code === 'AuthorizationHeaderMalformed') return { field: 'region', code };
  return { trouble: status === 401 || status === 403 ? 'denied' : 'other', code: code || String(status) };
}
