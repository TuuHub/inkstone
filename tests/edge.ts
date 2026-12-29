// Cloudflare, as strict as it is, for what goes wrong only there: one object over bun:sqlite that sleeps
// and wakes, a bucket, the way out, and the Worker in front. Every number and rule has the page it was
// read on beside it. What is marked "workerd" was also seen in workerd 1.20260730.1, with the probes of
// tests/edge-probes.ts, and tests/edge-platform.test.ts holds the mock to what was seen there.
//
// One `edge()` at a time, but for those that are `beside` one another for edge-instead.ts. It puts itself in place of `Date`, `setTimeout`, `fetch`, `Response`,
// `WebSocketPair` and `FixedLengthStream`, and `close()` puts everything back.

import { Database } from 'bun:sqlite';
import { deserialize, serialize } from 'bun:jsc';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';

import worker, { Inkstone } from '#core/server/edge.ts';


// --- The numbers ---------------------------------------------------------------------------

export const LIMITS = {
  // https://developers.cloudflare.com/durable-objects/platform/limits/#sql-storage-limits
  likeBytes: 50, // workerd: the same
  parameters: 100, // workerd: the same, "too many SQL variables"
  statementBytes: 100_000, // "100 KB". workerd: 100,000 passes and 100,001 does not
  columns: 100, // workerd: the same
  depth: 100, // of an expression; no page names it, workerd: 100 terms pass and 101 do not
  valueBytes: 8 * 1000 * 1000, // "8 MB" string, BLOB or row. workerd stops a little later
  // https://developers.cloudflare.com/durable-objects/best-practices/websockets/#websocketserializeattachment
  attachmentBytes: 16_384, // workerd: the same
  // https://developers.cloudflare.com/durable-objects/platform/limits/ (received messages)
  messageBytes: 32 * 1024 * 1024,
  // https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/
  idleMs: 10_000, // workerd: asleep after 13 s without anything, awake with a timer pending
  // https://developers.cloudflare.com/durable-objects/api/alarms/ : 2 s, doubling, up to 6 retries. workerd: the same
  retryMs: 2000,
  retries: 6,
  // https://developers.cloudflare.com/workers/platform/limits/#subrequests (Free)
  subrequests: 50,
  internal: 1000,
  // https://developers.cloudflare.com/workers/platform/limits/#simultaneous-open-connections
  connections: 6,
  // https://developers.cloudflare.com/workers/platform/limits/#request-and-response-limits (Free zone)
  bodyBytes: 100 * 1000 * 1000,
  // https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ and https://developers.cloudflare.com/r2/platform/limits/
  deleteKeys: 1000,
  listKeys: 1000,
  keyBytes: 1024,
  // https://developers.cloudflare.com/r2/objects/multipart-objects/ : all parts but the last are as large as
  // one another and 5 MiB or more, the last no larger. workerd: the same, (10011) and (10048)
  partBytes: 5 * 1024 * 1024,
  parts: 10_000,
  // https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api
  recoveryMs: 30 * 24 * 3_600_000,
} as const;

/** A list in wrangler.jsonc, which is no JSON for its comments. */
function configured(name: string): string[] {
  const text = readFileSync(join(import.meta.dir, '../wrangler.jsonc'), 'utf8');
  return JSON.parse(new RegExp(`"${name}":\\s*(\\[[^\\]]*\\])`, 'u').exec(text)?.[1] ?? '[]') as string[];
}
/** The paths that the Worker sees before the files: https://developers.cloudflare.com/workers/static-assets/routing/worker-script/ */
const globs = (all: string[]) => all.map((glob) => new RegExp(`^${glob.replace(/[.+?^${}()|[\]\\]/gu, '\\$&').replaceAll('*', '.*')}$`, 'u'));
const first = globs(configured('run_worker_first').filter((glob) => !glob.startsWith('!')));
/** And those that it never sees, which are looked for among the files alone. These come before the others. */
const never = globs(configured('run_worker_first').filter((glob) => glob.startsWith('!')).map((glob) => glob.slice(1)));

/** What the released Worker is deployed with: https://developers.cloudflare.com/workers/configuration/compatibility-flags/ */
export function flagsAsDeployed(): string[] { return configured('compatibility_flags'); }

// --- What belongs to one event ---------------------------------------------------------------

/** One invocation: a request, a message, an alarm. Each has its own allowance. */
interface Event { object: Living | null; out: number; internal: number; waiting: number; queue: (() => void)[]; world: Edge }
/** One life of the object, from its constructor until it sleeps or is put down. */
interface Living { alive: boolean; busy: number; timers: Map<object, Timer>; gate: Promise<void> | null }
interface Timer { due: number; real: ReturnType<typeof setTimeout>; fire(): void; what: string }

const events = new AsyncLocalStorage<Event>();

// --- Globals -------------------------------------------------------------------------------

const Real = { Date, setTimeout, setInterval, clearTimeout, clearInterval, fetch, Response };
/** How far the test has moved the clock. */
let ahead = 0;
const now = () => Real.Date.now() + ahead;

class MovedDate extends Real.Date {
  constructor(...given: unknown[]) {
    if (given.length) super(...given as [number]);
    else super(now());
  }
  static now(): number { return now(); }
  static [Symbol.hasInstance](value: unknown): boolean { return value instanceof Real.Date; }
}

/** A `Response` that keeps what bun throws away: `encodeBody`, `webSocket` and the status of an upgrade. */
class EdgeResponse extends Real.Response {
  readonly manual: boolean;
  readonly socket: unknown;
  private readonly upgraded: boolean;
  constructor(body?: unknown, init?: ResponseInit & { encodeBody?: string; webSocket?: unknown }) {
    const upgraded = init?.status === 101;
    super(body as BodyInit, upgraded ? { ...init, status: 200 } : init);
    // https://developers.cloudflare.com/workers/runtime-apis/response/#the-encodebody-option: "automatic" unless said.
    this.manual = init?.encodeBody === 'manual';
    this.socket = init?.webSocket;
    this.upgraded = upgraded;
    const size = typeof body === 'string' ? Buffer.byteLength(body) : ArrayBuffer.isView(body) || body instanceof ArrayBuffer ? body.byteLength : body instanceof Blob ? body.size : null;
    if (size !== null && super.body) lengths.set(super.body, size);
  }
  override get status(): number { return this.upgraded ? 101 : super.status; }
  static [Symbol.hasInstance](value: unknown): boolean { return value instanceof Real.Response; }
}

/** Streams whose length is known, which is all a bucket takes. */
const lengths = new WeakMap<ReadableStream, number>();

/** https://developers.cloudflare.com/workers/runtime-apis/streams/transformstream/#fixedlengthstream. workerd: the same words. */
export class Fixed extends TransformStream<Uint8Array, Uint8Array> {
  constructor(length: number) {
    let through = 0;
    super({
      transform(chunk, to) {
        if (!ArrayBuffer.isView(chunk)) throw new TypeError('This TransformStream is being used as a byte stream, but received an object of non-ArrayBuffer/ArrayBufferView type on its writable side.');
        through += chunk.byteLength;
        if (through > length) throw new TypeError('Attempt to write too many bytes through a FixedLengthStream.');
        to.enqueue(chunk);
      },
      flush() { if (through < length) throw new TypeError('FixedLengthStream did not see all expected bytes before close().'); },
    });
    lengths.set(this.readable, length);
  }
}

// --- Sockets -------------------------------------------------------------------------------

