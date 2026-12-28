// From "publish" to a page a reader can open. Sending is not enough: a post is
// live when the public address answers with this very release, and the writer is
// told when it does, or why it did not.

import { createHmac } from 'node:crypto';

import { htmlOf, piecesOf, plainOf } from '../shared/caption.ts';
import { checkPost, type CheckedText, type Issue } from '../shared/checks.ts';
import { fieldsFor, fieldsOf, type FieldValue } from '../shared/fields.ts';
import { authorLook } from '../shared/face/address.ts';
import { addressOf, authorsOf, bodyId, byPlace, BY_LANGUAGE, firstOf, hasNews, inLang, isByHand, isField, isKeptBack, langsOf, MAIN, outward, said, type Author, type PictureBy, type Post, type PostFields, type Release, type ReleaseState, type Tag } from '../shared/model.ts';
import type { Audio } from '../shared/speech.ts';
import { askSite } from './asking.ts';
import type { Placed, Shelf } from './blocks.ts';
import type { Config } from './config.ts';
import type { Heading } from './headings.ts';
import { contentOf, inPieces, type Out } from './out.ts';
import type { Outlets } from './outlets.ts';
import { packedIn } from './packed.ts';
import { accessOf, type Access } from './paid.ts';
import { looksIn } from './people.ts';
import type { Sites } from './sites.ts';
import type { Speech } from './speech/index.ts';
import { withAudio } from './speech/player.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import { forReaders } from '../../../text/src/aside.ts';
import { freePart } from '../../../text/src/paywall.ts';

/** What a text says, in each of its forms. */
export interface Words {
  html: string;
  /** Where the blocks are in it. Not for the site: see `Shelf.give`. */
  blocks?: Placed[];
  /** Put in as it is read out: see headings.ts. */
  headings?: Heading[];
  markdown: string;
  /** Put in as it is read out, for whoever asks for it: see `Shelf.clean`. */
  clean?: string;
  /** The text read out, when there is a reading of it as it stands. */
  audio?: Audio;
}
export interface PublishedText extends Words {
  title: string;
  excerpt: string;
  /** What to put in <title> and the description, stand-ins filled in. */
  seo: { title: string; description: string; /** For shared links, put in as it is read out: see cards.ts. */ image?: string };
  /** Of all of it. */
  words: number;
  url: string | null;
  /** All of it, where there is a paywall in it. What stands beside this is then only what everybody gets: see paid.ts. */
  paid?: Words;
}

export interface Published {
  release: string;
  id: string;
  slug: string;
  /** The addresses it had before, which are to lead to this one. */
  former?: string[];
  visibility: Post['visibility'];
  /** Who can read all of it. What went out before there were paywalls has none, and is for everybody. */
  access?: Access;
  featured: boolean;
  authors: Omit<Author, 'id'>[];
  /** `image`: what stands behind its name, put in as it is read out: see cards.ts. */
  tags: { slug: string; name: string; names: Record<string, string>; image?: string; imageBy?: PictureBy | null }[];
  credits: Post['credits'];
  shareImage: string;
  shareImageAlt: string;
  shareImageCaption: string;
  /** The same with its links. What went out before there were any has none. */
  shareImageCaptionHtml?: string;
  shareImageBy: PictureBy | null;
  /** Whether its cover is drawn on, where the post says so itself. Not for the site: see cards.ts. */
  cardOver?: boolean;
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
  /** In a list that somebody put in order: the id of the one it lies under, or nothing at the top. */
  under?: string;
  /** What the site asks of its posts, by the names it gave. */
  fields?: Record<string, FieldValue>;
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

const isListed = (post: Post | null) => Boolean(post?.live && (post.live.fields.visibility ?? 'public') === 'public');
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const isBlank = ({ node }: CheckedText) => { const { textContent, childCount, firstChild } = forReaders(node).node; return textContent === '' && childCount <= 1 && !firstChild?.isAtom; };

/** So long something that was taken down can be put back as it was. */
const TAKEN_MS = 24 * 60 * 60_000;

export class Releases {
  private watching = new Map<string, AbortController>();
  /** Counts what is asked for, and holds for each post which of it was done last. */
  private asked = 0;
  private done = new Map<string, number>();
  private over = false;
  /** Spaces whose shared links show other pictures, and when their site is told. */
  private carded = new Map<string, ReturnType<typeof setTimeout>>();
  /** Hears of each release that has reached readers. */
  onLive: (release: Release) => void = () => undefined;
  /** Hears of each that did, or did not, or not yet though it should have. */
  onSettled: (release: Release) => void = () => undefined;
  /** How the pages under `/read/` are asked for where the address cannot be fetched from here. Without it they are fetched like any other. */
  atHome: ((request: Request) => Promise<Response>) | null = null;
  get busy(): boolean { return this.watching.size > 0 || this.under > 0 || this.carded.size > 0; }
  /** What `alone` has under way, such as telling a site of a post that looks different. */
  private under = 0;

