// From "publish" to a page a reader can open. Sending is not enough: a post is
// live when the public address answers with this very release, and the writer is
// told when it does, or why it did not.

import { createHmac } from 'node:crypto';

import { checkPost, type CheckedText, type Issue } from '../shared/checks.ts';
import { addressOf, authorsOf, bodyId, hasNews, inLang, isField, langsOf, MAIN, outward, said, type Author, type PictureBy, type Post, type Release, type ReleaseState, type Tag } from '../shared/model.ts';
import type { Placed, Shelf } from './blocks.ts';
import type { Config } from './config.ts';
import type { Outlets } from './outlets.ts';
import type { Sites } from './sites.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

export interface PublishedText {
  title: string;
  excerpt: string;
  /** What to put in <title> and the description, stand-ins filled in. */
  seo: { title: string; description: string; /** For shared links, put in as it is read out: see cards.ts. */ image?: string };
  html: string;
  /** Where the blocks are in it. Not for the site: see `Shelf.give`. */
  blocks?: Placed[];
  markdown: string;
  words: number;
  url: string | null;
}

export interface Published {
  release: string;
  id: string;
  slug: string;
  visibility: Post['visibility'];
  featured: boolean;
  authors: Omit<Author, 'id'>[];
  tags: { slug: string; name: string; names: Record<string, string> }[];
  credits: Post['credits'];
  shareImage: string;
  shareImageAlt: string;
  shareImageCaption: string;
  shareImageBy: PictureBy | null;
  canonical: string;
  noindex: boolean;
  comments: Post['comments'];
  publishedAt: string;
  updatedAt: string;
  lang: string;
  /** Every language it can be read in. A title alone is not one of them. */
  texts: Record<string, PublishedText>;
  /** Titles, also in languages with no text yet. */
  titles: Record<string, string>;
}

/** What whoever publishes has before them. What is not said goes out as it stands. */
export interface Sighting {
  /** How long the log was. */
  sync?: number;
  /** Or the fields themselves. */
  fields?: Record<string, unknown>;
  /** The revision of each text. */
  revisions?: Record<string, number>;
  /** The texts themselves, by language. */
  texts?: Record<string, CheckedText['node']>;
}
/** `gone`: asked for as it stood so long ago that nobody can tell any more. */
type Read = CheckedText & { rev: number; gone: boolean };

const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const isBlank = (text: CheckedText) => text.node.textContent === '' && text.node.childCount <= 1 && !text.node.firstChild?.isAtom;

export class Releases {
  private watching = new Map<string, AbortController>();
  get busy(): boolean { return this.watching.size > 0; }

  constructor(
    private store: Store,
    private texts: Texts,
    private shelf: Shelf,
    private config: Config,
    private sites: Sites,
    private outlets: Outlets,
    private times = { every: 4_000, late: 12 * 60_000 },
  ) {}

  /** Picks up what a restart interrupted. */
  resume(): void {
    for (const release of this.store.list('release')) {
      if (release.state === 'sent') void this.watch(release);
    }
    void this.catchUp().catch((error: unknown) => console.error('blocks', error));
  }

  /** What went out before blocks were finished here, as far as nobody has written on since. */
  private async catchUp(): Promise<void> {
    const revisions = this.store.revisions();
    for (const { post: id, content: was } of this.store.db.query<{ post: string; content: string }, []>('SELECT post, content FROM published').all()) {
      const content = JSON.parse(was) as Published;
      const post = this.store.get('post', id);
      if (!post?.live || Object.values(content.texts).every(({ blocks }) => blocks) || hasNews(post, revisions)) continue;
      await this.ready(post);
      this.store.db.query('UPDATE published SET content = ? WHERE post = ? AND content = ?').run(JSON.stringify(this.compose(post, content.release, content.updatedAt)), id, was);
    }
  }

  private read(post: Post, { revisions = {}, texts = {} }: Sighting = {}): Read[] {
    return langsOf(post).map((lang) => {
      const body = bodyId(post, lang);
      const now = this.store.body(body);
      const wanted = Number(revisions[body]);
      const then = wanted < now.rev ? this.store.bodyAt(body, wanted) : null;
      const read = this.texts.read(this.store.docFrom(then ?? now.state));
      const node = texts[lang] ?? read;
      return { lang, node, opening: this.texts.opening(node), rev: !node.eq(read) ? 0 : then ? wanted : now.rev, gone: wanted < now.rev && !then };
    });
  }