/** How long a string or plain value is as V8 writes it, which is what the limit counts. */
function serialized(value: unknown): number {
  const varint = (n: number) => { let bytes = 1; while (n >= 128) { n = Math.floor(n / 128); bytes += 1; } return bytes; };
  const size = (one: unknown): number => {
    if (typeof one === 'string') { const wide = /[^\x00-\xff]/u.test(one); const bytes = one.length * (wide ? 2 : 1); return 1 + varint(bytes) + bytes; }
    if (one === null || one === undefined || typeof one === 'boolean') return 1;
    if (typeof one === 'number') return Number.isInteger(one) && Math.abs(one) < 2 ** 30 ? 1 + varint(Math.abs(one) * 2) : 9;
    if (one instanceof ArrayBuffer || ArrayBuffer.isView(one)) return 4 + varint(one.byteLength) + one.byteLength;
    if (one instanceof Map) return 3 + [...one].reduce((sum, [k, v]) => sum + size(k) + size(v), 0);
    if (one instanceof Set) return 3 + [...one].reduce((sum: number, v) => sum + size(v), 0);
    const entries = Object.entries(one as object);
    return 2 + varint(entries.length) + entries.reduce((sum, [k, v]) => sum + size(k) + size(v), 0);
  };
  return 2 + size(value);
}

/** The end the object holds. It and its attachment outlast a sleep, and nothing else. */
class ServerSocket {
  private attachment: Buffer | unknown = null;
  closed = false;
  accepted = false;
  /** When it was last answered for the object. */
  answered: Date | null = null;
  client!: Client;
  serializeAttachment(value: unknown): void {
    const copy = structuredClone(value);
    const size = serialized(copy);
    // https://developers.cloudflare.com/durable-objects/best-practices/websockets/#websocketserializeattachment
    if (size > LIMITS.attachmentBytes) throw new Error(`A WebSocket 'attachment' cannot be larger than ${LIMITS.attachmentBytes} bytes.'attachment' was ${size} bytes.`);
    this.attachment = copy;
  }
  deserializeAttachment(): unknown { return structuredClone(this.attachment); }
  send(message: string | Uint8Array | ArrayBuffer): void {
    if (this.closed) throw new TypeError("Can't call WebSocket send() after close().");
    this.client.got(typeof message === 'string' ? message : new Uint8Array(message as Uint8Array).slice());
  }
  close(code = 1000, reason = ''): void {
    if (this.closed) return;
    this.closed = true;
    this.client.ended(code, reason);
    // https://developers.cloudflare.com/workers/configuration/compatibility-flags/#websocket-auto-reply-to-close : the browser's
    // answer then reaches `webSocketClose`.
    void this.client.world.closedBy(this, code, reason);
  }
}

/** The browser's end. */
export class Client {
  readonly messages: (string | Uint8Array)[] = [];
  /** Set when the line is down, whoever ended it. */
  end: { code: number; reason: string } | null = null;
  private waiting: (() => void)[] = [];
  constructor(readonly world: Edge, private server: ServerSocket) {}
  got(message: string | Uint8Array): void { this.messages.push(message); this.woken(); }
  ended(code: number, reason: string): void { this.end ??= { code, reason }; this.woken(); }
  private woken(): void { for (const one of this.waiting.splice(0)) one(); }
  /** What was said, as far as it is words. */
  said(): any[] { return this.messages.filter((m): m is string => typeof m === 'string').map((m) => (/^[[{]/u.test(m) ? JSON.parse(m) : m)); }
  async until(true_: () => unknown, what = 'it', ms = 3000): Promise<void> {
    const end = Real.Date.now() + ms;
    while (!true_()) {
      if (Real.Date.now() > end || this.end) throw new Error(`Waited in vain for ${what}${this.end ? `, the line is down (${this.end.code})` : ''}`);
      await new Promise<void>((done) => { const timer = Real.setTimeout(done, 5); this.waiting.push(() => { Real.clearTimeout(timer); done(); }); });
    }
  }
  send(message: string | Uint8Array | object): Promise<void> {
    if (this.end) throw new Error('The line is down.');
    const plain = typeof message === 'string' || message instanceof Uint8Array ? message : JSON.stringify(message);
    return this.world.said(this.server, plain);
  }
  async close(code = 1000, reason = ''): Promise<void> {
    if (this.end) return;
    this.end = { code, reason };
    this.server.closed = true;
    await this.world.closedBy(this.server, code, reason);
  }
}

class AutoResponse { constructor(readonly request: string, readonly response: string) {} }

class Pair {
  0: { socket: ServerSocket };
  1: ServerSocket;
  constructor() { this[1] = new ServerSocket(); this[0] = { socket: this[1] }; }
}

// --- SQL -------------------------------------------------------------------------------------

interface Token { kind: 'word' | 'string' | 'name' | 'param' | 'punct' | 'space' | 'comment' | 'blob' | 'number'; text: string }
const TOKEN = /(\s+)|(--[^\n]*|\/\*[\s\S]*?\*\/)|([xX]'[0-9a-fA-F]*')|('(?:[^']|'')*')|("(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\])|(\?\d*|[:@$][A-Za-z_]\w*)|([A-Za-z_\u0080-\uffff][\w$\u0080-\uffff]*)|(\d+(?:\.\d+)?)|(\|\||<>|<=|>=|!=|==|->>|->|[\s\S])/gu;
const KINDS = ['space', 'comment', 'blob', 'string', 'name', 'param', 'word', 'number', 'punct'] as const;
function tokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((m) => ({ kind: KINDS[m.slice(1).findIndex((g) => g !== undefined)]!, text: m[0] }));
}
const solid = (all: Token[]) => all.filter((t) => t.kind !== 'space' && t.kind !== 'comment');
const upper = (t: Token | undefined) => t?.text.toUpperCase() ?? '';
const bare = (name: string) => name.replace(/^["'`[]|["'`\]]$/gu, '');

/** Split where a statement ends. A trigger's own semicolons do not end it. */
function statements(all: Token[]): Token[][] {
  const found: Token[][] = [[]];
  for (const token of all) {
    const here = found.at(-1)!;
    if (token.text === ';') {
      const words = solid(here);
      if (!words.some((t) => upper(t) === 'TRIGGER') || upper(words.at(-1)) === 'END') { found.push([]); continue; }
    }
    here.push(token);
  }
  return found;
}

/** workerd: what is let through. Anything else is "not authorized". */
const PRAGMAS = new Set(['table_list', 'table_info', 'table_xinfo', 'index_list', 'index_info', 'index_xinfo', 'foreign_key_list', 'foreign_key_check', 'foreign_keys', 'defer_foreign_keys', 'quick_check', 'optimize', 'case_sensitive_like', 'recursive_triggers', 'legacy_alter_table', 'ignore_check_constraints', 'reverse_unordered_selects', 'data_version', 'page_size']);
const bytes = (value: unknown) => (typeof value === 'string' ? Buffer.byteLength(value) : ArrayBuffer.isView(value) ? value.byteLength : 8);
const sqlError = (message: string) => new Error(message);
const tooBig = () => sqlError('string or blob too big: SQLITE_TOOBIG');

/** What the platform makes of a value: https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#exec and workerd. */
function bound(value: unknown): string | number | Uint8Array | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'bigint') throw new TypeError('Cannot convert a BigInt value to a number');
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === 'number' || typeof value === 'string' || value instanceof Uint8Array) return value;
  // workerd: `true` is kept as the word "true".
  return String(value);
}

class Sql {
  private indexes = new Map<string, { columns: Set<string>[]; auto: boolean }>();
  constructor(readonly db: Database) {
    // workerd: on, and cannot be turned off.
    db.exec('PRAGMA foreign_keys = ON');
  }