  constructor(
    private store: Store,
    private texts: Texts,
    private shelf: Shelf,
    private config: Config,
    private sites: Sites,
    private outlets: Outlets,
    private speech: Speech,
    readonly out: Out,
    private times = { every: 4_000, late: 12 * 60_000 },
  ) {}

  /** Picks up what a restart interrupted. */
  resume(): void {
    for (const release of this.store.list('release')) {
      // One that was still on its way goes out again: nobody else would bring it there.
      if (release.state === 'sent') this.alone((release as Release & { told?: boolean }).told ? this.watch(release) : this.send(release));
    }
    void this.catchUp().catch((error: unknown) => console.error('blocks', error));
  }

  /** Before its database is closed. What was under way goes on once it is opened again. */
  stop(): void {
    this.over = true;
    for (const one of this.watching.values()) one.abort();
    for (const timer of this.carded.values()) clearTimeout(timer);
  }

  /** Nobody waits for it. What goes wrong is said, and takes nothing else with it. */
  private alone(work: Promise<unknown>): void {
    this.under += 1;
    void work.catch((error: unknown) => { if (!this.over) console.error('release', error); }).finally(() => { this.under -= 1; });
  }

  /** What went out before blocks were finished here, as far as nobody has written on since. */
  private async catchUp(): Promise<void> {
    const packed = packedIn(this.store.db);
    // Whatever goes out from here on is finished.
    if (packed.get('blocks')) return;
    const revisions = this.store.revisions();
    for (const { post: id, content: was } of this.store.db.query<{ post: string; content: string }, []>('SELECT post, content FROM published').all()) {
      const all = contentOf(this.store.db, id, was);
      const content = JSON.parse(all) as Published;
      const post = this.store.get('post', id);
      if (!post?.live || Object.values(content.texts).every(({ blocks }) => blocks) || hasNews(post, revisions)) continue;
      await this.ready(post);
      if (JSON.stringify(this.out.whole(id)) === all) this.out.change(id, this.composeOut(post, content.release, content.updatedAt));
    }
    packed.put('blocks', 0, true);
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
    return checkPost(post, this.read(post), this.shelf.now.grammar, this.fields(post), { origin: this.config.origin, languages: this.store.settings.languages, posts: (one) => this.store.get('post', one) ?? null });
  }

  private fields = (post: Post) => fieldsOf(this.store.get('space', post.space));

  url(post: Post, lang: string): string {
    return addressOf(post, lang, this.store.get('space', post.space), this.config.site, this.config.origin);
  }

  /** Asks elsewhere for what the post needs to be composed whole. */
  ready = (post: Post, texts: CheckedText[] = this.read(post)): Promise<void> =>
    Promise.all([this.shelf.ready(texts.map(({ node }) => forReaders(node).node)), ...texts.map(({ lang, node }) => this.speech.gather(post, lang, node).catch((error: unknown) => console.error('speech', error)))]).then(() => undefined);

  private outgoing(id: string): Post | null {
    const post = this.store.get('post', id);
    return post && this.store.kindOf(post) === 'site' ? post : null;
  }