  check(post: Post): Issue[] {
    return checkPost(post, this.read(post), this.shelf.now.grammar);
  }

  url(post: Post, lang: string): string {
    return addressOf(post, lang, this.store.get('space', post.space), this.config.site, this.config.origin);
  }

  /** Asks elsewhere for what the post needs to be composed whole. */
  ready = (post: Post): Promise<void> => this.shelf.ready(this.read(post).map(({ node }) => node));

  private outgoing(id: string): Post | null {
    const post = this.store.get('post', id);
    return post && this.store.kindOf(post) === 'site' ? post : null;
  }

  /**
   * What goes out is what whoever asked for it had before them, and not the
   * half of a sentence somebody else is at. Null for a note: those stay in.
   * `behind`: what they had is too old to be told, so they have to look again.
   */
  async publish(id: string, by: string, seen: Sighting = {}): Promise<{ release: string } | { issues: Issue[] } | { behind: true } | null> {
    const now = this.outgoing(id);
    const post = now && seen.fields ? { ...now, ...Object.fromEntries(Object.entries(seen.fields).filter(([key]) => isField('post', key))) }
      : now && seen.sync !== undefined ? this.store.then('post', id, seen.sync) : now;
    if (!post) return null;
    const texts = this.read(post, seen);
    if (texts.some(({ gone }) => gone)) return { behind: true };
    await this.shelf.ready(texts.map(({ node }) => node));
    // While others were asked it may have been moved to where nothing goes out from.
    if (!this.outgoing(id)) return null;
    const issues = checkPost(post, texts, this.shelf.now.grammar).filter((issue) => issue.level === 'stop');
    if (issues.length) return { issues };
    const { release, url } = this.record(post, texts, by);
    this.begin(release, { post: id, space: post.space, kind: 'publish', by, url });
    return { release };
  }

  /** A post brought in from elsewhere that readers already have: nothing to send. */
  async adopt(id: string): Promise<boolean> {
    const before = this.store.get('post', id);
    if (before) await this.ready(before);
    const post = this.store.get('post', id);
    if (!post || post.live || !post.slug || !post.publishedAt || this.store.kindOf(post) !== 'site') return false;
    const { release, url } = this.record(post, this.read(post), 'owner');
    this.store.add('release', release, { post: id, space: post.space, kind: 'publish', by: 'owner', url, state: 'live', error: null, liveAt: post.publishedAt });
    this.store.backdate(id, post.publishedAt);
    return true;
  }

  /** A post as the site gets it. */
  compose(post: Post, release: string, now = new Date().toISOString(), texts: CheckedText[] = this.read(post)): Published {
    const written = texts.filter((text) => text.lang === post.lang || !isBlank(text));
    const tags = this.store.list('tag');
    const absolute = (address: string) => (address.startsWith('/') ? new URL(address, this.config.origin).href : address);
    return {
      release,
      id: post.id,
      slug: post.slug,
      visibility: post.visibility,
      featured: post.featured,
      tags: post.tags.flatMap((tag) => tags.filter((known) => known.id === tag)).map((tag) => ({ slug: tag.slug, name: tag.name, names: perLanguage(tag, 'name') })),
      authors: authorsOf(post, this.store.settings).map(({ name, url, avatar, bio }) => ({ name, url, avatar: absolute(avatar), bio })),
      credits: post.credits,
      shareImage: post.shareImage,
      shareImageAlt: post.shareImageAlt,
      shareImageCaption: post.shareImageCaption,
      shareImageBy: post.shareImageBy,
      canonical: post.canonical,
      noindex: post.noindex,
      comments: post.comments,
      publishedAt: post.publishedAt ?? now,
      updatedAt: now,
      lang: post.lang,
      titles: Object.fromEntries(langsOf(post).map((lang) => [lang, inLang(post, 'title', lang)]).filter(([lang, title]) => title || lang === post.lang)),
      texts: Object.fromEntries(written.map(({ lang, node, opening }) => {
        const main = lang === post.lang;
        return [lang, {
          title: (main ? post.title : post[`title:${lang}`]) ?? '',
          excerpt: (main ? post.excerpt : post[`excerpt:${lang}`]) ?? '',
          seo: said(post, lang, opening),
          ...this.shelf.finish(node),
          markdown: this.texts.toMarkdown(node),
          words: this.texts.words(node),
          url: this.url(post, lang),
        } satisfies PublishedText];
      })),
    };
  }