  exec(query: string, given: unknown[]) {
    // https://developers.cloudflare.com/durable-objects/platform/limits/#sql-storage-limits
    if (Buffer.byteLength(query) > LIMITS.statementBytes) throw sqlError('statement too long: SQLITE_TOOBIG');
    const parts = statements(tokens(query));
    const last = parts.at(-1)!;
    // workerd: a comment after the last semicolon is a statement without any.
    if (parts.length > 1 && !solid(last).length && last.some((t) => t.kind === 'comment')) throw sqlError('SQL code did not contain a statement.');
    const real = parts.filter((part) => solid(part).length);
    if (!real.length) throw sqlError('SQL code did not contain a statement.');
    // With several, the values are for the last one and so is the answer (same page, #exec).
    let answer!: ReturnType<Sql['one']>;
    real.forEach((part, at) => { answer = this.one(part, at === real.length - 1 ? given : []); });
    return answer;
  }

  private one(all: Token[], given: unknown[]) {
    const words = solid(all);
    const first = upper(words[0]);
    if (['BEGIN', 'COMMIT', 'END', 'ROLLBACK', 'SAVEPOINT', 'RELEASE'].includes(first)) throw sqlError('To execute a transaction, please use the state.storage.transaction() or state.storage.transactionSync() APIs instead of the SQL BEGIN TRANSACTION or SAVEPOINT statements.');
    if (first === 'ATTACH' || first === 'DETACH') throw sqlError('not authorized: SQLITE_AUTH');
    if (first === 'VACUUM') throw sqlError('cannot VACUUM from within a transaction: SQLITE_ERROR');
    if (first === 'PRAGMA' && !PRAGMAS.has(bare(words[2]?.text === '.' ? words[3]!.text : words[1]!.text).toLowerCase())) throw sqlError('not authorized: SQLITE_AUTH');
    if (first === 'CREATE' && /^TEMP(ORARY)?$/u.test(upper(words[1]))) throw sqlError('not authorized: SQLITE_AUTH');
    if (words.some((t) => (t.kind === 'word' || t.kind === 'name') && bare(t.text).startsWith('_cf_'))) throw sqlError('not authorized: SQLITE_AUTH');
    const fn = words.find((t, i) => words[i + 1]?.text === '(' && /^(?:sqlite_version|sqlite_source_id|load_extension)$/iu.test(t.text));
    if (fn) throw sqlError(`not authorized to use function: ${fn.text}: SQLITE_ERROR`);

    // workerd: an expression is at most 100 deep, so a chain of 101 terms is one too many.
    const chains = [0];
    for (const word of words) {
      if (word.text === '(') chains.push(0);
      else if (word.text === ')') chains.pop();
      else if (word.text === ',' || /^(?:WHERE|SELECT|SET|WHEN|THEN|ON|HAVING)$/u.test(upper(word))) chains[chains.length - 1] = 0;
      else if (/^(?:AND|OR|\+|-|\*|\/|\|\|)$/u.test(upper(word)) && (chains[chains.length - 1] = chains.at(-1)! + 1) >= LIMITS.depth) throw sqlError(`Expression tree is too large (maximum depth ${LIMITS.depth}): SQLITE_ERROR`);
    }

    // Which value each `?` stands for.
    const numbered = new Map<Token, number>();
    let count = 0;
    const named = new Map<string, number>();
    for (const token of words) {
      if (token.kind !== 'param') continue;
      let at = token.text === '?' ? count + 1 : token.text[0] === '?' ? Number(token.text.slice(1)) : named.get(token.text) ?? count + 1;
      if (token.text[0] !== '?') named.set(token.text, at);
      numbered.set(token, at);
      count = Math.max(count, at);
    }
    if (count > LIMITS.parameters) throw sqlError('too many SQL variables: SQLITE_ERROR');
    // workerd: neither fewer nor more.
    if (count !== given.length) throw sqlError('Wrong number of parameter bindings for SQL query.');
    const values = given.map(bound);
    for (const value of values) if (bytes(value) > LIMITS.valueBytes) throw tooBig();
    if (/^(?:INSERT|UPDATE|REPLACE)$/u.test(first) && values.reduce<number>((sum, v) => sum + bytes(v), 0) > LIMITS.valueBytes) throw tooBig();
    this.likes(words, numbered, values);

    // workerd: every JavaScript number is bound as a REAL, so `5 / ?` with 2 is 2.5 and a TEXT
    // column keeps "1.0". bun binds whole numbers as integers.
    const text = all.map((token) => {
      const at = numbered.get(token);
      if (at === undefined) return token.text;
      return typeof values[at - 1] === 'number' ? `+CAST(?${at} AS REAL)` : `?${at}`;
    }).join('');

    // workerd: foreign keys stay on.
    if (first === 'PRAGMA' && /foreign_keys\s*=/iu.test(text) && !/defer/iu.test(text)) return { rows: [], columnNames: [], rowsWritten: 0 };
    const upsert = /\bDO\s+UPDATE\b/iu.test(text) ? this.target(words) : null;
    const held = () => (upsert ? this.db.query<{ n: number }, []>(`SELECT count(*) AS n FROM "${upsert.table}"`).get()!.n : 0);
    const heldBefore = held();
    const total = () => this.db.query<{ n: number }, []>('SELECT total_changes() AS n').get()!.n;
    const before = total();
    const statement = this.db.query(text);
    let rows: Record<string, unknown>[];
    try {
      rows = statement.all(...values as never[]) as Record<string, unknown>[];
    } catch (error) {
      // workerd: its own words end with what SQLite calls it.
      const { message, code = 'SQLITE_ERROR' } = error as Error & { code?: string };
      throw sqlError(code.startsWith('SQLITE_CONSTRAINT') ? `${message}: SQLITE_CONSTRAINT (extended: ${code})` : `${message}: ${code}`);
    }
    const columnNames = statement.columnNames;
    if (columnNames.length > LIMITS.columns) throw sqlError('too many columns in result set: SQLITE_ERROR');
    const changed = total() - before;
    let rowsWritten = 0;
    if (first === 'CREATE' || first === 'ALTER') {
      this.indexes.clear();
      for (const { name } of this.db.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
        if (this.db.query<{ n: number }, [string]>('SELECT count(*) AS n FROM pragma_table_info(?)').get(name)!.n > LIMITS.columns) {
          this.db.exec(`DROP TABLE "${name}"`);
          throw sqlError(`too many columns on ${name}: SQLITE_ERROR`);
        }
      }
    }
    if (first === 'DROP') this.indexes.clear();
    if (changed) {
      const rows = this.db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n;
      const added = upsert ? held() - heldBefore : rows;
      rowsWritten = changed + this.indexWrites(words, added);
      // What an upsert changed instead of putting in counts as an update of the columns it sets.
      if (upsert && rows > added) rowsWritten += this.indexWrites(words.slice(words.findIndex((t, i) => upper(t) === 'UPDATE' && upper(words[i - 1]) === 'DO')), rows - added, upsert.table);
    }
    for (const row of rows) {
      for (const [name, value] of Object.entries(row)) {
        if (bytes(value) > LIMITS.valueBytes) throw tooBig();
        // A BLOB comes back as an ArrayBuffer (https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/). workerd: the same.
        if (value instanceof Uint8Array) row[name] = new Uint8Array(value).buffer;
      }
    }
    return { rows, columnNames, rowsWritten };
  }