  /**
   * What goes out is what whoever asked for it had before them, and not the
   * half of a sentence somebody else is at. Null for a note: those stay in.
   * `behind`: what they had is too old to be told, so they have to look again.
   * `still`: whether it is wanted yet, once everything for it is there.
   */
  async publish(id: string, by: string, seen: Sighting = {}, still: (post: Post) => boolean = () => true): Promise<{ release: string } | { issues: Issue[] } | { behind: true } | null> {
    const turn = this.asked += 1;
    const now = this.outgoing(id);
    if (!now) return null;
    const looked = seen.fields ? { ...now, ...Object.fromEntries(Object.entries(seen.fields).filter(([key]) => isField('post', key))) }
      : seen.sync !== undefined ? this.store.then('post', id, seen.sync) : now;
    if (!looked) return null;
    // What was read can supply the words, but a move gives them their place and address.
    const post = { ...looked, id: now.id, space: now.space, slug: looked.space === now.space ? looked.slug : now.slug };
    const texts = this.read(post, seen);
    if (texts.some(({ gone }) => gone)) return { behind: true };
    await this.ready(post, texts);
    // While others were asked it may have moved, or the caller's permission may have changed.
    const here = this.outgoing(id);
    if (!here || !still(here)) return null;
    if (here.space !== post.space) return { behind: true };
    // What was asked for after this and is done already has the last word. Null when that was to take it back.
    if ((this.done.get(id) ?? 0) > turn) return here.live && { release: here.live.release };
    const issues = checkPost(post, texts, this.shelf.now.grammar, this.fields(post)).filter((issue) => issue.level === 'stop');
    if (issues.length) return { issues };
    const before = isListed(now);
    const stood = this.addresses(id);
    const asker = this.store.get('post', id)!.asked?.by;
    this.done.set(id, turn);
    const { release, url } = this.record(post, texts, by);
    this.begin(release, { post: id, space: post.space, kind: 'publish', by, url, before, ...(asker && asker !== by ? { asker } : {}) });
    if (this.addresses(id) !== stood) this.tell(this.out.leadingTo(id));
    this.speech.followUp(post, by, () => { void this.sound(id); });
    return { release };
  }

  /** A post brought in from elsewhere that readers already have: nothing to send. */
  async adopt(id: string, by: string, still: (post: Post) => boolean = () => true): Promise<boolean> {
    const before = this.store.get('post', id);
    if (before) await this.ready(before);
    const post = this.store.get('post', id);
    if (!post || !still(post) || post.space !== before?.space || post.live || !post.slug || !post.publishedAt || this.store.kindOf(post) !== 'site') return false;
    const { release, url } = this.record(post, this.read(post), by);
    this.store.add('release', release, { post: id, space: post.space, kind: 'publish', by, url, state: 'live', error: null, liveAt: post.publishedAt });
    this.store.backdate(id, post.publishedAt);
    return true;
  }

  /** A post as the site gets it. */
  compose(post: Post, release: string, now = new Date().toISOString(), texts: CheckedText[] = this.read(post)): Published {
    const written = texts.filter((text) => text.lang === post.lang || !isBlank(text));
    const tags = this.store.list('tag');
    const looks = looksIn(this.store.db);
    const absolute = (address: string) => (address.startsWith('/') ? new URL(address, this.config.origin).href : address);
    const words = Object.fromEntries(written.map(({ lang, node, opening }) => [lang, this.composeText(post, lang, node, opening)]));
    return {
      release,
      id: post.id,
      slug: post.slug,
      visibility: post.visibility,
      access: accessOf(post, words),
      featured: post.featured,
      tags: post.tags.flatMap((tag) => tags.filter((known) => known.id === tag)).map((tag) => ({ slug: tag.slug, name: tag.name, names: perLanguage(tag, 'name') })),
      authors: authorsOf(post, this.store.settings).map((author) => ({ name: author.name, url: author.url, avatar: absolute(authorLook(author, looks)), bio: author.bio })),
      credits: post.credits,
      shareImage: post.shareImage,
      shareImageAlt: post.shareImageAlt,
      shareImageCaption: plainOf(piecesOf(post.shareImageCaption)),
      shareImageCaptionHtml: htmlOf(piecesOf(post.shareImageCaption)),
      shareImageBy: post.shareImageBy,
      ...(typeof post.cardOver === 'boolean' ? { cardOver: post.cardOver } : {}),
      canonical: firstOf(post.canonical, this.url(post, post.lang)),
      noindex: post.noindex,
      comments: post.comments,
      fields: fieldsFor(post, this.fields(post)),
      publishedAt: post.publishedAt ?? now,
      updatedAt: now,
      lang: post.lang,
      titles: Object.fromEntries(langsOf(post).map((lang) => [lang, inLang(post, 'title', lang)]).filter(([lang, title]) => title || lang === post.lang)),
      texts: words,
    };
  }

