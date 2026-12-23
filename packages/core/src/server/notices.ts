// Telling others that a post is out: a chat, a newsletter, an automation. Unlike
// the site itself, which is called to go and build, they hear of it once readers
// have it. Chats get a line, everybody else a signed event as Standard Webhooks
// has it.

import { createHmac } from 'node:crypto';

import type { Release } from '../shared/model.ts';
import type { Database } from './db.ts';
import { sendOut, type Send } from './hooks.ts';
import type { Published } from './release.ts';
import type { Store } from './store.ts';

/** Between one try and the next. After the last it is given up. */
const WAITS = [5_000, 30_000, 2 * 60_000, 8 * 60_000];
const PATIENCE = 10_000;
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
/** Chats that want their own words for it, by where they are. */
const CHATS: { name: string; is: RegExp; says: (told: Told) => object }[] = [
  // `<`, `>` and `&` are its own marks.
  { name: 'Slack', is: /^https:\/\/hooks\.slack(?:-gov)?\.com\//u, says: (told) => ({ text: line(told).replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;') }) },
  // A title is no way to call everybody.
  { name: 'Discord', is: /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\//u, says: (told) => ({ content: line(told).slice(0, 2000), allowed_mentions: { parse: [] } }) },
  { name: '飞书', is: /^https:\/\/open\.feishu\.cn\/open-apis\/bot\//u, says: (told) => ({ msg_type: 'text', content: { text: line(told).replace(/<(?=\/?at\b)/giu, '＜') } }) },
  { name: 'Lark', is: /^https:\/\/open\.larksuite\.com\/open-apis\/bot\//u, says: (told) => ({ msg_type: 'text', content: { text: line(told).replace(/<(?=\/?at\b)/giu, '＜') } }) },
];
const chatOf = (url: string) => CHATS.find(({ is }) => is.test(url));

const sendAnywhere: Send = async (address, headers, body) => {
  const response = await fetch(address, { method: 'POST', redirect: 'manual', headers, body, signal: AbortSignal.timeout(PATIENCE) });
  return { status: response.status, text: await response.text() };
};

/** The rest of it is as good as a key. */
const hint = (address: string) => {
  const { host, pathname, search } = new URL(address);
  return `${host}${pathname === '/' && !search ? '' : '/…'}`;
};

export class Notices {
  private running = new Set<string>();
  private naps = new Map<string, () => void>();

  constructor(private db: Database, private store: Store, private outside: (post: Published) => Published, private nameOf: (space: string) => string, private waits = WAITS) {}

  get busy(): boolean { return this.running.size > 0; }

  private row = (id: string) => this.db.query<Row, [string]>('SELECT * FROM listeners WHERE id = ?').get(id);

  all(space: string): Listener[] {
    return this.db.query<Row, [string]>('SELECT * FROM listeners WHERE space = ? ORDER BY rowid').all(space)
      .map(({ id, url, told_at: at, trouble }) => ({ id, name: chatOf(url)?.name ?? new URL(url).host, address: hint(url), chat: Boolean(chatOf(url)), at, trouble }));
  }

  /** Null for what is no address. Only one of the owner's own may lead into their network. The secret is what it can check a call by; a chat has no use for one. */
  add(space: string, address: string, owned = false): { id: string; secret: string | null } | null {
    const url = URL.parse(address);
    if (!url || !/^https?:$/u.test(url.protocol) || address.length > 2000) return null;
    const there = this.db.query<Row, [string]>('SELECT * FROM listeners WHERE space = ?').all(space);
    if (there.length >= MOST || there.some((row) => row.url === url.href)) return null;
    const id = crypto.randomUUID();
    const secret = `whsec_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')}`;
    this.db.query('INSERT INTO listeners (id, space, url, secret, owned) VALUES (?, ?, ?, ?, ?)').run(id, space, url.href, secret, Number(owned));
    return { id, secret: chatOf(url.href) ? null : secret };
  }

  remove(space: string, id: string): boolean {
    const gone = this.db.query('DELETE FROM listeners WHERE id = ? AND space = ? RETURNING id').get(id, space) !== null;
    if (gone) { this.db.query('DELETE FROM notices WHERE listener = ?').run(id); this.naps.get(id)?.(); }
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
    const out = row && this.outside(JSON.parse(row.content) as Published);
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
      this.db.query('INSERT INTO notices (id, listener, said) VALUES (?, ?, ?)').run(`msg_${crypto.randomUUID()}`, id, JSON.stringify(told));
      void this.run(id);
    }
  }

  /** Goes on with what a stop cut short. */
  resume(): void {
    this.db.exec('DELETE FROM notices WHERE listener NOT IN (SELECT id FROM listeners)');
    for (const { listener } of this.db.query<{ listener: string }, []>('SELECT DISTINCT listener FROM notices').all()) void this.run(listener);
  }

  private note(id: string, trouble: string | null): void {
    this.db.query(`UPDATE listeners SET trouble = ?${trouble ? '' : ', told_at = ?'} WHERE id = ?`).run(...(trouble ? [trouble, id] : [null, new Date().toISOString(), id]));
  }

  private nap = (id: string, ms: number) => new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); this.naps.delete(id); resolve(); };
    const timer = setTimeout(done, ms);
    timer.unref?.();
    this.naps.set(id, done);
  });

  /** One after another, so that nobody hears of a change before the post. */
  private async run(id: string): Promise<void> {
    if (this.running.has(id)) return;
    this.running.add(id);
    try {
      for (;;) {
        const next = this.db.query<{ id: string; said: string }, [string]>('SELECT id, said FROM notices WHERE listener = ? ORDER BY rowid LIMIT 1').get(id);
        if (!next) return;
        for (let tries = 0; ; tries += 1) {
          const row = this.row(id);
          if (!row) return;
          const trouble = await this.send(row, next.id, JSON.parse(next.said) as Told);
          this.note(id, trouble);
          if (!trouble || tries >= this.waits.length) break;
          await this.nap(id, this.waits[tries]!);
        }
        this.db.query('DELETE FROM notices WHERE id = ?').run(next.id);
      }
    } catch (error) {
      console.error('notice', error);
    } finally {
      this.running.delete(id);
    }
  }

  private async send({ url, secret, owned }: Row, id: string, told: Told): Promise<string | null> {
    const chat = chatOf(url);
    const body = JSON.stringify(chat ? chat.says(told) : told);
    const at = String(Math.floor(Date.now() / 1000));
    const signed = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${at}.${body}`).digest('base64');
    try {
      const headers = { 'Content-Type': 'application/json', 'User-Agent': 'Inkstone', ...(chat ? {} : { 'webhook-id': id, 'webhook-timestamp': at, 'webhook-signature': `v1,${signed}` }) };
      const { status, text } = await (owned ? sendAnywhere : sendOut)(url, headers, body);
      if (status < 200 || status > 299) return `It answered ${status}`;
      // These say no with a 200.
      if (chat && /^https:\/\/open\./u.test(url)) {
        const { code = 0, msg = '' } = JSON.parse(text) as { code?: number; msg?: string };
        return code ? `It answered ${code} ${msg}`.trim().slice(0, 200) : null;
      }
      return null;
    } catch {
      return 'It did not answer';
    }
  }
}