  /** What a pattern is made of, as far as the statement and its values say: literals and `?`, joined by `||`. */
  private likes(words: Token[], numbered: Map<Token, number>, values: ReturnType<typeof bound>[]): void {
    words.forEach((word, i) => {
      if (!/^(?:LIKE|GLOB)$/u.test(upper(word))) return;
      let size = 0;
      let at = i + 1;
      for (;;) {
        let depth = 0;
        do {
          const token = words[at];
          if (!token) break;
          if (token.text === '(') depth += 1;
          else if (token.text === ')') depth -= 1;
          else if (token.kind === 'string') size += Buffer.byteLength(token.text.slice(1, -1).replaceAll("''", "'"));
          else if (token.kind === 'param') size += bytes(values[numbered.get(token)! - 1]);
          at += 1;
          // A call: its brackets belong to the name before them.
          if (depth === 0 && words[at]?.text !== '(') break;
        } while (at < words.length);
        if (words[at]?.text !== '||') break;
        at += 1;
      }
      if (size > LIMITS.likeBytes) throw sqlError('LIKE or GLOB pattern too complex: SQLITE_ERROR');
    });
  }

  /** The table a statement writes to. */
  private target(words: Token[]): { table: string; isUpdate: boolean; at: number } | null {
    let at = words.findIndex((t) => /^(?:INSERT|REPLACE|UPDATE)$/u.test(upper(t)));
    if (at < 0) return null;
    const isUpdate = upper(words[at]) === 'UPDATE';
    if (isUpdate) at += upper(words[at + 1]) === 'OR' ? 3 : 1;
    else at = words.findIndex((t, i) => i > at && upper(t) === 'INTO') + 1;
    if (words[at + 1]?.text === '.') at += 2;
    return { table: bare(words[at]!.text), isUpdate, at };
  }

  /**
   * "Every row update of an index counts as an additional row" (https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/).
   * workerd: so it is for rows put in and changed. Rows taken out count once. A table that numbers itself
   * with AUTOINCREMENT writes that number too.
   */
  private indexWrites(words: Token[], rows: number, of?: string): number {
    if (!words.some((t) => /^(?:INSERT|REPLACE|UPDATE)$/u.test(upper(t)))) return 0;
    const target = of ? { table: of, isUpdate: true, at: 0 } : this.target(words);
    if (!target) return 0;
    const { table, isUpdate, at } = target;
    let known = this.indexes.get(table);
    if (!known) {
      const sql = this.db.query<{ sql: string }, [string]>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)?.sql ?? '';
      const columns = this.db.query<{ name: string; origin: string }, [string]>('SELECT name, origin FROM pragma_index_list(?)').all(table)
        // Without a rowid the primary key is the table itself.
        .filter(({ origin }) => !(origin === 'pk' && /WITHOUT\s+ROWID/iu.test(sql)))
        .map(({ name }) => new Set(this.db.query<{ name: string }, [string]>('SELECT name FROM pragma_index_info(?)').all(name).map((c) => c.name)));
      this.indexes.set(table, known = { columns, auto: /AUTOINCREMENT/iu.test(sql) });
    }
    if (!isUpdate) return rows * known.columns.length + (known.auto ? 1 : 0);
    const set = new Set<string>();
    for (let i = words.findIndex((t, j) => j >= at && upper(t) === 'SET') + 1, depth = 0; i > 0 && i < words.length; i += 1) {
      if (words[i]!.text === '(') depth += 1;
      if (words[i]!.text === ')') depth -= 1;
      if (depth === 0 && upper(words[i]) === 'WHERE') break;
      if (depth === 0 && words[i + 1]?.text === '=' && /^(?:SET|,)$/u.test(upper(words[i - 1]))) set.add(bare(words[i]!.text));
    }
    return rows * known.columns.filter((columns) => [...columns].some((c) => set.has(c))).length;
  }
}

function cursor({ rows, columnNames, rowsWritten }: { rows: Record<string, unknown>[]; columnNames: string[]; rowsWritten: number }) {
  let at = 0;
  const made = {
    columnNames, rowsWritten, rowsRead: rows.length,
    next: () => (at < rows.length ? { done: false as const, value: rows[at++]! } : { done: true as const, value: undefined }),
    toArray: () => rows.slice(at, at = rows.length),
    one: () => { if (rows.length - at !== 1) throw new Error(`Expected exactly one result from SQL query, but got ${rows.length - at ? 'multiple results' : 'no results'}.`); return rows[at++]!; },
    raw: () => made.toArray().map((row) => Object.values(row))[Symbol.iterator](),
    [Symbol.iterator]() { return made; },
  };
  return made;
}

// --- The bucket ------------------------------------------------------------------------------

export interface Call { kind: 'r2' | 'sql' | 'alarm' | 'fetch' | 'assets'; op: string; key: string }
/** `'die'`: the object is put down at that call, as by a deploy, and the call is not made. */
export type Fault = (call: Call, n: number) => Error | 'die' | false | undefined;

interface Kept { bytes: Uint8Array; uploaded: Date; httpMetadata?: Record<string, string> }

/** https://developers.cloudflare.com/r2/api/workers/workers-api-reference/ . Also by itself, as tests/r2.ts has it. */
export class Bucket {
  readonly objects = new Map<string, Kept>();
  /** Every operation that was made, in order, with its key and by name alone. */
  readonly calls: { op: string; key: string }[] = [];
  asked: string[] = [];
  /** How many a listing gives at once. */
  page: number = LIMITS.listKeys;
  /** Uploads in parts that are neither completed nor aborted. */
  open = 0;
  constructor(private world?: Edge) {}

  count(op: string): number { return this.calls.filter((c) => c.op === op).length; }

  private async op<Result>(op: string, key: string, work: () => Promise<Result> | Result): Promise<Result> {
    const made = async () => {
      this.world?.check({ kind: 'r2', op, key });
      this.calls.push({ op, key });
      this.asked.push(op);
      // Nothing of a bucket answers at once.
      await Promise.resolve();
      return work();
    };
    return this.world ? this.world.subrequest('internal', made) : made();
  }

  private named(key: string): void {
    if (!key || Buffer.byteLength(key) > LIMITS.keyBytes) throw new Error('put: The specified object name is not valid. (10020)');
  }

  private about(key: string, { bytes: data, httpMetadata = {}, uploaded }: Kept) {
    return { key, size: data.length, uploaded, httpMetadata, etag: Bun.hash(data).toString(16), httpEtag: `"${Bun.hash(data).toString(16)}"` };
  }

  head = (key: string) => this.op('head', key, () => { const kept = this.objects.get(key); return kept ? this.about(key, kept) : null; });

  get = (key: string, options?: { range?: { offset?: number; length?: number; suffix?: number } }) => this.op('get', key, () => {
    const kept = this.objects.get(key);
    if (!kept) return null;
    const size = kept.bytes.length;
    const range = options?.range;
    let [from, to] = [0, size];
    if (range) {
      if (range.suffix !== undefined) from = Math.max(0, size - range.suffix);
      else { from = range.offset ?? 0; to = range.length === undefined ? size : Math.min(size, from + range.length); }
      // "#ranged-reads": at or past the end, or nothing at all, cannot be given.
      if (from >= size || range.length === 0 || range.suffix === 0) throw new Error('get: The requested range is not satisfiable (10039)');
    }
    const data = kept.bytes.slice(from, to);
    let used = false;
    let at = 0;
    const body = new ReadableStream<Uint8Array>({ pull(to) { used = true; if (at < data.length) to.enqueue(data.slice(at, at += 65_536)); else to.close(); } }, { highWaterMark: 0 });
    lengths.set(body, data.length);
    const read = async () => { return new Uint8Array(await new Real.Response(body).arrayBuffer()); };
    return {
      ...this.about(key, kept),
      range: { offset: from, length: to - from },
      body,
      get bodyUsed() { return used; },
      arrayBuffer: async () => (await read()).buffer,
      text: async () => new TextDecoder().decode(await read()),
    };
  });

