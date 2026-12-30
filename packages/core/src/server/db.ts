// The tables, and the little that the rest asks of a database. Whether that is
// a file on a machine or the storage of an object at the edge is not its business.

import about from '../../../../package.json' with { type: 'json' };
import { BLOCKS } from '../shared/protocol.ts';

/** Of what a row may hold, so much is left for what else stands in it. */
export const BESIDE = 64 * 1024;

export interface Query<Row, Given extends unknown[]> {
  all(...given: Given): Row[];
  get(...given: Given): Row | null;
  run(...given: Given): { changes: number };
}

export interface Database {
  /** So many bytes one row may hold, where there is a limit, as there is at the edge. */
  readonly most?: number;
  /** Every row that is read counts against what a day may cost, as it does at the edge. */
  readonly counted?: boolean;
  query<Row = unknown, Given extends unknown[] = unknown[]>(sql: string): Query<Row, Given>;
  /** All of it, or none. */
  transaction<Result>(work: () => Result): () => Result;
  exec(sql: string): unknown;
}

/** Whether Cloudflare gives no more today of what costs nothing: https://developers.cloudflare.com/durable-objects/platform/limits/ */
export const isSpent = (error: unknown): boolean => /Durable Objects?\b.*\bfree (?:tier|plan)|\bfree (?:tier|plan)\b.*Durable Objects?/iu.test(String(error));

/** A database that tells when something in it was changed, so that what was made of it can be kept until then. */
export interface Watched extends Database {
  /** Goes up with every change to one of these tables, and may go up without one. */
  turn(...tables: string[]): number;
  /** Hears of every table before something in it is changed. */
  onChange(listen: (table: string) => void): void;
  /** Hears that something was undone, or done that nobody can tell. */
  onUndone(listen: () => void): void;
}