  private composeText(post: Post, lang: string, node: CheckedText['node'], opening: string): PublishedText {
    const main = lang === post.lang;
    const seen = forReaders(node).node;
    const free = freePart(seen);
    // A reading is of all of it, so it goes to those who may read that.
    const all = withAudio<Words>({ ...this.shelf.finish(seen, lang, post.numbering), markdown: this.texts.toMarkdown(seen) }, this.speech.audio(post, lang, node), lang, this.speech.choice.player === 'start');
    return {
      title: (main ? post.title : post[`title:${lang}`]) ?? '',
      excerpt: (main ? post.excerpt : post[`excerpt:${lang}`]) ?? '',
      seo: said(post, lang, opening),
      ...(free ? { ...this.shelf.finish(free, lang, post.numbering, seen), markdown: this.texts.toMarkdown(free) } : all),
      words: this.texts.words(node),
      url: this.url(post, lang),
      ...(free ? { paid: all } : {}),
    };
  }

  /** The same without what is kept back: in such a language readers have what they had, where the post is now. */
  private composeOut(post: Post, release: string, now?: string, texts: CheckedText[] = this.read(post)): Published {
    const goes = (lang: string) => !isKeptBack(post, lang);
    if (langsOf(post).every(goes)) return this.compose(post, release, now, texts);
    const was = this.out.whole(post.id);
    const next = this.compose({ ...post, langs: post.langs.filter(goes) }, release, now, texts.filter(({ lang }) => goes(lang)));
    const had = (lang: string): PublishedText | undefined => (goes(lang) ? next.texts[lang] : was?.texts[lang] && { ...was.texts[lang], url: this.url(post, lang) });
    const called = (lang: string) => (goes(lang) ? next.titles : was?.texts[lang] ? was.titles : {})[lang];
    const both = <T>(one: (lang: string) => T | undefined) => Object.fromEntries(langsOf(post).flatMap((lang) => { const it = one(lang); return it === undefined ? [] : [[lang, it] as const]; }));
    const words = both(had);
    return { ...next, titles: both(called), texts: words, access: accessOf(post, words) };
  }

  /** What of the post is noted as being out. In a language that is kept back that is what was noted before. */
  private noted(post: Post, content: Published): { fields: Partial<PostFields>; bodies: Record<string, number> } {
    const fields: Record<string, unknown> = outward(post);
    const bodies = this.store.newest(post.id);
    const { live } = this.store.get('post', post.id)!;
    for (const lang of post.langs.filter((one) => isKeptBack(post, one))) {
      const stays = lang in content.texts;
      for (const key of BY_LANGUAGE.map((name) => `${name}:${lang}`)) {
        delete fields[key];
        if (stays && live && key in live.fields) fields[key] = (live.fields as Record<string, unknown>)[key];
      }
      const body = bodyId(post, lang);
      delete bodies[body];
      if (stays && live?.bodies[body] !== undefined) bodies[body] = live.bodies[body];
    }
    return { fields: { ...fields, langs: post.langs.filter((lang) => !isKeptBack(post, lang) || lang in content.texts) }, bodies };
  }

  /** Puts by what readers get from now on. */
  private record(post: Post, texts: Read[], by: string): { release: string; url: string | null } {
    const { id } = post;
    const now = new Date().toISOString();
    const release = newId();
    const content = this.composeOut(post, release, now, texts);
    const { publishedAt } = content;
    const out = { ...post, publishedAt };
    const url = content.texts[post.lang]!.url;
    this.out.put(post.space, content);
    const { fields, bodies } = this.noted(out, content);
    for (const { lang, rev } of texts) if (!isKeptBack(post, lang) && bodies[bodyId(post, lang)]) bodies[bodyId(post, lang)] = rev;
    this.store.set('post', id, {
      // Should it ever be a draft again, it is one like any other.
      status: 'published', stage: 'writing', deferred: '', ...(this.store.get('post', id)!.publishedAt ? {} : { publishedAt }), asked: null, due: null, live: { release, at: now, url, fields, bodies },
    }, by);
    return { release, url };
  }

  /** Posts that are out and would look different by the blocks, or the one, as defined now. */
  private outdated(only?: string): { row: { post: string; space: string }; content: Published }[] {
    return this.store.db.query<{ post: string; space: string; content: string }, []>('SELECT post, space, content FROM published').all().flatMap(({ content: kept, ...row }) => {
      const was = contentOf(this.store.db, row.post, kept);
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
      for (const { row, content } of all) this.out.change(row.post, content);
    })();
    this.tell(all.map(({ row, content }) => ({ ...row, slug: content.slug })));
    return all.map(({ row }) => row.post);
  }