  put = (key: string, value: ReadableStream | Uint8Array | ArrayBuffer | string | Blob | null, options?: { httpMetadata?: Record<string, string> }) => this.op('put', key, async () => {
    this.named(key);
    let data: Uint8Array;
    if (value instanceof ReadableStream) {
      // "#bucket-method-definitions": its length must be known. workerd: the same words.
      if (!lengths.has(value)) throw new TypeError('Provided readable stream must have a known length (request/response body or readable half of FixedLengthStream)');
      data = new Uint8Array(await new Real.Response(value).arrayBuffer());
    } else data = value === null ? new Uint8Array() : new Uint8Array(await new Blob([value as BlobPart]).arrayBuffer());
    // A connection that broke, or a call that failed, leaves nothing.
    this.world?.check({ kind: 'r2', op: 'stored', key });
    const kept = { bytes: data, httpMetadata: options?.httpMetadata ?? {}, uploaded: new Date() };
    this.objects.set(key, kept);
    return this.about(key, kept);
  });

  delete = (key: string | string[]) => this.op('delete', String(key), () => {
    const keys = [key].flat();
    if (keys.length > LIMITS.deleteKeys) throw new Error('delete: Up to 1000 keys may be deleted per call.');
    for (const one of keys) this.objects.delete(one);
  });

  /** https://developers.cloudflare.com/r2/api/workers/workers-api-reference/#r2multipartupload-definition ; the words of each refusal are workerd's. */
  createMultipartUpload = (key: string, options?: { httpMetadata?: Record<string, string> }) => this.op('create', key, () => {
    this.named(key);
    this.open += 1;
    const parts = new Map<number, Uint8Array>();
    let over = false;
    const still = (what: string) => { if (over) throw new Error(`${what}: The specified multipart upload does not exist. (10024)`); };
    return {
      key,
      uploadId: crypto.randomUUID(),
      uploadPart: (partNumber: number, value: Uint8Array | ReadableStream) => this.op('part', key, async () => {
        still('uploadPart');
        if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > LIMITS.parts) throw new Error('uploadPart: Part number must be between 1 and 10000.');
        if (value instanceof ReadableStream && !lengths.has(value)) throw new TypeError('Provided readable stream must have a known length (request/response body or readable half of FixedLengthStream)');
        parts.set(partNumber, new Uint8Array(await new Real.Response(value as BodyInit).arrayBuffer()).slice());
        return { partNumber, etag: `${partNumber}-${crypto.randomUUID()}` };
      }),
      complete: (said: { partNumber: number; etag: string }[]) => this.op('complete', key, async () => {
        still('completeMultipartUpload');
        const all = [...said].sort((a, b) => a.partNumber - b.partNumber).map(({ partNumber }) => parts.get(partNumber));
        if (all.includes(undefined)) throw new Error('completeMultipartUpload: One or more of the specified parts could not be found. (10025)');
        const [head, last] = [all.slice(0, -1) as Uint8Array[], all.at(-1)!];
        if (head.some((part) => part.length < LIMITS.partBytes)) throw new Error('completeMultipartUpload: Your proposed upload is smaller than the minimum allowed object size. (10011)');
        if (head.some((part) => part.length !== head[0]!.length) || (head.length && last.length > head[0]!.length)) throw new Error('completeMultipartUpload: There was a problem with the multipart upload. (10048)');
        const kept = { bytes: new Uint8Array(await new Blob(all as BlobPart[]).arrayBuffer()), httpMetadata: options?.httpMetadata ?? {}, uploaded: new Date() };
        over = true;
        this.open -= 1;
        this.objects.set(key, kept);
        return this.about(key, kept);
      }),
      abort: () => this.op('abort', key, () => { if (!over) this.open -= 1; over = true; }),
    };
  });

  list = (options: { prefix?: string; limit?: number; cursor?: string; delimiter?: string } = {}) => this.op('list', options.prefix ?? '', () => {
    const { prefix = '', cursor: after, delimiter } = options;
    const limit = Math.min(options.limit ?? this.page, this.page, LIMITS.listKeys);
    const keys = [...this.objects.keys()].filter((k) => k.startsWith(prefix) && (!after || Buffer.compare(Buffer.from(k), Buffer.from(after, 'base64')) > 0))
      .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    const objects: ReturnType<Bucket['about']>[] = [];
    const delimitedPrefixes = new Set<string>();
    let last = '';
    let truncated = false;
    for (const key of keys) {
      if (objects.length + delimitedPrefixes.size >= limit) { truncated = true; break; }
      last = key;
      const cut = delimiter ? key.indexOf(delimiter, prefix.length) : -1;
      if (cut >= 0) delimitedPrefixes.add(key.slice(0, cut + delimiter!.length));
      else objects.push(this.about(key, this.objects.get(key)!));
    }
    return { objects, truncated, ...(truncated ? { cursor: Buffer.from(last).toString('base64') } : {}), delimitedPrefixes: [...delimitedPrefixes] };
  });
}

// --- The world -------------------------------------------------------------------------------

export interface Options {
  env?: Record<string, unknown>;
  /** The Worker's own workers.dev address. */
  host?: string;
  /** `compatibility_flags`, by default those of wrangler.jsonc. */
  flags?: string[];
  /** The app's built pages, by path, or whoever has them. */
  assets?: Record<string, string> | ((path: string) => BodyInit | null);
  // --- For a test that was written for a machine: edge-instead.ts ---
  /** Its database, which the test reads itself. */
  db?: Database;
  /** What nobody here answers for is asked for in earnest, this machine's own addresses too. */
  real?: boolean;
  /** It is put down before every event that finds it with nothing under way. */
  naps?: boolean;
  /** Without it there is no `getCurrentBookmark`, and the object is ready as soon as it is made. */
  recovery?: boolean;
  /** More than one in a run. */
  beside?: boolean;
}
type Handler = (request: Request) => Response | Promise<Response>;

const PAGES = { '/index.html': '<!doctype html><title>Inkstone</title><div id="root"></div>', '/assets/app.js': 'app()' };

export class Edge {
  readonly host: string;
  readonly origin: string;
  db: Database;
  private kv = false;
  private bookmarks = new Map<string, { at: number; whole: Uint8Array }>();
  private restoreTo: string | null = null;
  readonly bucket = new Bucket(this);
  env: Record<string, unknown>;
  flags: string[];
  /** The one alarm, which outlasts the object. */
  alarm: number | null = null;
  private tries = 0;
  private due = 0;
  private sql: Sql;
  private real: boolean;
  private recovery: boolean;
  private naps: boolean;
  private object: { it: Inkstone; living: Living } | null = null;
  private sockets = new Set<ServerSocket>();
  private others = new Map<string, Handler>();
  private assets: NonNullable<Options['assets']>;
  private last = now();
  private auto: AutoResponse | null = null;
  /** How often an object was made. */
  lives = 0;
  /** What was thrown out of the object or the Worker, which on Cloudflare is only in the logs. */
  readonly errors: unknown[] = [];
  /** What was asked for on the outside. */
  readonly out: { url: string; method: string; headers: Record<string, string> }[] = [];
  fault: Fault | null = null;
  private calls = 0;

