// A bucket that speaks S3: Cloudflare R2, AWS, Backblaze, MinIO and the many
// others. Over plain fetch, so it is the same on a machine and at the edge.

import { AwsClient } from 'aws4fetch';

export interface Bucket {
  /** Where its files stand, the bucket's own name included, without a slash at the end. */
  address: string;
  region: string;
  /** Goes before the name of each file: empty, or with a slash at its end. */
  prefix: string;
  key: string;
  secret: string;
  /** Where anybody can read the same files, without a slash at the end. Empty when nowhere. */
  public: string;
}

/** What somebody types, or a server is given. */
export interface BucketInput { endpoint?: unknown; bucket?: unknown; region?: unknown; prefix?: unknown; key?: unknown; secret?: unknown; public?: unknown }
export type BucketField = keyof BucketInput;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const web = (value: string): URL | null => {
  const url = URL.parse(/^https?:\/\//iu.test(value) ? value : `https://${value}`);
  return url && !url.username && !url.search && !url.hash ? url : null;
};
const bare = (url: URL) => url.href.replace(/\/+$/u, '');

/** These take the bucket's name in front of their own only. */
const HOSTED = /\.(?:aliyuncs\.com|myqcloud\.com|myhuaweicloud\.com|volces\.com)$/u;

/** Most say it in their address. */
export function regionOf(host: string): string {
  if (host.endsWith('.r2.cloudflarestorage.com')) return 'auto';
  return host.match(/(?:^|\.)(?:s3|cos|obs)[.-](?:dualstack\.)?([a-z]{2,}-[a-z0-9-]+)\./u)?.[1] ?? host.match(/(?:^|\.)oss-([a-z0-9-]+)\./u)?.[1] ?? 'us-east-1';
}

/** A bucket, or the field that will not do. */
export function bucketFrom(input: BucketInput): Bucket | BucketField {
  const endpoint = web(text(input.endpoint));
  if (!text(input.endpoint) || !endpoint) return 'endpoint';
  // Some places show the address with the bucket at its end already.
  const [inPath = '', ...deeper] = endpoint.pathname.split('/').filter(Boolean);
  const name = text(input.bucket) || inPath;
  if (!/^[a-z0-9][\w.-]{1,62}$/iu.test(name)) return 'bucket';
  if (deeper.length || (inPath && inPath !== name)) return 'endpoint';
  const hosted = endpoint.hostname.startsWith(`${name}.`) || HOSTED.test(endpoint.hostname);
  const address = !hosted ? `${endpoint.origin}/${name}` : endpoint.hostname.startsWith(`${name}.`) ? endpoint.origin : `${endpoint.protocol}//${name}.${endpoint.host}`;
  const prefix = text(input.prefix).replace(/^\/+|\/+$/gu, '');
  if (prefix.length > 200 || !/^[\w./-]*$/u.test(prefix) || prefix.split('/').some((part) => /^\.+$/u.test(part))) return 'prefix';
  const key = text(input.key);
  if (!key) return 'key';
  const secret = text(input.secret);
  if (!secret) return 'secret';
  const open = text(input.public);
  const reader = open ? web(open) : null;
  if (open && !reader) return 'public';
  return { address, region: text(input.region) || regionOf(endpoint.hostname), prefix: prefix && `${prefix}/`, key, secret, public: reader ? bare(reader) : '' };
}

/** The same bucket with its name in front of the host, if that can be. */
export function hosted({ address, ...rest }: Bucket): Bucket | null {
  const url = new URL(address);
  const name = url.pathname.slice(1);
  return name && !/^[\d.]+$|^\[|^localhost$/u.test(url.hostname) ? { ...rest, address: `${url.protocol}//${name}.${url.host}` } : null;
}

export class BucketTrouble extends Error {
  /** `code`: the bucket's own word for it, or `unreachable`. */
  constructor(readonly status: number, readonly code: string, readonly said = '') { super(`The bucket answered ${status} ${code}`); }
}

const PATIENCE_MS = 20_000;
/** For what takes as long as the file is large. */
const LONG_PATIENCE_MS = 15 * 60_000;

export class S3 {
  private client: AwsClient;

  constructor(readonly bucket: Bucket) {
    this.client = new AwsClient({ accessKeyId: bucket.key, secretAccessKey: bucket.secret, region: bucket.region, service: 's3' });
  }

  private async ask(method: string, name: string, { headers = {}, body, patience = PATIENCE_MS }: { headers?: Record<string, string>; body?: BodyInit; patience?: number } = {}): Promise<Response> {
    const url = `${this.bucket.address}/${this.bucket.prefix}${name}`;
    // Signed on its own: a body that streams can be handed over only once.
    const signed = await this.client.sign(url, { method, headers });
    // Told when it begins to answer; how long it then takes depends on the file.
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), patience);
    try {
      return await fetch(url, { method, headers: signed.headers, body, signal: stop.signal, redirect: 'manual' });
    } catch {
      throw new BucketTrouble(0, 'unreachable');
    } finally {
      clearTimeout(timer);
    }
  }

  private async trouble(response: Response): Promise<BucketTrouble> {
    const said = (await response.text().catch(() => '')).slice(0, 4000);
    return new BucketTrouble(response.status, said.match(/<Code>([^<]*)/u)?.[1] ?? '', said);
  }

  /** `hash`: the SHA-256 of all of it in hex. The bucket refuses what does not match. */
  async put(name: string, body: BodyInit, { type, size, hash }: { type: string; size: number; hash: string }): Promise<void> {
    const response = await this.ask('PUT', name, {
      headers: { 'Content-Type': type, 'Content-Length': String(size), 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Amz-Content-Sha256': hash },
      body,
      patience: LONG_PATIENCE_MS,
    });
    if (!response.ok) throw await this.trouble(response);
    await response.body?.cancel();
  }

  async size(name: string): Promise<number | null> {
    const response = await this.ask('HEAD', name);
    if (response.status === 404) return null;
    if (!response.ok) throw await this.trouble(response);
    return Number(response.headers.get('content-length'));
  }

  /** `part`: from which byte to which, both included. */
  async read(name: string, part?: [number, number]): Promise<ReadableStream<Uint8Array> | null> {
    const response = await this.ask('GET', name, { headers: part ? { Range: `bytes=${part[0]}-${part[1]}` } : {} });
    if (response.status === 404) return null;
    if (!response.ok || (part && response.status !== 206)) throw await this.trouble(response);
    return response.body;
  }

  async remove(name: string): Promise<void> {
    const response = await this.ask('DELETE', name);
    if (!response.ok && response.status !== 404) throw await this.trouble(response);
  }
}
