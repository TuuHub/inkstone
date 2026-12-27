// A post nobody else can see yet, shown the way readers will: by the site's own
// page, which asks for it here, or by the built-in reader. The key in the
// address opens one post for some hours, and is all that whoever has it can do.
// A site with no page for drafts lends one of a post it already has: borrow.ts.

import { askSite } from './asking.ts';
import { hash, secret } from './auth.ts';
import { borrow, type Said } from './borrow.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import { opened } from './paid.ts';
import type { Published, Releases } from './release.ts';
import type { Sites } from './sites.ts';
import type { Kind } from './sheets/index.ts';
import type { Store } from './store.ts';
import type { Post } from '../shared/model.ts';
import type { Look } from '../shared/says.ts';

const HOURS = 12;
const TIMEOUT = 6_000;
const LIMIT = 4 * 1024 * 1024;
/** A page is asked for again after this. The draft in it is always as it stands. */
const FRESH_MS = 60_000;
/** So many pages are asked for, one after the other. */
const TRIES = 3;

/** `url`: where it was in the end, which is where the rest of it is read from. */
interface Sheet { page: string; url: string }
/** A post readers have, and its page. */
interface Lent extends Sheet { post: Published; lang: string }

export class Drafts {
  constructor(private db: Database, private store: Store, private releases: Releases, private sites: Sites, private config: Config, private said: (post: Published, lang: string) => Said) {}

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
    const page = askSite(url, this.sites.keyAt(url), { headers: { Accept: 'text/html' }, signal: AbortSignal.timeout(TIMEOUT) }).then(async ({ response, url: at }) => {
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) return null;
      const text = await response.text();
      return text.length < LIMIT ? { page: text, url: at } : null;
    }).catch(() => null);
    this.pages.set(url, { at: now, page });
    return page;
  }

  /** Posts of a site that are out, the most like the draft first: its own from before, then others in its language. */
  private out(space: string, lang: string, id?: string): { id: string; lang: string; url: string }[] {
    return this.releases.listed(space).filter((post) => post.id === id || post.visibility === 'public')
      .flatMap((post) => Object.entries(post.texts).flatMap(([code, { url }]) => (url && new URL(url).origin !== this.config.origin ? { id: post.id, lang: code, url } : [])))
      .sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang) || Number(b.id === id) - Number(a.id === id))
      .slice(0, TRIES);
  }

  /** Pages of the site that a draft could stand in. */
  private async *lent(space: string, lang: string, id?: string): AsyncGenerator<Lent> {
    for (const { id: post, lang: code, url } of this.out(space, lang, id)) {
      const page = await this.page(url);
      if (page) yield { ...page, post: this.releases.whole(post, space)!, lang: code };
    }
  }

  /** The draft on a page of the site it is for, and where that is from. Null when there is none to be had. */
  async onSite(draft: Published, lang: string, here: string, end: (html: string) => string): Promise<Sheet | null> {
    const space = this.store.get('post', draft.id)?.space;
    if (space === undefined) return null;
    // Whoever writes it sees all of it.
    const now = this.said(opened(draft), lang);
    for await (const { page, url, post, lang: code } of this.lent(space, lang, draft.id)) {
      const body = borrow(page, url, here, this.said(post, code), now, end(now.html));
      if (body) return { page: body, url };
    }
    return null;
  }

  /** How the drafts of a site look now, for whoever sets it up. */
  async look(space: string): Promise<Look> {
    if (this.sites.draft(space)) return { by: 'site' };
    const [first] = this.out(space, this.store.settings.languages[0]!);
    if (!first) return { by: 'reader', why: 'new' };
    let other = '';
    for await (const { page, url, post, lang } of this.lent(space, first.lang)) {
      const said = this.said(post, lang);
      if (borrow(page, url, url, said, said)) return { by: 'post', url };
      other ||= url;
    }
    return other ? { by: 'reader', why: 'other', url: other } : { by: 'reader', why: 'shut', url: first.url };
  }
}
