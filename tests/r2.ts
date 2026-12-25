// R2 and the two streams of Cloudflare's that are used with it, in memory, as
// their documentation says they behave. A stream is taken only when its length
// is known, parts of an upload are all as large but the last, and at most a
// thousand keys go in one removal or come in one listing.

const known = new WeakMap<ReadableStream, number>();

class Fixed extends TransformStream<Uint8Array, Uint8Array> {
  constructor(length: number) {
    let seen = 0;
    super({
      transform(chunk, to) {
        seen += chunk.length;
        if (seen > length) throw new TypeError('more than the length said');
        to.enqueue(chunk);
      },
      flush() { if (seen !== length) throw new TypeError('less than the length said'); },
    });
    known.set(this.readable, length);
  }
}
(globalThis as Record<string, unknown>).FixedLengthStream = Fixed;

interface Kept { bytes: Uint8Array; uploaded: Date }
const PART = 5 * 1024 * 1024;

export class FakeR2 {
  objects = new Map<string, Kept>();
  /** Uploads in parts that are neither completed nor aborted. */
  open = 0;
  /** What was asked of it, by name. */
  asked: string[] = [];
  /** How many a listing gives at once. */
  page = 1000;

  private async bytes(body: ReadableStream<Uint8Array> | Uint8Array): Promise<Uint8Array> {
    if (body instanceof Uint8Array) return body.slice();
    if (!known.has(body)) { await body.cancel(); throw new TypeError('a stream has to have a known length'); }
    return new Uint8Array(await new Response(body).arrayBuffer());
  }

  async head(key: string) {
    this.asked.push('head');
    const found = this.objects.get(key);
    return found ? { size: found.bytes.length, uploaded: found.uploaded } : null;
  }

  async get(key: string, options?: { range: { offset: number; length: number } }) {
    this.asked.push('get');
    const found = this.objects.get(key);
    if (!found) return null;
    const { offset, length } = options?.range ?? { offset: 0, length: found.bytes.length };
    if (options && (offset < 0 || offset >= found.bytes.length || length <= 0)) throw new RangeError('the range cannot be satisfied');
    // `size` is that of the whole object, also when a range was asked for.
    return { size: found.bytes.length, body: new Response(found.bytes.slice(offset, offset + length)).body! };
  }

  async put(key: string, body: ReadableStream<Uint8Array> | Uint8Array) {
    this.asked.push('put');
    const bytes = await this.bytes(body);
    this.objects.set(key, { bytes, uploaded: new Date() });
  }

  async delete(keys: string | string[]) {
    this.asked.push('delete');
    const all = [keys].flat();
    if (all.length > 1000) throw new RangeError('more than a thousand keys');
    for (const key of all) this.objects.delete(key);
  }

  async list({ prefix = '', cursor }: { prefix?: string; cursor?: string } = {}) {
    this.asked.push('list');
    const keys = [...this.objects.keys()].sort().filter((key) => key.startsWith(prefix) && (!cursor || key > cursor));
    const objects = keys.slice(0, this.page).map((key) => ({ key, uploaded: this.objects.get(key)!.uploaded }));
    return { objects, truncated: keys.length > objects.length, cursor: objects.at(-1)?.key };
  }

  async createMultipartUpload(key: string) {
    this.asked.push('create');
    this.open += 1;
    const parts = new Map<number, Uint8Array>();
    return {
      uploadPart: async (partNumber: number, body: Uint8Array) => { this.asked.push('part'); parts.set(partNumber, body.slice()); return { partNumber, etag: `${partNumber}` }; },
      complete: async (said: { partNumber: number }[]) => {
        this.asked.push('complete');
        const all = said.map(({ partNumber }) => parts.get(partNumber)!);
        if (all.slice(0, -1).some((part) => part.length !== all[0]!.length || part.length < PART)) throw new Error('parts before the last are all as large, and 5 MiB or more');
        this.objects.set(key, { bytes: new Uint8Array(await new Blob(all as BlobPart[]).arrayBuffer()), uploaded: new Date() });
        this.open -= 1;
      },
      abort: async () => { this.asked.push('abort'); this.open -= 1; },
    };
  }
}