  /** Where readers find a post, in all its languages. */
  private addresses(id: string): string {
    const out = this.out.get(id);
    return out ? Object.entries(out.texts).map(([lang, { url }]) => `${lang} ${url}`).sort().join('\n') : '';
  }

  /** Their sites hear that these look different, though nobody published them again. */
  private tell(all: { post: string; space: string; slug: string }[], event = 'blocks'): void {
    for (const space of new Set(all.map((one) => one.space))) {
      const posts = all.filter((one) => one.space === space).map(({ post, slug }) => ({ id: post, slug }));
      this.alone(this.outlets.send(space, posts.map(({ id }) => id), `Bring ${posts.length} posts up to date`).then((trouble) => { if (trouble) console.error('outlet', trouble); return this.call(space, { event, posts }); }));
    }
  }

  /** A site hears that its shared links show other pictures, once whoever changes them has come to an end: each time may be a build. */
  recarded(space: string): void {
    clearTimeout(this.carded.get(space));
    this.carded.set(space, setTimeout(() => {
      this.carded.delete(space);
      this.tell(this.out.in(space).map(({ id, slug }) => ({ post: id, space, slug })), 'cards');
    }, this.times.every * 5));
  }

  /** Sites hear that these tags look different. What goes out as files has only their names in it. */
  pictured(tags: string[]): void {
    const slugs = new Set(tags.map((id) => this.store.get('tag', id)?.slug));
    for (const { id: space, kind } of this.store.list('space')) {
      const posts = kind === 'site' ? this.out.in(space).filter((post) => post.tags.some(({ slug }) => slugs.has(slug))).map(({ id, slug }) => ({ id, slug })) : [];
      if (posts.length) this.alone(this.call(space, { event: 'tags', posts }).then((trouble) => { if (trouble) console.error('tags', trouble); }));
    }
  }

  /** A post as readers have it, whatever was written since. */
  private asOut(post: Post): { post: Post; texts: Read[] } | null {
    if (!post.live) return null;
    const out = { ...post, ...post.live.fields } as Post;
    const texts = this.read(out, { revisions: post.live.bodies });
    // One that is kept back may be out as it stood long ago. It stays as it is.
    return texts.some(({ gone, lang }) => gone && !isKeptBack(post, lang)) ? null : { post: out, texts: texts.filter(({ gone }) => !gone) };
  }

  /** What readers have to hear, beside what there is: `same`, `other` or `none`. Null while the text here is not theirs. */
  heard(post: Post, lang: string): 'none' | 'same' | 'other' | null {
    const row = post.live && this.store.db.query<{ content: string }, [string]>('SELECT content FROM published WHERE post = ?').get(post.id);
    const text = row ? (JSON.parse(contentOf(this.store.db, post.id, row.content)) as Published).texts[lang] : null;
    const body = bodyId(post, lang);
    if (!text || this.store.revOf(body) !== (post.live!.bodies[body] ?? 0) || inLang(post, 'title', lang) !== text.title) return null;
    const now = this.speech.audio(post, lang, this.texts.read(this.store.doc(body)));
    return !now ? 'none' : now.url === (text.paid ?? text).audio?.url ? 'same' : 'other';
  }

  /** Gives readers of what is out the reading there is by now. The words stay as they went out. */
  async sound(id: string): Promise<boolean> {
    const before = this.outgoing(id);
    const out = before && this.asOut(before);
    if (!out) return false;
    await this.ready(out.post, out.texts);
    const row = this.store.db.query<{ space: string; content: string }, [string]>('SELECT space, content FROM published WHERE post = ?').get(id);
    if (!row) return false;
    const was = contentOf(this.store.db, id, row.content);
    const content = JSON.parse(was) as Published;
    // Something else went out while this was put together, and it takes its own.
    if (content.release !== before!.live!.release) return false;
    const shown = this.speech.choice.player === 'start';
    const next = { ...content, texts: Object.fromEntries(Object.entries(content.texts).map(([lang, text]) => {
      const node = out.texts.find((one) => one.lang === lang)?.node;
      const sounding = <One extends Words>(words: One): One => withAudio(words, this.speech.audio(out.post, lang, node!), lang, shown);
      return [lang, !node ? text : text.paid ? { ...text, paid: sounding(text.paid) } : sounding(text)];
    })) };
    if (JSON.stringify(next) === was) return false;
    this.out.change(id, next);
    const trouble = await this.outlets.send(row.space, [id], `Read out: ${out.post.title || out.post.slug}`) ?? await this.call(row.space, { event: 'speech', posts: [{ id, slug: content.slug }] });
    if (trouble) console.error('speech', trouble);
    return true;
  }