  constructor(options: Options = {}) {
    this.host = options.host ?? 'ink.example.workers.dev';
    this.origin = `https://${this.host}`;
    this.env = options.env ?? {};
    this.flags = options.flags ?? flagsAsDeployed();
    this.assets = options.assets ?? PAGES;
    this.db = options.db ?? new Database(':memory:', { strict: true });
    this.sql = new Sql(this.db);
    this.real = options.real ?? false;
    this.naps = options.naps ?? false;
    this.recovery = options.recovery ?? true;
    install(this, options.beside ?? false);
  }

  close(): void {
    this.put_down();
    uninstall(this);
  }

  /** Somebody else's address. */
  serve(host: string, handler: Handler): void { this.others.set(host, handler); }

  check(call: Call): void {
    const event = events.getStore();
    if (event?.object && !event.object.alive) throw new Error('Durable Object storage operation was made after the object was reset.');
    const wrong = this.fault?.(call, ++this.calls);
    if (!wrong) return;
    if (wrong !== 'die') throw wrong;
    this.evict();
    throw new Error('The Durable Object was reset.');
  }

  // https://developers.cloudflare.com/workers/platform/limits/#subrequests and #simultaneous-open-connections
  async subrequest<Result>(kind: 'out' | 'internal', work: () => Promise<Result>): Promise<Result> {
    const event = events.getStore();
    if (!event) return work();
    event[kind] += 1;
    if (event[kind] > (kind === 'out' ? LIMITS.subrequests : LIMITS.internal)) {
      const error = new Error('Too many subrequests.');
      this.errors.push(error);
      throw error;
    }
    if (event.waiting >= LIMITS.connections) await new Promise<void>((go) => { event.queue.push(go); });
    else event.waiting += 1;
    if (event.object) event.object.busy += 1;
    try {
      return await work();
    } finally {
      if (event.object) event.object.busy -= 1;
      const next = event.queue.shift();
      if (next) next(); else event.waiting -= 1;
    }
  }

  private event<Result>(object: Living | null, work: () => Result): Result {
    return events.run({ object, out: 0, internal: 0, waiting: 0, queue: [], world: this }, work);
  }

  // --- The object ---

  private state(living: Living) {
    const own = () => { if (!living.alive) throw new Error('Durable Object storage operation was made after the object was reset.'); };
    return {
      storage: {
        sql: { exec: (query: string, ...given: unknown[]) => { own(); this.check({ kind: 'sql', op: query.trim().split(/\s/u)[0]!.toUpperCase(), key: query }); return cursor(this.sql.exec(query, given)); } },
        // https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#transactionsync
        transactionSync: <Result>(work: () => Result): Result => { own(); return this.db.transaction(work)() as Result; },
        // https://developers.cloudflare.com/durable-objects/api/alarms/
        getAlarm: async () => { own(); return this.alarm; },
        setAlarm: async (at: number | Date) => {
          own();
          const time = Number(at);
          if (!(time > 0)) throw new TypeError('setAlarm() cannot be called with an alarm time <= 0');
          this.check({ kind: 'alarm', op: 'set', key: String(time) });
          this.alarm = time;
          this.due = time;
          this.tries = 0;
        },
        deleteAlarm: async () => { own(); this.alarm = null; },
        // https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#asynchronous-kv-api : kept in
        // the same database, in a table of its own. workerd: copies, keeps dates and maps, refuses undefined.
        get: async (key: string) => { own(); this.check({ kind: 'sql', op: 'KV-GET', key }); const row = this.kv ? this.db.query<{ v: Uint8Array }, [string]>('SELECT v FROM _cf_KV WHERE k = ?').get(key) : null; return row ? deserialize(row.v) as unknown : undefined; },
        put: async (key: string, value: unknown) => {
          own();
          if (value === undefined) throw new TypeError('put() called with undefined value.');
          let kept: Uint8Array;
          try { kept = new Uint8Array(serialize(structuredClone(value))); } catch { throw new DOMException(`${String(value)} could not be cloned.`, 'DataCloneError'); }
          if (kept.length + Buffer.byteLength(key) > LIMITS.valueBytes) throw tooBig();
          this.check({ kind: 'sql', op: 'KV-PUT', key });
          this.db.exec('CREATE TABLE IF NOT EXISTS _cf_KV (k TEXT PRIMARY KEY, v BLOB) WITHOUT ROWID');
          this.kv = true;
          this.db.query('INSERT OR REPLACE INTO _cf_KV VALUES (?, ?)').run(key, kept);
        },
        delete: async (key: string) => { own(); return this.kv && this.db.query('DELETE FROM _cf_KV WHERE k = ?').run(key).changes > 0; },
        ...(this.recovery ? {
          // https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api
          // Not there in local workerd, so held to the page alone.
          getCurrentBookmark: async () => { own(); return this.bookmark(); },
          onNextSessionRestoreBookmark: async (to: string) => {
            own();
            const found = this.bookmarks.get(to);
            if (!found || now() - found.at > LIMITS.recoveryMs) throw new Error('No such bookmark within the last 30 days.');
            this.restoreTo = to;
            return this.bookmark();
          },
        } : {}),
      },
      // https://developers.cloudflare.com/durable-objects/api/state/#blockconcurrencywhile : other events wait; if it throws, the object is reset.
      blockConcurrencyWhile: (work: () => Promise<void>) => {
        own();
        living.busy += 1;
        const done = (async () => work())().finally(() => { living.busy -= 1; });
        living.gate = done.catch((error: unknown) => { if (living.alive) this.put_down(); throw error; });
        living.gate.catch(() => undefined);
        return done;
      },
      // https://developers.cloudflare.com/durable-objects/api/state/#abort . workerd: the next call finds another object, and lines go down with 1006.
      abort: () => { own(); this.evict(); },
      // https://developers.cloudflare.com/durable-objects/api/state/#acceptwebsocket
      acceptWebSocket: (socket: ServerSocket) => { own(); socket.accepted = true; this.sockets.add(socket); },
      getWebSockets: () => [...this.sockets],
      // https://developers.cloudflare.com/durable-objects/api/state/#setwebsocketautoresponse : outlasts a sleep, and wakes nobody.
      setWebSocketAutoResponse: (pair?: AutoResponse) => { own(); this.auto = pair ?? null; },
      getWebSocketAutoResponseTimestamp: (socket: ServerSocket) => socket.answered,
      waitUntil: () => undefined,
    };
  }

  private bookmark(): string {
    const name = `${this.bookmarks.size.toString(16).padStart(8, '0')}-${crypto.randomUUID()}`;
    this.bookmarks.set(name, { at: now(), whole: new Uint8Array(this.db.serialize()) });
    return name;
  }

  make(): { it: Inkstone; living: Living } {
    if (this.object) return this.object;
    if (this.restoreTo) {
      // What the storage held then, the KV part with it.
      this.db = Database.deserialize(this.bookmarks.get(this.restoreTo)!.whole, { strict: true });
      this.sql = new Sql(this.db);
      this.kv = this.db.query("SELECT 1 FROM sqlite_master WHERE name = '_cf_KV'").get() !== null;
      this.restoreTo = null;
    }
    const living: Living = { alive: true, busy: 0, timers: new Map(), gate: null };
    this.lives += 1;
    const env = {
      ...this.env,
      MEDIA: this.bucket,
      ASSETS: { fetch: (request: Request | string) => this.subrequest('internal', async () => this.asset(new Request(request))) },
      INKSTONE: this.namespace(),
    };
    const it = this.event(living, () => new Inkstone(this.state(living) as never, env as never));
    return (this.object = { it, living });
  }

