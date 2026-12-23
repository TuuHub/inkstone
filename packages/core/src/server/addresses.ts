// Every address a post has gone out under. A link somebody has made stays good
// when the address changes: whoever comes by an old one is told where the post
// is now. An address goes to whichever post was last out under it.

import type { Database } from './db.ts';

/** From now on it leads to this post. */
export function lead(db: Database, space: string, slug: string, post: string): void {
  db.query('INSERT INTO addresses (space, slug, post) VALUES (?, ?, ?) ON CONFLICT (space, slug) DO UPDATE SET post = excluded.post').run(space, slug, post);
}

/** Those it had before the one it has. */
export const former = (db: Database, space: string, { id, slug }: { id: string; slug: string }): string[] =>
  db.query<{ slug: string }, [string, string, string]>('SELECT slug FROM addresses WHERE space = ? AND post = ? AND slug <> ? ORDER BY rowid').all(space, id, slug).map((row) => row.slug);