  unpublish(id: string, by: string): { release: string } | null {
    this.done.set(id, this.asked += 1);
    const post = this.store.get('post', id);
    if (!post?.live) return null;
    const release = newId();
    this.keepTaken(post);
    this.out.drop(id);
    this.store.set('post', id, { status: 'draft', live: null, asked: null, due: null }, by);
    this.begin(release, { post: id, space: post.space, kind: 'unpublish', by, url: post.live.url, before: isListed(post) });
    this.tell(this.out.leadingTo(id));
    return { release };
  }

  private keepTaken({ id, space, live }: Post): void {
    const content = this.out.whole(id);
    const { db } = this.store;
    db.transaction(() => {
      db.query('DELETE FROM taken WHERE at < ?').run(new Date(Date.now() - TAKEN_MS).toISOString());
      db.query('DELETE FROM taken_pieces WHERE post NOT IN (SELECT post FROM taken)').run();
      if (content) db.query('INSERT OR REPLACE INTO taken (post, space, content, live, at) VALUES (?, ?, ?, ?, ?)').run(id, space, inPieces(db, id, JSON.stringify(content), 'taken_pieces'), JSON.stringify(live), new Date().toISOString());
    })();
  }

  /** Taking it down is taken back: readers get what they had, and nothing that was written since. Null when that cannot be. */
  putBack(id: string, by: string): { release: string } | null {
    const post = this.outgoing(id);
    const { db } = this.store;
    const kept = db.query<{ space: string; content: string; live: string }, [string]>('SELECT space, content, live FROM taken WHERE post = ?').get(id);
    if (!post || post.live || !kept || kept.space !== post.space) return null;
    const was = JSON.parse(contentOf(db, id, kept.content, 'taken_pieces')) as Published;
    // Another has its address by now, or it has another itself.
    if (was.slug !== post.slug || ![null, id].includes(this.out.whose(was.slug, post.space))) return null;
    this.done.set(id, this.asked += 1);
    const release = newId();
    this.out.put(post.space, { ...was, release });
    for (const table of ['taken', 'taken_pieces']) db.query(`DELETE FROM ${table} WHERE post = ?`).run(id);
    const live = { ...JSON.parse(kept.live) as NonNullable<Post['live']>, release };
    this.store.set('post', id, { status: 'published', stage: 'writing', deferred: '', asked: null, due: null, live }, by);
    this.begin(release, { post: id, space: post.space, kind: 'publish', by, url: live.url, before: false });
    this.tell(this.out.leadingTo(id));
    return { release };
  }

  /** The same release once more, after a failure on the other side. */
  retry(id: string): boolean {
    const release = this.store.get('release', id);
    if (!release || release.state === 'live' || release.state === 'replaced') return false;
    this.store.set('release', id, { state: 'sent', error: null, told: false, sentAt: new Date().toISOString() });
    this.alone(this.send(this.store.get('release', id)!));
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

  private begin(id: string, fields: Pick<Release, 'post' | 'space' | 'kind' | 'by' | 'url' | 'before' | 'asker'>): void {
    let { before } = fields;
    for (const earlier of this.store.by('release', 'post', fields.post)) {
      if (earlier.state === 'live' || earlier.state === 'replaced') continue;
      // That one never got there, so readers have what they had before it.
      if (earlier.before !== undefined) before = earlier.before;
      this.settle(earlier.id, 'replaced', null);
    }
    const quiet = !this.sites.hears(fields.space ?? MAIN);
    this.store.add('release', id, { ...fields, before, ...(quiet ? { quiet } : {}), state: 'sent', error: null, liveAt: null, sentAt: new Date().toISOString() });
    this.alone(this.send(this.store.get('release', id)!));
  }

  private settle(id: string, state: ReleaseState, error: string | null): void {
    this.watching.get(id)?.abort();
    this.watching.delete(id);
    this.store.set('release', id, { state, error, ...(state === 'live' ? { liveAt: new Date().toISOString() } : {}) });
    const release = this.store.get('release', id)!;
    if (state === 'live') this.onLive(release);
    if (state !== 'replaced') this.onSettled(release);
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
    const trouble = await this.outlets.send(site, [release.post], `${release.kind === 'publish' ? 'Publish' : 'Unpublish'}: ${name}`, true) ?? await this.call(site, { event: release.kind, release: release.id, post: { id: release.post, slug: post?.slug ?? '', url: release.url } });
    // Another took its place while the site was told, and says how it goes from here.
    if (this.store.get('release', release.id)?.state === 'replaced') return;
    if (trouble) this.settle(release.id, 'failed', trouble);
    else {
      this.store.set('release', release.id, { told: true });
      await this.watch(release);
    }
  }

  private async isThere(release: Release, signal: AbortSignal): Promise<boolean> {
    if (!release.url) return false;
    const url = new URL(release.url);
    // Past any cache between here and the page.
    url.searchParams.set('inkstone', release.id);
    try {
      const own = url.origin === this.config.origin && url.pathname.startsWith('/read/') ? this.atHome : null;
      const init = { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) };
      const response = own ? await own(new Request(url, init)) : (await askSite(url.href, this.sites.key(this.siteOf(release)), init)).response;
      // Cloudflare's own "not found", when a Worker could not be reached, says nothing of the page.
      if (release.kind === 'unpublish') return response.status === 410 || (response.status === 404 && !(await response.text()).startsWith('error code: '));
      return response.ok && (await response.text()).includes(release.id);
    } catch {
      return false;
    }
  }