  /** Runs one event in the object, which is made for it if there is none. */
  private async deliver<Result>(work: (it: Inkstone) => Result | Promise<Result>): Promise<Result> {
    if (this.naps && !this.busy()) this.put_down();
    const { it, living } = this.make();
    living.busy += 1;
    try {
      return await this.event(living, async () => { if (living.gate) await living.gate; return work(it); });
    } finally {
      living.busy -= 1;
      this.last = now();
    }
  }

  async said(socket: ServerSocket, message: string | Uint8Array): Promise<void> {
    if (message === this.auto?.request) { socket.answered = new Date(now()); socket.client.got(this.auto.response); return; }
    if (bytes(message) > LIMITS.messageBytes) { socket.close(1009, 'Message is too large'); return; }
    // Binary arrives as an ArrayBuffer (https://developers.cloudflare.com/workers/configuration/compatibility-flags/#websocket-standard-binary-type). workerd: the same.
    const data = typeof message === 'string' ? message : new Uint8Array(message).slice().buffer;
    await this.deliver((it) => it.webSocketMessage(socket as never, data)).catch((error: unknown) => { this.errors.push(error); });
    await this.settle();
  }

  async closedBy(socket: ServerSocket, _code: number, _reason: string): Promise<void> {
    await null;
    if (!this.sockets.has(socket)) return;
    await this.deliver((it) => it.webSocketClose(socket as never)).catch((error: unknown) => { this.errors.push(error); });
    this.sockets.delete(socket);
  }