const CHANGES = /\b(?:INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+(\w+)/giu;
const watched = new WeakMap<Database, Watched>();
/** The same for the same database, or one would not hear of what the other changes. */
export function watch(db: Database): Watched {
  const known = 'turn' in db ? db as Watched : watched.get(db);
  if (known) return known;
  const turns = new Map<string, number>();
  const changed = new Map<string, string[]>();
  // What was undone, or may be anything.
  let all = 0;
  const [changes, undone] = [new Set<(table: string) => void>(), new Set<() => void>()];
  const lost = () => { all += 1; for (const listen of undone) listen(); };
  const it: Watched = {
    most: db.most,
    counted: db.counted,
    query<Row, Given extends unknown[]>(sql: string): Query<Row, Given> {
      const query = db.query<Row, Given>(sql);
      let tables = changed.get(sql);
      if (!tables) changed.set(sql, tables = [...sql.matchAll(CHANGES)].map(([, table]) => table!.toLowerCase()));
      if (!tables.length) return query;
      const note = () => { for (const table of tables) { turns.set(table, (turns.get(table) ?? 0) + 1); for (const listen of changes) listen(table); } };
      return { all: (...given) => { note(); return query.all(...given); }, get: (...given) => { note(); return query.get(...given); }, run: (...given) => { note(); return query.run(...given); } };
    },
    transaction: (work) => {
      const make = db.transaction(work);
      return () => { try { return make(); } catch (error) { lost(); throw error; } };
    },
    exec: (sql) => { lost(); return db.exec(sql); },
    turn: (...tables) => tables.reduce((sum, table) => sum + (turns.get(table) ?? 0), all),
    onChange: (listen) => { changes.add(listen); },
    onUndone: (listen) => { undone.add(listen); },
  };
  watched.set(db, it);
  return it;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS records (
  model TEXT NOT NULL,
  id TEXT NOT NULL,
  fields TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (model, id)
) STRICT;

/* What would be read whole at each start, in a few rows. See packed.ts. */
CREATE TABLE IF NOT EXISTS packed (
  what TEXT NOT NULL,
  n INTEGER NOT NULL,
  upto INTEGER NOT NULL,
  words TEXT NOT NULL,
  PRIMARY KEY (what, n)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS about (id TEXT NOT NULL) STRICT;
INSERT INTO about (id) SELECT lower(hex(randomblob(8))) WHERE NOT EXISTS (SELECT 1 FROM about);

/* Each start of the server, and how far the log and the texts were by then. A
   page that knows of more than its last start allows, or of a start that is
   not here, has seen a future this copy was put back from. */
CREATE TABLE IF NOT EXISTS runs (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  sync INTEGER NOT NULL,
  rev INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS log (
  sync INTEGER PRIMARY KEY AUTOINCREMENT,
  tx TEXT UNIQUE,
  model TEXT NOT NULL,
  record TEXT NOT NULL,
  op TEXT NOT NULL,
  fields TEXT NOT NULL,
  by TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS body_updates (
  rev INTEGER PRIMARY KEY AUTOINCREMENT,
  body TEXT NOT NULL,
  data BLOB NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS body_updates_body ON body_updates (body, rev);

CREATE TABLE IF NOT EXISTS bodies (
  body TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  state BLOB NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS words (
  body TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  text TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS leads (
  post TEXT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (post, body)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS leads_body ON leads (body);

CREATE TABLE IF NOT EXISTS versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  body TEXT NOT NULL,
  title TEXT NOT NULL,
  state BLOB NOT NULL,
  /** Whose writing came next, which is what this version undoes. */
  before TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS versions_body ON versions (body, id);

CREATE TABLE IF NOT EXISTS agent_edits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post TEXT NOT NULL,
  body TEXT,
  before BLOB,
  data BLOB,
  fields TEXT,
  by TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;

/* What readers get: the post as it stood when it was sent out. */
CREATE TABLE IF NOT EXISTS published (
  post TEXT PRIMARY KEY,
  space TEXT NOT NULL DEFAULT 'default',
  release TEXT NOT NULL,
  slug TEXT NOT NULL,
  content TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;

/* What went out of a post in several rows, when it is too large for the one. */
CREATE TABLE IF NOT EXISTS published_pieces (
  post TEXT NOT NULL,
  n INTEGER NOT NULL,
  piece TEXT NOT NULL,
  PRIMARY KEY (post, n)
) STRICT;

/* What was taken down not long ago, as readers had it, for whoever wants it back at once. */
CREATE TABLE IF NOT EXISTS taken (
  post TEXT PRIMARY KEY,
  space TEXT NOT NULL,
  content TEXT NOT NULL,
  live TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;

/* The same for what is too large for the one row there. */
CREATE TABLE IF NOT EXISTS taken_pieces (
  post TEXT NOT NULL,
  n INTEGER NOT NULL,
  piece TEXT NOT NULL,
  PRIMARY KEY (post, n)
) STRICT;

/* Posts that were deleted, with what was said beside them, as they stood in records.
   Their texts and versions stay where they are. Under top is the one it was deleted with, or itself. */
CREATE TABLE IF NOT EXISTS trash (
  model TEXT NOT NULL,
  id TEXT NOT NULL,
  fields TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  top TEXT NOT NULL,
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (model, id)
) STRICT;

/* Changes that came to a post after it was deleted. The log does not have them, as nobody was told,
   but one that is sent once more must not be made once more. They go into the log when it comes back. */
CREATE TABLE IF NOT EXISTS late (
  tx TEXT PRIMARY KEY,
  post TEXT NOT NULL,
  fields TEXT NOT NULL,
  sent TEXT
) STRICT;

/* The addresses posts went out under, also those they no longer have. */
CREATE TABLE IF NOT EXISTS addresses (
  space TEXT NOT NULL,
  slug TEXT NOT NULL,
  post TEXT NOT NULL,
  PRIMARY KEY (space, slug)
) STRICT;
CREATE INDEX IF NOT EXISTS addresses_post ON addresses (post);

/* How a site is told, and what it is known by. */
CREATE TABLE IF NOT EXISTS sites (
  space TEXT PRIMARY KEY,
  hook TEXT,
  key TEXT
) STRICT;

/* Whoever is told when a post of a site is out, and what they have not heard yet. */
CREATE TABLE IF NOT EXISTS listeners (
  id TEXT PRIMARY KEY,
  space TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  owned INTEGER NOT NULL DEFAULT 0,
  told_at TEXT,
  trouble TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS notices (
  id TEXT PRIMARY KEY,
  listener TEXT NOT NULL,
  said TEXT NOT NULL
) STRICT;

/* Where each person hears of what waits for them, and what is on its way there. Left out of every copy, with the key that browsers know this server by. */
CREATE TABLE IF NOT EXISTS ways (
  id TEXT PRIMARY KEY,
  person TEXT NOT NULL,
  /* push, bark or hook. */
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  /* Of a browser: where it is signed in. */
  session TEXT,
  owned INTEGER NOT NULL DEFAULT 0,
  told_at TEXT,
  trouble TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  way TEXT NOT NULL,
  said TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS push_key (key TEXT NOT NULL) STRICT;
/* Signs what a browser shows that was told the code of a link. */
CREATE TABLE IF NOT EXISTS link_key (key TEXT NOT NULL) STRICT;
/* What each of them knows of already, and where on earth they are. */
CREATE TABLE IF NOT EXISTS reminded (
  person TEXT PRIMARY KEY,
  zone TEXT NOT NULL,
  tongue TEXT NOT NULL,
  /* Null for whoever is only to hear of what comes from now on. */
  known TEXT
) STRICT;

/* The pages a site built from files was given, each by the post it shows. */
CREATE TABLE IF NOT EXISTS filed (
  space TEXT NOT NULL,
  path TEXT NOT NULL,
  post TEXT NOT NULL,
  /* Of what was put there, to tell when somebody else has changed it. */
  hash TEXT NOT NULL,
  PRIMARY KEY (space, path)
) STRICT;

/* What Ghost was given of a post, a row for each language, and its id there. */
CREATE TABLE IF NOT EXISTS ghosted (
  space TEXT NOT NULL,
  post TEXT NOT NULL,
  lang TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  /* Of what was put there, to tell when somebody else has changed it. */
  print TEXT NOT NULL,
  /* Of what somebody made of it since, as far as a person was told. */
  seen TEXT,
  /* Its parts and fields as they stood there last, with the Markdown they were made of, as JSON. */
  stood TEXT,
  /* Of what somebody made of it since, as far as it was brought back here, and when. */
  brought TEXT,
  brought_at TEXT,
  /* Whether some of that has no place here. */
  apart INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (space, post, lang)
) STRICT;
/* How far each Ghost was looked through for what changed there. */
CREATE TABLE IF NOT EXISTS ghost_looks (space TEXT PRIMARY KEY, until TEXT NOT NULL) STRICT;
/* Pictures from here that lie in Ghost too, and where. */
CREATE TABLE IF NOT EXISTS ghost_pictures (
  space TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (space, name)
) STRICT;

/* Buckets that files lie in, or did. New ones go to the one in use, if any. */
CREATE TABLE IF NOT EXISTS buckets (
  id TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  region TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key TEXT NOT NULL,
  secret TEXT NOT NULL,
  public TEXT NOT NULL,
  used INTEGER NOT NULL
) STRICT;

/* Pictures, sound and film: how large each is and where it lies. */
CREATE TABLE IF NOT EXISTS files (
  name TEXT PRIMARY KEY,
  size INTEGER NOT NULL,
  place TEXT NOT NULL
) STRICT;

/* A picture in a few dozen points, to stand in its place until it is there. */
CREATE TABLE IF NOT EXISTS previews (
  name TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  bytes BLOB NOT NULL
) STRICT;

/* A text as an agent last had it before it, block by block. */
CREATE TABLE IF NOT EXISTS seen (
  agent TEXT NOT NULL,
  body TEXT NOT NULL,
  version TEXT NOT NULL,
  blocks TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (agent, body, version)
) STRICT;

/* What was written for one place in a text, made into a page of its own. */
CREATE TABLE IF NOT EXISTS widgets (
  name TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL,
  /** How tall it is at each of a few widths. */
  sizes TEXT
) STRICT;

/* Reading out: what was chosen, and whose keys there are. Those are left out of every copy. */
CREATE TABLE IF NOT EXISTS speech (choice TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS speech_keys (
  maker TEXT PRIMARY KEY,
  key TEXT NOT NULL
) STRICT;

/* Other keys that were entered in the app, each locked with what is not in here. Left out of every copy as well. */
CREATE TABLE IF NOT EXISTS locked_keys (
  name TEXT PRIMARY KEY,
  key TEXT NOT NULL
) STRICT;

/* The model that translates, answers and designs: which one was chosen, and whose keys there are, each locked where there is something to lock it with. Those are left out of every copy as well. */
CREATE TABLE IF NOT EXISTS model (choice TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS model_keys (
  maker TEXT PRIMARY KEY,
  key TEXT NOT NULL,
  locked INTEGER NOT NULL
) STRICT;

/* Which models each maker offers, as it said last. */
CREATE TABLE IF NOT EXISTS speech_models (
  maker TEXT PRIMARY KEY,
  names TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;

/* The latest release of Inkstone, as it was found last. One at most. */
CREATE TABLE IF NOT EXISTS newest (
  version TEXT NOT NULL,
  url TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;

/* One stretch of a text as it was read out, under all that it was made of. */
CREATE TABLE IF NOT EXISTS speech_takes (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  seconds REAL NOT NULL,
  at TEXT NOT NULL
) STRICT;

/* Lines that were read out to hear how it sounds. */
CREATE TABLE IF NOT EXISTS speech_tries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  take TEXT NOT NULL,
  text TEXT NOT NULL,
  voice TEXT NOT NULL,
  style TEXT NOT NULL,
  at TEXT NOT NULL
) STRICT;

/* How a text is to be read, stretch by stretch. */
CREATE TABLE IF NOT EXISTS speech_plans (
  body TEXT PRIMARY KEY,
  plan TEXT NOT NULL
) STRICT;

/* All of a text in one file, and from when to when each stretch is heard. */
CREATE TABLE IF NOT EXISTS speech_wholes (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  seconds REAL NOT NULL,
  parts TEXT NOT NULL
) STRICT;

/* What was made, and for how many dollars, where that is known. */
CREATE TABLE IF NOT EXISTS speech_spent (
  at TEXT NOT NULL,
  by TEXT NOT NULL,
  body TEXT,
  seconds REAL NOT NULL,
  cost REAL
) STRICT;
CREATE INDEX IF NOT EXISTS speech_spent_at ON speech_spent (at);

/* Songs that were looked up, so that a post can go out while their catalogue is away. */
CREATE TABLE IF NOT EXISTS films (
  id TEXT PRIMARY KEY,
  film TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS songs (
  key TEXT PRIMARY KEY,
  song TEXT NOT NULL,
  at INTEGER NOT NULL
) STRICT;

/* Whoever signs in. The first of them is "owner", which is also how the log names them. */
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT,
  created_at TEXT NOT NULL,
  /* What they look like: shared/face/address.ts. Empty is for People to settle. */
  avatar TEXT,
  /* As for agents. */
  may TEXT NOT NULL DEFAULT 'publish',
  without TEXT,
  spaces TEXT,
  /* What was shared with them one by one: shared/may.ts. */
  places TEXT,
  /* Whether they may put something to agents that see more than they do. */
  agents INTEGER NOT NULL DEFAULT 0,
  /* Not before they have said who they are. */
  met INTEGER NOT NULL DEFAULT 1,
  /* How far the log was when what they may see last changed: a copy from before then is not theirs any more. */
  let_in INTEGER NOT NULL DEFAULT 0,
  /* They are gone, but what they wrote still says who it was. */
  left_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS links (
  hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT;

/* How each of them likes it here: shared/prefs.ts. */
CREATE TABLE IF NOT EXISTS prefs (
  person TEXT PRIMARY KEY,
  kept TEXT NOT NULL
) STRICT;

/* Ways to look at a post that is not out yet. */
CREATE TABLE IF NOT EXISTS drafts (
  hash TEXT PRIMARY KEY,
  post TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  hash TEXT NOT NULL UNIQUE,
  may TEXT NOT NULL,
  /* A list, or nothing for all of them. */
  spaces TEXT,
  created_at TEXT NOT NULL,
  seen_at TEXT
) STRICT;

/* What an agent asked to do and waits for the owner's word, and what came of it. */
CREATE TABLE IF NOT EXISTS wants (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL,
  tool TEXT NOT NULL,
  input TEXT NOT NULL,
  /* The one it is about, if it is about one. */
  post TEXT,
  /* What the names in it stood for when it was asked for, by id. */
  meant TEXT,
  at INTEGER NOT NULL,
  /* waits, doing, done, failed or no */
  state TEXT NOT NULL DEFAULT 'waits',
  said TEXT,
  said_at INTEGER,
  heard_at INTEGER
) STRICT;

/* Which posts an agent meant that asked for several to be deleted, by id, for as long as it may still ask what came of it. */
CREATE TABLE IF NOT EXISTS wanted_together (
  agent TEXT NOT NULL,
  input TEXT NOT NULL,
  posts TEXT NOT NULL,
  PRIMARY KEY (agent, input)
) STRICT;

/* What a script asked for with a key of its own, so that the same request sent again counts once. */
CREATE TABLE IF NOT EXISTS once (
  agent TEXT NOT NULL,
  key TEXT NOT NULL,
  asked TEXT NOT NULL,
  said TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (agent, key)
) STRICT;

/* Where an agent can fetch all it may read, for a while. */
CREATE TABLE IF NOT EXISTS takeouts (
  hash TEXT PRIMARY KEY,
  agent TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* Where an agent wants to be told of something, and how far it has been told. */
CREATE TABLE IF NOT EXISTS hooks (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL,
  name TEXT NOT NULL,
  wanted TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  told INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* Whoever said something on a note they had a link to. */
CREATE TABLE IF NOT EXISTS guests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
) STRICT;

/* The address of every place that was ever handed out by a link. It stays the same while the link is shut, and so does what was chosen for it. */
CREATE TABLE IF NOT EXISTS lent_keys (
  place TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  code TEXT,
  asks INTEGER NOT NULL DEFAULT 0,
  under INTEGER NOT NULL DEFAULT 0
) STRICT;

/* Whoever opened such a link and asks to be let in. */
CREATE TABLE IF NOT EXISTS knocks (
  id TEXT PRIMARY KEY,
  place TEXT NOT NULL,
  /* A guest, or a person who is here already. */
  who TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  at TEXT NOT NULL,
  /* waits, yes or no */
  state TEXT NOT NULL DEFAULT 'waits',
  /* Who they are here since the yes. */
  person TEXT,
  UNIQUE (place, who)
) STRICT;

/* Apps that introduced themselves, so that an agent can be let in with a click. */
CREATE TABLE IF NOT EXISTS oauth_clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  redirects TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS oauth_tokens (
  hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  agent TEXT NOT NULL,
  client TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* What follows waits for somebody to come back, most of it for minutes only. It is here and not in memory because
   at the edge the object sleeps after ten quiet seconds. A machine starts without it: PASSING. */

/* What a passkey was asked to sign, and until when. */
CREATE TABLE IF NOT EXISTS challenges (
  challenge TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT;

/* Wrong passwords and keys in a row, by the hash of what they were for, and when the next may come. */
CREATE TABLE IF NOT EXISTS tries (
  what TEXT PRIMARY KEY,
  wrong INTEGER NOT NULL,
  until INTEGER NOT NULL
) STRICT;

/* What an app was handed to come back with, after the owner said yes. */
CREATE TABLE IF NOT EXISTS oauth_codes (
  hash TEXT PRIMARY KEY,
  client TEXT NOT NULL,
  redirect TEXT NOT NULL,
  challenge TEXT NOT NULL,
  agent TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* What guests did of late, so that nobody does too much of it. */
CREATE TABLE IF NOT EXISTS paces (
  what TEXT NOT NULL,
  at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* Pictures that were found at Unsplash, by address: what to say of one, and what to call when it is used. */
CREATE TABLE IF NOT EXISTS photos_found (
  name TEXT PRIMARY KEY,
  photo TEXT NOT NULL,
  used TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;

/* What went wrong when a text was read out last, until it is tried again. */
CREATE TABLE IF NOT EXISTS speech_troubles (
  body TEXT PRIMARY KEY,
  trouble TEXT NOT NULL
) STRICT;

/* Models that would not read, and until when they are left alone. */
CREATE TABLE IF NOT EXISTS speech_refusing (
  model TEXT PRIMARY KEY,
  until INTEGER NOT NULL
) STRICT;
`;

/** Nothing that a machine keeps over a restart. */
export const PASSING = ['challenges', 'tries', 'oauth_codes', 'paces', 'photos_found', 'speech_troubles', 'speech_refusing'];

/** What a table made by an earlier version lacks. */
const SINCE: Record<string, Record<string, string>> = {
  // How often the whole of it is copied, and how many copies stay.
  // words: how the texts were read for the words in them.
  // ran: the version that opened it last. needs: the BLOCKS of the newest that ever did.
  // wanted: which version was here when an update was asked for, and when.
  about: { home: 'TEXT', copies: 'TEXT', words: 'TEXT', ran: 'TEXT', needs: 'INTEGER', wanted: 'TEXT' },
  sessions: { device: "TEXT NOT NULL DEFAULT ''", created_at: 'TEXT', seen_at: 'TEXT', person: "TEXT NOT NULL DEFAULT 'owner'" },
  links: { person: "TEXT NOT NULL DEFAULT 'owner'" },
  passkeys: { device: "TEXT NOT NULL DEFAULT ''", person: "TEXT NOT NULL DEFAULT 'owner'" },
  people: { may: "TEXT NOT NULL DEFAULT 'publish'", without: 'TEXT', spaces: 'TEXT', let_in: 'INTEGER NOT NULL DEFAULT 0', left_at: 'TEXT', avatar: 'TEXT', places: 'TEXT', agents: 'INTEGER NOT NULL DEFAULT 0', met: 'INTEGER NOT NULL DEFAULT 1' },
  agents: { spaces: 'TEXT', without: 'TEXT', asks: 'TEXT' },
  wants: { meant: 'TEXT' },
  // why: what it was for, in the agent's words. kept: when somebody said yes to it, and which yes that was. It can be looked over again for a while.
  agent_edits: { why: "TEXT NOT NULL DEFAULT ''", kept: "TEXT NOT NULL DEFAULT ''" },
  published: { space: "TEXT NOT NULL DEFAULT 'default'" },
  // at: when it was last put here. lean: whether it was made smaller under the name it had. 'no': that would not have helped. 'now': it was under way.
  files: { at: 'TEXT', lean: 'TEXT' },
  // What the change took the place of, what its writer sent where it came to something else, and what they had where that was something else.
  log: { was: 'TEXT', sent: 'TEXT', had: 'TEXT' },
  // by: who sent it. Without that, what it came to is not told when its post comes back.
  late: { was: 'TEXT', had: 'TEXT', model: 'TEXT', record: 'TEXT', op: 'TEXT', by: 'TEXT' },
  // Who wrote in a text last, and when.
  bodies: { by: 'TEXT', at: 'TEXT' },
  body_updates: { by: 'TEXT', at: 'TEXT' },
  // The keys that open, for a while also those before the last one.
  // And a repository, its key, and how pages in it are written.
  sites: { ring: 'TEXT', outlet: 'TEXT' },
  // timed: put by only because time had passed, so that it may be thinned out later. wrote: when the last letter in it was written. packed: its state is deflated. rev: which state of the text here it is. name: what somebody called it, which keeps it for good.
  versions: { timed: 'INTEGER', wrote: 'TEXT', packed: 'INTEGER', rev: 'INTEGER', name: 'TEXT' },
};

/** What is found by these, which can only be made once the columns above are there. */
const INDEXES = `
  CREATE INDEX IF NOT EXISTS log_record ON log (record, model, sync);
  CREATE INDEX IF NOT EXISTS published_slug ON published (space, slug);
  CREATE INDEX IF NOT EXISTS paces_what ON paces (what, at);
  CREATE INDEX IF NOT EXISTS trash_top ON trash (top);
  CREATE INDEX IF NOT EXISTS trash_at ON trash (model, at);
  CREATE INDEX IF NOT EXISTS sessions_person ON sessions (person);
  -- Looked for at every start, and hardly ever there.
  CREATE INDEX IF NOT EXISTS files_now ON files (name) WHERE lean = 'now';
  -- Whether anybody has one is asked whenever a page of the app is opened, and most have none.
  CREATE INDEX IF NOT EXISTS people_password ON people (id) WHERE password IS NOT NULL;
`;

/** Changes with every release, and with the tables between two of them. */
export const BUILD = `${about.version} ${[...SCHEMA + JSON.stringify(SINCE) + INDEXES].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, BLOCKS).toString(36)}`;

/** Which version opened a library last, as it stands before this one has touched it. */
export function lastRun(db: Database): { build: string | null; version: string | null; needs: number } | null {
  // At the edge it is asked at every start, and nearly always finds what this version left.
  if (db.counted) try { return ranIn(db); } catch { /* It is new, or older than that. */ }
  const has = db.query<{ name: string }, []>("SELECT name FROM pragma_table_info('about')").all().map(({ name }) => name);
  if (!has.length) return null;
  if (!has.includes('needs')) return { build: null, version: null, needs: 0 };
  return ranIn(db);
}
function ranIn(db: Database): { build: string | null; version: string | null; needs: number } {
  const kept = db.query<{ ran: string | null; needs: number | null }, []>('SELECT ran, needs FROM about').get();
  return { build: kept?.ran ?? null, version: kept?.ran?.split(' ')[0] ?? null, needs: kept?.needs ?? 0 };
}

/** A later version put something into this library that this one would take for damage and delete. */
export class TooNew extends Error {
  constructor(readonly version: string | null) {
    super(`This library was last opened by Inkstone ${version ?? 'of a later version'}. This is ${about.version}, which would damage what is new in it, so it was left as it is.`);
  }
}

/** Makes what is not there yet. */
export function prepare<Of extends Database>(db: Of): Of {
  const last = lastRun(db);
  if (last && last.needs > BLOCKS) throw new TooNew(last.version);
  // At the edge it starts whenever somebody comes by. What this very version has made is there.
  if (db.counted && last?.build === BUILD && last.needs === BLOCKS) return db;
  db.exec(SCHEMA);
  // Another version may have been here since, which knows nothing of these.
  db.exec('DELETE FROM packed');
  for (const [table, columns] of Object.entries(SINCE)) {
    const there = db.query<{ name: string }, []>(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name);
    for (const [name, type] of Object.entries(columns)) if (!there.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
  db.exec('INSERT INTO link_key (key) SELECT lower(hex(randomblob(32))) WHERE NOT EXISTS (SELECT 1 FROM link_key)');
  db.exec(INDEXES);
  // Whatever was out before addresses were kept.
  db.exec('INSERT OR IGNORE INTO addresses (space, slug, post) SELECT space, slug, post FROM published');
  if (last?.build !== BUILD || last.needs !== BLOCKS) db.query('UPDATE about SET ran = ?, needs = ?').run(BUILD, BLOCKS);
  return db;
}

/** What is this server's own. Copies go to other places, and keys and addresses that are as good as keys do not go along. */
export const NOT_COPIED = ['speech_keys', 'locked_keys', 'model_keys', 'ways', 'reminders', 'push_key', 'link_key', 'packed', ...PASSING];