  /** Puts by what readers get from now on. */
  private record(post: Post, texts: Read[], by: string): { release: string; url: string | null } {
    const { id } = post;
    const now = new Date().toISOString();
    const release = newId();
    const content = this.compose(post, release, now, texts);
    const { publishedAt } = content;
    const out = { ...post, publishedAt };
    const url = content.texts[post.lang]!.url;
    this.store.db.query('INSERT INTO published (post, space, release, slug, content, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (post) DO UPDATE SET space = excluded.space, release = excluded.release, slug = excluded.slug, content = excluded.content, at = excluded.at')
      .run(id, post.space, release, post.slug, JSON.stringify(content), now);
    const revisions = this.store.revisions();
    const bodies = Object.fromEntries(Object.entries(revisions).filter(([body]) => body === id || body.startsWith(`${id}:`)));
    for (const { lang, rev } of texts) if (bodies[bodyId(post, lang)]) bodies[bodyId(post, lang)] = rev;
    this.store.set('post', id, {
      status: 'published', ...(this.store.get('post', id)!.publishedAt ? {} : { publishedAt }), asked: null, live: { release, at: now, url, fields: outward(out), bodies },
    }, by);
    return { release, url };
  }

  /** Posts that are out and would look different by the blocks, or the one, as defined now. */
  private outdated(only?: string): { row: { post: string; space: string }; content: Published }[] {
    return this.store.db.query<{ post: string; space: string; content: string }, []>('SELECT post, space, content FROM published').all().flatMap(({ content: was, ...row }) => {
      const content = JSON.parse(was) as Published;
      const next = { ...content, texts: Object.fromEntries(Object.entries(content.texts).map(([lang, text]) => [lang, this.shelf.redone(text, only)])) };
      return JSON.stringify(next) === was ? [] : [{ row, content: next }];
    });
  }
  /** Their ids. */
  waiting = (only?: string): string[] => this.outdated(only).map(({ row }) => row.post);

  /** Gives readers of what is out the blocks as they are defined now. */
  redraw(only?: string): string[] {
    const all = this.outdated(only);
    this.store.db.transaction(() => {
      for (const { row, content } of all) this.store.db.query('UPDATE published SET content = ? WHERE post = ?').run(JSON.stringify(content), row.post);
    })();
    for (const space of new Set(all.map(({ row }) => row.space))) {
      const posts = all.filter(({ row }) => row.space === space).map(({ row, content }) => ({ id: row.post, slug: content.slug }));
      void this.outlets.send(space, posts.map(({ id }) => id), `Bring ${posts.length} posts up to date`).then((trouble) => { if (trouble) console.error('outlet', trouble); return this.call(space, { event: 'blocks', posts }); });
    }
    return all.map(({ row }) => row.post);
  }

  unpublish(id: string, by: string): { release: string } | null {
    const post = this.store.get('post', id);
    if (!post?.live) return null;
    const release = newId();
    this.store.db.query('DELETE FROM published WHERE post = ?').run(id);
    this.store.set('post', id, { status: 'draft', live: null, asked: null }, by);
    this.begin(release, { post: id, space: post.space, kind: 'unpublish', by, url: post.live.url });
    return { release };
  }

  /** The same release once more, after a failure on the other side. */
  retry(id: string): boolean {
    const release = this.store.get('release', id);
    if (!release || release.state === 'live' || release.state === 'replaced') return false;
    this.store.set('release', id, { state: 'sent', error: null, sentAt: new Date().toISOString() });
    void this.send(this.store.get('release', id)!);
    return true;
  }

  /** The site's own word on how it went. */
  report(id: string, space: string, state: 'live' | 'failed', error: string | null): boolean {
    const release = this.store.get('release', id);
    if (!release || release.state === 'replaced' || this.siteOf(release) !== space) return false;
    // Its word that it worked still has to be true at the public address.
    if (state === 'failed') this.settle(id, 'failed', error?.slice(0, 500) || 'The site reported a failure');
    return true;
  }