  private namespace() {
    return {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: (request: Request) => this.subrequest('internal', () => this.deliver((it) => it.fetch(request))),
      }),
    };
  }

  // --- Sleeping and dying ---

  /** Those of the object that is there. */
  timers(): Map<object, unknown> | undefined { return this.object?.living.timers; }

  /** The platform as a probe sees it, without the app: one object's storage, its `env`, and a socket. */
  bare() {
    const living: Living = { alive: true, busy: 0, timers: new Map(), gate: null };
    return { storage: this.state(living).storage, env: { MEDIA: this.bucket }, socket: () => new ServerSocket() };
  }

  /** Why it cannot sleep, or nothing. */
  busy(): string {
    const living = this.object?.living;
    if (!living) return '';
    if (living.busy) return `${living.busy} requests or calls are under way`;
    if (living.timers.size) return `timers are set: ${[...living.timers.values()].map((t) => `${t.what} in ${t.due - now()} ms`).join(', ')}`;
    return '';
  }

  private put_down(): void {
    if (!this.object) return;
    const { living } = this.object;
    living.alive = false;
    for (const timer of living.timers.values()) Real.clearTimeout(timer.real);
    living.timers.clear();
    this.object = null;
  }

  /**
   * https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/ : after ten idle seconds, if nothing is under way.
   * A timer that goes off within `patience` is let go off first, as it would be; a longer one, a request or a
   * call keeps it awake, and that is an error here.
   */
  async sleep(patience = 2000): Promise<void> {
    await this.settle();
    for (let turns = 0; turns < 100; turns += 1) {
      const soon = [...this.object?.living.timers.values() ?? []].filter((t) => t.due - now() <= patience);
      if (!soon.length) break;
      await this.run(Math.max(now(), Math.min(...soon.map((t) => t.due))));
    }
    const why = this.busy();
    if (why) throw new Error(`It would not sleep: ${why}`);
    this.put_down();
    ahead += LIMITS.idleMs;
    await this.run(now());
  }

  /** Put down in the middle of whatever it does, and the lines with it (#shutdown-behavior). */
  evict(): void {
    this.put_down();
    for (const socket of this.sockets) { socket.closed = true; socket.client.ended(1006, ''); }
    this.sockets.clear();
  }

  deploy(env?: Record<string, unknown>): void {
    this.evict();
    if (env) this.env = env;
  }

  /** Lets what answers at once answer. */
  async settle(ms = 200): Promise<void> {
    const end = Real.Date.now() + ms;
    do await new Promise((done) => Real.setTimeout(done, 1));
    while ((this.object?.living.busy || [...this.object?.living.timers.values() ?? []].some((t) => t.due - now() <= 0)) && Real.Date.now() < end);
  }

  // --- Time ---

  private async run(target: number): Promise<void> {
    for (;;) {
      const timer = [...this.object?.living.timers.entries() ?? []].sort((a, b) => a[1].due - b[1].due)[0];
      const alarm = this.alarm === null ? Infinity : this.due;
      const next = Math.min(timer?.[1].due ?? Infinity, alarm);
      if (next > target) return;
      if (next - this.last >= LIMITS.idleMs && !this.busy()) this.put_down();
      if (next > now()) ahead += next - now();
      if (timer && timer[1].due <= alarm) timer[1].fire();
      else await this.ring();
      await this.settle();
    }
  }

  /** Time passes: timers and the alarm go off when theirs has come, and it sleeps when it may. */
  async advance(ms: number): Promise<void> {
    await this.settle();
    const target = now() + ms;
    await this.run(target);
    if (target > now()) ahead += target - now();
    await this.settle();
    if (now() - this.last >= LIMITS.idleMs && !this.busy()) this.put_down();
  }

  /** Whether the alarm handler is what runs. */
  ringing = false;

  /** https://developers.cloudflare.com/durable-objects/api/alarms/#alarm */
  async ring(): Promise<void> {
    this.ringing = true;
    const retry = this.tries;
    // In the handler there is none, unless one is set there.
    this.alarm = null;
    try {
      await this.deliver((it) => (it.alarm as (info: unknown) => Promise<void>).call(it, { retryCount: retry, isRetry: retry > 0 }));
      if (this.alarm === null) this.tries = 0;
    } catch (error) {
      this.errors.push(error);
      // "This only applies to the most recent setAlarm() call".
      if (this.alarm !== null) return;
      if (retry >= LIMITS.retries) { this.tries = 0; return; }
      this.tries = retry + 1;
      this.alarm = this.due = now() + LIMITS.retryMs * 2 ** retry;
    } finally {
      this.ringing = false;
    }
  }

  // --- The way in ---

  private asset(request: Request): Response {
    this.check({ kind: 'assets', op: 'fetch', key: new URL(request.url).pathname });
    const path = new URL(request.url).pathname;
    const found = typeof this.assets === 'function' ? this.assets(path) : this.assets[path];
    // wrangler.jsonc: html_handling none, not_found_handling none.
    return found === undefined || found === null ? new Response(null, { status: 404 })
      : new Response(found, { headers: { 'Content-Type': path.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' } });
  }

  /** Rings if the alarm's time has come, for a clock that goes by itself. */
  async tick(): Promise<void> {
    if (this.alarm !== null && this.due <= now() && !this.ringing) await this.ring();
  }

  /** How many requests the Worker was asked, which is what counts. */
  workers = 0;
  /** The Worker, as the network hands it a request. What comes back is as it goes over the wire. */
  async answer(request: Request): Promise<EdgeResponse> {
    const path = new URL(request.url).pathname;
    if (never.some((glob) => glob.test(path))) return this.asset(request) as EdgeResponse;
    this.workers += 1;
    // A file that there is, and that wrangler.jsonc does not put the Worker in front of, is answered without it.
    if (/^(?:GET|HEAD)$/u.test(request.method) && !first.some((glob) => glob.test(path))) {
      const file = this.asset(request) as EdgeResponse;
      if (file.status !== 404) { this.workers -= 1; return file; }
    }
    const length = request.headers.get('content-length');
    if (length !== null && Number(length) > LIMITS.bodyBytes) return new Response('Request entity too large', { status: 413 }) as EdgeResponse;
    if (request.body && length !== null) lengths.set(request.body, Number(length));
    try {
      const env = { ...this.env, MEDIA: this.bucket, ASSETS: { fetch: async (r: Request) => this.asset(r) }, INKSTONE: this.namespace() };
      return await this.event(null, async () => worker.fetch(request, env as never)) as EdgeResponse;
    } catch (error) {
      this.errors.push(error);
      return new Response(`error code: 1101\n${String(error)}`, { status: 500 }) as EdgeResponse;
    }
  }

  /**
   * As a browser asks. A body goes with its length unless it is a stream. `Content-Encoding` is undone once,
   * as a browser does it: what was compressed twice stays compressed.
   */
  async request(address: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
    const url = new URL(address, this.origin).href;
    const headers = new Headers(init.headers);
    let body = init.body as unknown;
    if (body !== undefined && body !== null && !(body instanceof ReadableStream)) {
      const whole = new Uint8Array(await new Real.Response(body as BodyInit).arrayBuffer());
      headers.set('content-length', String(whole.length));
      body = whole;
    }
    if (body !== undefined && body !== null && !init.method) init = { ...init, method: 'POST' };
    const response = await this.wire(await this.answer(new Request(url, { ...init, headers, body: body as BodyInit, redirect: 'manual' })));
    const coding = response.headers.get('content-encoding');
    if (coding !== 'gzip' && coding !== 'br') return response;
    const sent = new Uint8Array(await response.arrayBuffer());
    const read = coding === 'gzip' ? Bun.gunzipSync(sent) : new Uint8Array(brotliDecompressSync(sent));
    return new Real.Response(read, { status: response.status, headers: response.headers });
  }

  /** As it leaves Cloudflare: compressed by the Worker unless `encodeBody: 'manual'` (https://developers.cloudflare.com/workers/runtime-apis/response/#parameters). workerd: so twice. */
  async wire(response: EdgeResponse): Promise<Response> {
    const coding = response.headers.get('content-encoding');
    if (response.manual || (coding !== 'gzip' && coding !== 'br')) return response;
    const plain = new Uint8Array(await response.arrayBuffer());
    return new Real.Response(coding === 'gzip' ? Bun.gzipSync(plain) : new Uint8Array(brotliCompressSync(plain)), { status: response.status, headers: response.headers });
  }

  /** A line, as a page opens one. */
  async socket(path: string, headers: Record<string, string> = {}): Promise<Client> {
    const response = await this.answer(new Request(new URL(path, this.origin), { headers: { upgrade: 'websocket', connection: 'Upgrade', origin: this.origin, ...headers } }));
    if (response.status !== 101) throw new Error(`No line: ${response.status} ${await response.text()}`);
    const server = (response.socket as { socket: ServerSocket }).socket;
    server.client = new Client(this, server);
    return server.client;
  }

  /** What `fetch` does from inside. */
  async fetch(input: unknown, init: RequestInit = {}): Promise<Response> {
    const request = new Request(input as string, { ...init, proxy: undefined } as RequestInit);
    const redirect = init.redirect ?? 'follow';
    const url = new URL(request.url);
    const response = await this.subrequest('out', async () => {
      this.check({ kind: 'fetch', op: request.method, key: request.url });
      this.out.push({ url: request.url, method: request.method, headers: Object.fromEntries(request.headers) });
      // https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections
      const host = url.hostname;
      if (this.real && !this.others.has(host) && host !== this.host) return Real.fetch(request.url, init);
      if (/^(?:\d+\.\d+\.\d+\.\d+|\[.*\])$/u.test(host) && host !== '1.1.1.1') return new Response('error code: 1003', { status: 403 });
      if (host === 'localhost' || host.endsWith('.localhost')) return new Response('error code: 1016', { status: 530 });
      if (host === this.host) {
        // https://developers.cloudflare.com/workers/observability/errors/ (1042) and https://developers.cloudflare.com/workers/configuration/compatibility-flags/#global-fetch-strictly-public
        if (!this.flags.includes('global_fetch_strictly_public')) return new Response('error code: 1042', { status: 404 });
        return this.answer(request);
      }
      const other = this.others.get(host);
      if (!other) throw new TypeError(`fetch failed: nobody answers at ${url.host}`);
      return other(request);
    });
    const next = response.headers.get('location');
    if (next && response.status >= 300 && response.status < 400 && redirect !== 'manual') {
      if (redirect === 'error') throw new TypeError('unexpected redirect');
      return this.fetch(new URL(next, url).href, { ...init, ...(response.status === 303 ? { method: 'GET', body: undefined } : {}) });
    }
    return response;
  }
}

// --- In place and back ---------------------------------------------------------------------

let current: Edge | null = null;
const open = new Set<Edge>();

function timer(real: typeof setTimeout, repeats: boolean) {
  return ((work: (...given: unknown[]) => void, ms = 0, ...given: unknown[]) => {
    const living = events.getStore()?.object;
    if (!living) return real(work as never, ms, ...given as []);
    const run = () => {
      if (!living.alive) return;
      const entry = living.timers.get(handle);
      if (!entry) return;
      if (repeats) entry.due = now() + Math.trunc(ms);
      else living.timers.delete(handle);
      work(...given);
    };
    const handle = real(run as never, ms);
    living.timers.set(handle, { due: now() + Math.trunc(ms), real: handle, what: `${repeats ? 'interval' : 'timeout'} of ${ms} ms`, fire: () => { if (!repeats) Real.clearTimeout(handle); run(); } });
    // One that was told not to keep a program running holds a sleeper no more than any other.
    return handle;
  }) as typeof setTimeout;
}
function clearer(real: typeof clearTimeout) {
  return ((handle?: ReturnType<typeof setTimeout>) => {
    // It may be cleared from outside of any event.
    if (handle && typeof handle === 'object') for (const world of open) world.timers()?.delete(handle);
    real(handle);
  }) as typeof clearTimeout;
}

let had: { pair?: unknown; fixed?: unknown; auto?: unknown } = {};
function install(world: Edge, beside: boolean): void {
  if (current && !beside) throw new Error('One edge at a time: close() the other one first.');
  open.add(world);
  if (current) return;
  current = world;
  ahead = 0;
  // A test may have put its own in front already.
  Real.fetch = globalThis.fetch;
  const g = globalThis as Record<string, unknown>;
  had = { pair: g.WebSocketPair, fixed: g.FixedLengthStream, auto: g.WebSocketRequestResponsePair };
  Object.assign(globalThis, {
    Date: MovedDate, Response: EdgeResponse, WebSocketPair: Pair, FixedLengthStream: Fixed, WebSocketRequestResponsePair: AutoResponse,
    setTimeout: timer(Real.setTimeout, false), setInterval: timer(Real.setInterval as typeof setTimeout, true),
    clearTimeout: clearer(Real.clearTimeout), clearInterval: clearer(Real.clearInterval),
    fetch: (input: unknown, init?: RequestInit) => events.getStore()?.world.fetch(input, init) ?? Real.fetch(input as string, init),
  });
}

function uninstall(world: Edge): void {
  open.delete(world);
  if (open.size) return;
  current = null;
  ahead = 0;
  Object.assign(globalThis, {
    Date: Real.Date, Response: Real.Response, setTimeout: Real.setTimeout, setInterval: Real.setInterval,
    clearTimeout: Real.clearTimeout, clearInterval: Real.clearInterval, fetch: Real.fetch,
  });
  Object.assign(globalThis, { WebSocketPair: had.pair, FixedLengthStream: had.fixed, WebSocketRequestResponsePair: had.auto });
}

export const edge = (options?: Options): Edge => new Edge(options);
