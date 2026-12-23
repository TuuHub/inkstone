// A post nobody else can see yet, shown the way readers will: by the site's own
// page, which asks for it here, or by the built-in reader. The key in the
// address opens one post for some hours, and is all that whoever has it can do.
// A site with no page for drafts lends one of a post it already has: borrow.ts.

import { hash, secret } from './auth.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import type { Published, Releases } from './release.ts';
import type { Sites } from './sites.ts';
import type { Kind } from './sheets/index.ts';
import type { Store } from './store.ts';
import type { Post } from '../shared/model.ts';

const HOURS = 12;
const TIMEOUT = 6_000;
const LIMIT = 4 * 1024 * 1024;
/** A page is asked for again after this. The draft in it is always as it stands. */
const FRESH_MS = 60_000;

/** `url`: where it was in the end, which is where the rest of it is read from. */
interface Sheet { page: string; url: string }
/** A post readers have, and its page. */
export interface Lent extends Sheet { post: Published; lang: string }

export class Drafts {
  constructor(private db: Database, private store: Store, private releases: Releases, private sites: Sites, private config: Config) {}

  private key(post: string): string {
    const key = secret();
    this.db.query('DELETE FROM drafts WHERE expires_at < ?').run(Date.now());
    this.db.query('INSERT INTO drafts (hash, post, expires_at) VALUES (?, ?, ?)').run(hash(key), post, Date.now() + HOURS * 60 * 60_000);
    return key;
  }

  /** Where to look at a post as it stands now. */
  open(post: string, lang: string): string | null {
    const space = this.store.get('post', post)?.space;
    if (space === undefined) return null;
    const key = this.key(post);
    return (this.sites.draft(space) ?? `${this.config.origin}/draft/{key}/{lang}`).replaceAll('{key}', key).replaceAll('{lang}', encodeURIComponent(lang));
  }

  /** Where it can be fetched as a file, by whoever has the address. */
  file = (post: string, lang: string, as: Kind): string => `${this.config.origin}/draft/${this.key(post)}/${encodeURIComponent(lang)}?as=${as}`;

  /** The post a key opens. */
  post(key: string): Post | null {
    const row = this.db.query<{ post: string }, [string, number]>('SELECT post FROM drafts WHERE hash = ? AND expires_at > ?').get(hash(key), Date.now());
    return (row && this.store.get('post', row.post)) ?? null;
  }

  /** `space`: only for the site it is meant for. */
  async read(key: string, space?: string): Promise<Published | null> {
    const post = this.post(key);
    if (!post || (space !== undefined && post.space !== space)) return null;
    await this.releases.ready(post);
    return this.releases.compose(post, 'draft');
  }

  private pages = new Map<string, { at: number; page: Promise<Sheet | null> }>();

  private page(url: string): Promise<Sheet | null> {
    const now = Date.now();
    for (const [key, { at }] of this.pages) if (now - at > FRESH_MS) this.pages.delete(key);
    const kept = this.pages.get(url);
    if (kept) return kept.page;
    const page = fetch(url, { headers: { Accept: 'text/html', 'User-Agent': 'inkstone' }, signal: AbortSignal.timeout(TIMEOUT) }).then(async (response) => {
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) return null;
      const text = await response.text();
      return text.length < LIMIT ? { page: text, url: response.url || url } : null;
    }).catch(() => null);
    this.pages.set(url, { at: now, page });
    return page;
  }

  /** Pages of the site that a draft could stand in, the most like it first: its own from before, then others in its language. */
  async *lent(id: string, lang: string): AsyncGenerator<Lent> {
    const space = this.store.get('post', id)?.space;
    if (space === undefined) return;
    const out = this.releases.listed(space).filter((post) => post.id === id || post.visibility === 'public');
    const all = out.flatMap((post) => Object.entries(post.texts).map(([code, { url }]) => ({ post, lang: code, url })))
      .sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang) || Number(b.post.id === id) - Number(a.post.id === id));
    let tries = 0;
    for (const { post, lang: code, url } of all) {
      if (!url || new URL(url).origin === this.config.origin) continue;
      const page = await this.page(url);
      if (page) yield { ...page, post: this.releases.whole(post.id, space)!, lang: code };
      if ((tries += 1) === 3) return;
    }
  }
}
