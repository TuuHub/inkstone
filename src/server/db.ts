import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const DATA = process.env.DATA_DIR ?? 'data';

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
INSERT INTO about SELECT lower(hex(randomblob(8))) WHERE NOT EXISTS (SELECT 1 FROM about);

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
  sessions: { device: "TEXT NOT NULL DEFAULT ''", created_at: 'TEXT', seen_at: 'TEXT' },
  passkeys: { device: "TEXT NOT NULL DEFAULT ''" },
  agents: { spaces: 'TEXT' },
  published: { space: "TEXT NOT NULL DEFAULT 'default'" },
};

export function openDatabase(path?: string): Database {
  if (!path) mkdirSync(DATA, { recursive: true });
  const db = new Database(path ?? join(DATA, 'inkstone.db'), { create: true, strict: true });
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  for (const [table, columns] of Object.entries(SINCE)) {
    const there = db.query<{ name: string }, []>(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name);
    for (const [name, type] of Object.entries(columns)) if (!there.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
  }
  return db;
}
