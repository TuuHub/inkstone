// Telling others that a post is out: a chat, a newsletter, an automation. Unlike
// the site itself, which is called to go and build, they hear of it once readers
// have it. Chats get a line, everybody else a signed event as Standard Webhooks
// has it.

import type { Release } from '../shared/model.ts';
import type { Database } from './db.ts';
import { chatOf, hint, isPlace, newSecret, tellAt } from './letters.ts';
import type { Published } from './release.ts';
import { Rounds } from './rounds.ts';
import type { Store } from './store.ts';
import { contentOf } from './out.ts';

const MOST = 20;

/** What an owner sees of one. The address is a secret, so it is only hinted at. */
export interface Listener { id: string; name: string; address: string; chat: boolean; /** When it last answered well. */ at: string | null; trouble: string | null }
interface Row { id: string; space: string; url: string; secret: string; /** Added by the owner, so it may be inside their own network. */ owned: number; told_at: string | null; trouble: string | null }
export interface Told {
  type: 'post.published' | 'post.updated' | 'post.unpublished' | 'test';
  timestamp: string;
  data: { site: string; post: Record<string, unknown> & { title: string; url: string | null } };
}

const line = ({ type, data: { site, post } }: Told) => (type === 'test' ? `Inkstone: ${site}` : [post.title, post.url].filter(Boolean).join('\n'));

export class Notices {
  private rounds: Rounds;

  constructor(private db: Database, private store: Store, private outside: (post: Published) => Published, private nameOf: (space: string) => string, waits?: number[]) {
    this.rounds = new Rounds(db, 'notices', 'listener', async (listener, id, said) => {
      const row = this.row(listener);
      if (!row) return undefined;
      const trouble = await this.send(row, id, JSON.parse(said) as Told);
      this.note(listener, trouble);
      return trouble;
    }, waits);
  }

  get busy(): boolean { return this.rounds.busy; }

  private row = (id: string) => this.db.query<Row, [string]>('SELECT * FROM listeners WHERE id = ?').get(id);

  all(space: string): Listener[] {
    return this.db.query<Row, [string]>('SELECT * FROM listeners WHERE space = ? ORDER BY rowid').all(space)
      .map(({ id, url, told_at: at, trouble }) => ({ id, name: chatOf(url)?.name ?? new URL(url).host, address: hint(url), chat: Boolean(chatOf(url)), at, trouble }));
  }

  /** Null for what is no address. Only one of the owner's own may lead into their network. The secret is what it can check a call by; a chat has no use for one. */
  add(space: string, address: string, owned = false): { id: string; secret: string | null } | null {
    const url = isPlace(address);
    if (!url) return null;
    const there = this.db.query<Row, [string]>('SELECT * FROM listeners WHERE space = ?').all(space);
    if (there.length >= MOST || there.some((row) => row.url === url.href)) return null;
    const id = crypto.randomUUID();
    const secret = newSecret();
    this.db.query('INSERT INTO listeners (id, space, url, secret, owned) VALUES (?, ?, ?, ?, ?)').run(id, space, url.href, secret, Number(owned));
    return { id, secret: chatOf(url.href) ? null : secret };
  }

  remove(space: string, id: string): boolean {
    const gone = this.db.query('DELETE FROM listeners WHERE id = ? AND space = ? RETURNING id').get(id, space) !== null;
    if (gone) this.rounds.forget(id);
    return gone;
  }

  /** Says hello once, to see whether it works. What went wrong, or null; undefined when there is no such one. */
  async test(space: string, id: string): Promise<string | null | undefined> {
    const row = this.row(id);
    if (row?.space !== space) return undefined;
    const post = { id: 'test', slug: 'test', title: 'Test', excerpt: '', url: null };
    const trouble = await this.send(row, `msg_${crypto.randomUUID()}`, { type: 'test', timestamp: new Date().toISOString(), data: { site: this.nameOf(space), post } });
    this.note(id, trouble);
    return trouble;
  }

  /** A release has reached readers, or a post is no longer there for them. */
  reached(release: Release): void {
    const { space, kind, before = false } = release;
    const row = kind === 'publish' ? this.db.query<{ content: string }, [string, string]>('SELECT content FROM published WHERE post = ? AND release = ?').get(release.post, release.id) : null;
    // Another one has taken its place, and will be told of itself.
    if (kind === 'publish' && !row) return;
    const out = row && this.outside(JSON.parse(contentOf(this.db, release.post, row.content)) as Published);
    // One that is in no list is not announced either.
    const now = out?.visibility === 'public';
    if (!now && !before) return;
    const post = this.store.get('post', release.post);
    const text = out?.texts[out.lang];
    const told: Told = {
      type: !now ? 'post.unpublished' : before ? 'post.updated' : 'post.published',
      timestamp: new Date().toISOString(),
      data: { site: this.nameOf(space), post: now ? {
        id: out.id, slug: out.slug, title: text!.title || text!.seo.title, excerpt: text!.excerpt || text!.seo.description, url: text!.url, lang: out.lang,
        translations: Object.entries(out.texts).filter(([lang]) => lang !== out.lang).map(([lang, { title, url }]) => ({ lang, title, url })),
        tags: out.tags.map(({ name }) => name), authors: out.authors.map(({ name }) => name), cover: out.shareImage, published_at: out.publishedAt, updated_at: out.updatedAt, fields: out.fields ?? {},
      } : { id: release.post, slug: out?.slug ?? post?.slug ?? '', title: post?.title ?? '', url: release.url } },
    };
    for (const { id, url } of this.db.query<Row, [string]>('SELECT * FROM listeners WHERE space = ?').all(space)) {
      // Whoever sits in a chat wants to hear of a post once, not of each comma in it.
      if (chatOf(url) && told.type !== 'post.published') continue;
      this.rounds.add(id, JSON.stringify(told));
    }
  }

  /** Goes on with what a stop cut short. */
  resume(): void {
    this.db.query('DELETE FROM notices WHERE listener NOT IN (SELECT id FROM listeners)').run();
    this.rounds.resume();
  }

  private note(id: string, trouble: string | null): void {
    this.db.query(`UPDATE listeners SET trouble = ?${trouble ? '' : ', told_at = ?'} WHERE id = ?`).run(...(trouble ? [trouble, id] : [null, new Date().toISOString(), id]));
  }

  private send = (row: Row, id: string, told: Told) => tellAt(row, id, told, line(told));
}
