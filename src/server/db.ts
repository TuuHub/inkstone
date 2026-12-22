// The tables, and the little that the rest asks of a database. Whether that is
// a file on a machine or the storage of an object at the edge is not its business.

export interface Query<Row, Given extends unknown[]> {
  all(...given: Given): Row[];
  get(...given: Given): Row | null;
  run(...given: Given): { changes: number };
}

export interface Database {
  query<Row = unknown, Given extends unknown[] = unknown[]>(sql: string): Query<Row, Given>;
  /** All of it, or none. */
  transaction<Result>(work: () => Result): () => Result;
  exec(sql: string): unknown;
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

/* How a site is told, and what it is known by. */
CREATE TABLE IF NOT EXISTS sites (
  space TEXT PRIMARY KEY,
  hook TEXT,
  key TEXT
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

/* Songs that were looked up, so that a post can go out while their catalogue is away. */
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
  /* The number their face is drawn from: shared/face.ts. */
  face INTEGER,
  /* As for agents. */
  may TEXT NOT NULL DEFAULT 'publish',
  without TEXT,
  spaces TEXT,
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
  at INTEGER NOT NULL,
  /* waits, doing, done, failed or no */
  state TEXT NOT NULL DEFAULT 'waits',
  said TEXT,
  said_at INTEGER,
  heard_at INTEGER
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
`;

/** What a table made by an earlier version lacks. */
const SINCE: Record<string, Record<string, string>> = {
  about: { home: 'TEXT' },
  sessions: { device: "TEXT NOT NULL DEFAULT ''", created_at: 'TEXT', seen_at: 'TEXT', person: "TEXT NOT NULL DEFAULT 'owner'" },
  links: { person: "TEXT NOT NULL DEFAULT 'owner'" },
  passkeys: { device: "TEXT NOT NULL DEFAULT ''", person: "TEXT NOT NULL DEFAULT 'owner'" },
  people: { may: "TEXT NOT NULL DEFAULT 'publish'", without: 'TEXT', spaces: 'TEXT', let_in: 'INTEGER NOT NULL DEFAULT 0', left_at: 'TEXT', face: 'INTEGER' },
  agents: { spaces: 'TEXT', without: 'TEXT', asks: 'TEXT' },
  published: { space: "TEXT NOT NULL DEFAULT 'default'" },
  // What the change took the place of, and what its writer sent where it came to something else.
  log: { was: 'TEXT', sent: 'TEXT' },
  // Who wrote in a text last, and when.
  bodies: { by: 'TEXT', at: 'TEXT' },
  body_updates: { by: 'TEXT', at: 'TEXT' },
  // The keys that open, for a while also those before the last one.
  // And a repository, its key, and how pages in it are written.
  sites: { ring: 'TEXT', outlet: 'TEXT' },
};

/** Makes what is not there yet. */
export function prepare<Of extends Database>(db: Of): Of {
  db.exec(SCHEMA);
  for (const [table, columns] of Object.entries(SINCE)) {
    const there = db.query<{ name: string }, []>(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name);
    for (const [name, type] of Object.entries(columns)) if (!there.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
  // Whoever was here before there were faces.
  db.exec('UPDATE people SET face = abs(random()) % 4294967296 WHERE face IS NULL');
  return db;
}
