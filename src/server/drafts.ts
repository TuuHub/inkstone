// A post nobody else can see yet, shown the way readers will: by the site's own
// page, which asks for it here, or by the built-in reader. The key in the
// address opens one post for some hours, and is all that whoever has it can do.

import { hash, secret } from './auth.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import type { Published, Releases } from './release.ts';
import type { Sites } from './sites.ts';
import type { Store } from './store.ts';

const HOURS = 12;

export class Drafts {
  constructor(private db: Database, private store: Store, private releases: Releases, private sites: Sites, private config: Config) {}

  /** Where to look at a post as it stands now. */
  open(post: string, lang: string): string | null {
    const space = this.store.get('post', post)?.space;
    if (space === undefined) return null;
    const key = secret();
    this.db.query('DELETE FROM drafts WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO drafts (hash, post, expires_at) VALUES (?, ?, ?)').run(hash(key), post, Date.now() + HOURS * 60 * 60_000);
    return (this.sites.draft(space) ?? `${this.config.origin}/draft/{key}/{lang}`).replaceAll('{key}', key).replaceAll('{lang}', encodeURIComponent(lang));
  }

  /** `space`: only for the site it is meant for. */
  async read(key: string, space?: string): Promise<Published | null> {
    const row = this.db.query<{ post: string }, [string, number]>('SELECT post FROM drafts WHERE hash = ? AND expires_at > ?').get(hash(key), Date.now());
    const post = row && this.store.get('post', row.post);
    if (!post || (space !== undefined && post.space !== space)) return null;
    await this.releases.ready(post);
    return this.releases.compose(post, 'draft');
  }
}