  private async watch(release: Release): Promise<void> {
    if (this.over) return;
    const stop = new AbortController();
    this.watching.get(release.id)?.abort();
    this.watching.set(release.id, stop);
    const until = Date.parse((release as Release & { sentAt?: string }).sentAt ?? release.createdAt) + this.times.late;
    const began = Date.now();
    let wait = this.times.every / 8;
    while (!stop.signal.aborted) {
      if (await this.isThere(release, stop.signal)) {
        if (!stop.signal.aborted) this.settle(release.id, 'live', null);
        return;
      }
      if (Date.now() > until) {
        if (!stop.signal.aborted) this.settle(release.id, 'late', release.quiet ? 'The page has not changed yet, and no deploy hook is set' : 'The page has not changed yet');
        return;
      }
      await new Promise((resolve) => { setTimeout(resolve, wait); });
      // Less and less often: a site that takes long is asked some 40 times, and at Cloudflare one may have no more than 50.
      wait = Math.max(Math.min(this.times.every, wait * 2), (Date.now() - began) / 8);
    }
  }

  /** The latest first, or in the order they were put in, each right before what lies under it. */
  published(space = MAIN): Published[] {
    return this.listed(space).map((post) => ({ ...post, ...this.whole(post.id, space)!, ...('under' in post ? { under: post.under } : {}) }));
  }
  /** The same without their words. */
  listed(space = MAIN): Published[] {
    const all = this.out.in(space)
      .map((post) => this.withFormer(space, post))
      .sort((a, b) => (a.publishedAt === b.publishedAt ? 0 : b.publishedAt.localeCompare(a.publishedAt)));
    const kept = this.store.get('space', space);
    if (!kept || !isByHand(kept)) return all;
    const out = new Map(all.map((post) => [post.id, post]));
    const beside = Map.groupBy(this.store.list('post').filter((post) => post.space === space).sort(byPlace), ({ under }) => under);
    // What is not out is passed over, and what lies under it moves up to what is.
    const lay = (under: string, shown: string): Published[] => (beside.get(under) ?? []).flatMap(({ id }) => {
      const post = out.get(id);
      return [...(post ? [{ ...post, under: shown }] : []), ...lay(id, post ? id : shown)];
    });
    return lay('', '');
  }

  private withFormer(space: string, post: Published): Published {
    return { ...post, former: this.out.former(space, post) };
  }
  whole(id: string, space: string): Published | null {
    const post = this.out.whole(id);
    return post && this.withFormer(space, post);
  }

  /** By its id or its address, or one that it had: whoever asks sees by its `slug` that it has moved. */
  publishedAs(name: string, space = MAIN): Published | null {
    const id = this.out.whose(name, space);
    return id === null ? null : this.whole(id, space);
  }
}

function perLanguage(record: Post | Tag, field: string): Record<string, string> {
  return Object.fromEntries(Object.entries(record).flatMap(([key, value]) =>
    (key.startsWith(`${field}:`) && typeof value === 'string' && value ? [[key.slice(field.length + 1), value]] : [])));
}