  private begin(id: string, fields: Pick<Release, 'post' | 'space' | 'kind' | 'by' | 'url'>): void {
    for (const earlier of this.store.list('release')) {
      if (earlier.post === fields.post && earlier.state !== 'live' && earlier.state !== 'replaced') this.settle(earlier.id, 'replaced', null);
    }
    this.store.add('release', id, { ...fields, state: 'sent', error: null, liveAt: null, sentAt: new Date().toISOString() });
    void this.send(this.store.get('release', id)!);
  }

  private settle(id: string, state: ReleaseState, error: string | null): void {
    this.watching.get(id)?.abort();
    this.watching.delete(id);
    this.store.set('release', id, { state, error, ...(state === 'live' ? { liveAt: new Date().toISOString() } : {}) });
  }

  /** The one it went to, wherever the post is by now. Releases of before there were several do not say. */
  private siteOf({ space, post }: Release): string {
    return space ?? this.store.get('post', post)?.space ?? MAIN;
  }

  /** Tells the site something. Says what went wrong, or nothing. */
  private async call(site: string, message: object): Promise<string | null> {
    const hook = this.sites.hook(site);
    if (!hook) return null;
    const body = JSON.stringify(message);
    const send = (key: string | null) => fetch(hook, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { 'X-Inkstone-Signature': `sha256=${createHmac('sha256', key).update(body).digest('hex')}` } : {}),
      },
      body,
      signal: AbortSignal.timeout(20_000),
    });
    try {
      const [key = null, ...others] = this.sites.keys(site);
      let response = await send(key);
      // It may have another key already, and not have used it yet.
      for (const other of others) if (response.status === 401 || response.status === 403) response = await send(other);
      return response.ok ? null : `The site answered ${response.status}`;
    } catch {
      return 'The site did not answer';
    }
  }

  private async send(release: Release): Promise<void> {
    const post = this.store.get('post', release.post);
    const site = this.siteOf(release);
    const name = post?.title || post?.slug || release.post;
    const trouble = await this.outlets.send(site, [release.post], `${release.kind === 'publish' ? 'Publish' : 'Unpublish'}: ${name}`) ?? await this.call(site, { event: release.kind, release: release.id, post: { id: release.post, slug: post?.slug ?? '', url: release.url } });
    if (trouble) this.settle(release.id, 'failed', trouble);
    else await this.watch(release);
  }

  private async isThere(release: Release, signal: AbortSignal): Promise<boolean> {
    if (!release.url) return false;
    const url = new URL(release.url);
    // Past any cache between here and the page.
    url.searchParams.set('inkstone', release.id);
    try {
      const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache', 'User-Agent': 'inkstone' }, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) });
      if (release.kind === 'unpublish') return response.status === 404 || response.status === 410;
      return response.ok && (await response.text()).includes(release.id);
    } catch {
      return false;
    }
  }

  private async watch(release: Release): Promise<void> {
    const stop = new AbortController();
    this.watching.get(release.id)?.abort();
    this.watching.set(release.id, stop);
    const until = Date.parse((release as Release & { sentAt?: string }).sentAt ?? release.createdAt) + this.times.late;
    let wait = this.times.every / 8;
    while (!stop.signal.aborted) {
      if (await this.isThere(release, stop.signal)) {
        if (!stop.signal.aborted) this.settle(release.id, 'live', null);
        return;
      }
      if (Date.now() > until) {
        if (!stop.signal.aborted) this.settle(release.id, 'late', 'The page has not changed yet');
        return;
      }
      await new Promise((resolve) => { setTimeout(resolve, wait); });
      wait = Math.min(this.times.every, wait * 2);
    }
  }

  published(space = MAIN): Published[] {
    return this.store.db.query<{ content: string }, [string]>('SELECT content FROM published WHERE space = ?').all(space)
      .map((row) => JSON.parse(row.content) as Published)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  /** By its id or its address. */
  publishedAs(name: string, space = MAIN): Published | null {
    const row = this.store.db.query<{ content: string }, [string, string]>('SELECT content FROM published WHERE space = ?1 AND (post = ?2 OR slug = ?2) ORDER BY post = ?2 DESC').get(space, name);
    return row ? (JSON.parse(row.content) as Published) : null;
  }
}

function perLanguage(record: Post | Tag, field: string): Record<string, string> {
  return Object.fromEntries(Object.entries(record).flatMap(([key, value]) =>
    (key.startsWith(`${field}:`) && typeof value === 'string' && value ? [[key.slice(field.length + 1), value]] : [])));
}
