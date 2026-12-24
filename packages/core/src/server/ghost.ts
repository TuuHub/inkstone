// A site that Ghost runs gets its posts here, over the API its own editor uses.
// What was put there is remembered by a print of it, so that nothing somebody
// changed there is ever written over without a person saying so.

import { createHash, createHmac } from 'node:crypto';

import { patternOf } from '../../../import/src/feed.ts';
import type { Incoming, Shelf as Import } from '../../../import/src/shelf.ts';
import { withFootnotes } from '../../../text/src/footnotes.ts';
import { underCover } from '../shared/caption.ts';
import { linked, type Whole } from './body.ts';
import type { Database } from './db.ts';
import { IN_GHOST, type Files } from './files.ts';
import type { Published } from './release.ts';

export interface Ghost {
  host: 'ghost';
  /** Where its API answers, without a slash at the end. */
  api: string;
  /** Where readers find it. */
  web: string;
  /** An Admin API key: `id:secret`. */
  key: string;
}

/** What stands in the way, by the field to look at. */
export class GhostTrouble extends Error {
  constructor(readonly field: 'address' | 'key' | null, message: string, readonly status = 0) { super(message); }
}

// --- What it is told ----------------------------------------------------------------

export const isGhostKey = (key: string): boolean => /^[0-9a-f]{24}:[0-9a-f]{64}$/iu.test(key.trim());

const packed = (value: string | Buffer) => Buffer.from(value).toString('base64url');
/** Good for five minutes, as Ghost wants it. */
function token(key: string): string {
  const [id, secret] = key.split(':') as [string, string];
  const now = Math.floor(Date.now() / 1000);
  const said = `${packed(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: id }))}.${packed(JSON.stringify({ iat: now, exp: now + 300, aud: '/admin/' }))}`;
  return `${said}.${createHmac('sha256', Buffer.from(secret, 'hex')).update(said).digest('base64url')}`;
}

/** What Ghost calls the two kinds there are. */
type Kind = 'posts' | 'pages';
interface Entry { id: string; slug: string; title: string; url: string; status: string; updated_at: string; published_at: string | null; lexical?: string | null; mobiledoc?: string | null; html?: string | null; custom_excerpt?: string | null; feature_image?: string | null; feature_image_alt?: string | null; feature_image_caption?: string | null; featured?: boolean; canonical_url?: string | null; meta_title?: string | null; meta_description?: string | null; tags?: { name: string }[] }
type Answer = { [kind in Kind]?: Entry[] } & { site?: { title: string; url: string; version: string }; images?: { url: string }[]; errors?: { message?: string; context?: string }[] };

async function ask({ api, key }: { api: string; key?: string }, method: string, path: string, body?: object): Promise<Answer | null> {
  let response: Response;
  const form = body instanceof FormData;
  try {
    response = await fetch(`${api}/${path}`, {
      method,
      headers: { Accept: 'application/json', 'Accept-Version': 'v5.0', 'User-Agent': 'inkstone', ...(key ? { Authorization: `Ghost ${token(key)}` } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: form ? body : JSON.stringify(body) } : {}),
      // A key goes to nobody but whom it was given for.
      redirect: 'manual',
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new GhostTrouble('address', 'Ghost did not answer');
  }
  const { status } = response;
  if (status >= 300 && status < 400) {
    const at = URL.parse(response.headers.get('location') ?? '', `${api}/${path}`);
    throw new GhostTrouble('address', at ? `Ghost is at ${at.origin}${at.pathname.replace(/\/ghost\/.*$/u, '')}` : 'There is no Ghost at this address');
  }
  if (status === 404) return null;
  const said = await response.json().catch(() => null) as Answer | null;
  if (status === 401 || status === 403) throw new GhostTrouble('key', 'Ghost does not take this key', status);
  if (!response.ok) throw new GhostTrouble(null, said?.errors?.[0]?.context || said?.errors?.[0]?.message ? `Ghost says: ${said.errors[0].context || said.errors[0].message}` : `The site answered ${status}`, status);
  if (!said) throw new GhostTrouble('address', 'There is no Ghost at this address');
  return said;
}

/** Finds out what stands at an address, and whether the key opens it. Nothing is written yet. */
export async function openGhost({ address, key }: { address: string; key: string }): Promise<{ ghost: Ghost; places: { address: string; translation: string; pages: string } }> {
  const url = URL.parse(/^[a-z]+:\/\//iu.test(address) ? address.trim() : `https://${address.trim()}`);
  if (!url || !/^https?:$/u.test(url.protocol) || url.username) throw new GhostTrouble('address', 'There is no Ghost at this address');
  if (!isGhostKey(key)) throw new GhostTrouble('key', 'An Admin API key has two parts with a colon between them');
  // It may be the address of its admin, and it may live in a folder.
  const api = `${url.origin}${url.pathname.replace(/\/ghost(?:\/.*)?$/u, '').replace(/\/+$/u, '')}/ghost/api/admin`;
  const about = await ask({ api }, 'GET', 'site/');
  if (!about?.site?.url) throw new GhostTrouble('address', 'There is no Ghost at this address');
  if (Number.parseInt(about.site.version, 10) < 5) throw new GhostTrouble('address', 'Needs Ghost 5 or later');
  const web = about.site.url.replace(/\/+$/u, '');
  const ghost: Ghost = { host: 'ghost', api, web, key: key.trim() };
  const latest = await ask(ghost, 'GET', 'posts/?limit=5&filter=status:published&fields=slug,url,published_at');
  if (!latest?.posts) throw new GhostTrouble('address', 'There is no Ghost at this address');
  const found = patternOf({ posts: latest.posts.map(({ slug, url: at, published_at }) => ({ slug, address: at, publishedAt: published_at }) as Incoming) } as Import);
  const posts = found || `${web}/{slug}/`;
  return { ghost, places: { address: posts, translation: posts.replace('{slug}', '{slug}-{lang}'), pages: `${web}/{slug}/` } };
}

// --- The body -------------------------------------------------------------------------

/** What words may be made of for Ghost's editor to hold them as they are. */
const WORDS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'br', 'a', 'strong', 'b', 'em', 'i', 's', 'del', 'u', 'code', 'sup', 'sub']);
const SIZE = /(<span class="kg-file-card-filesize">)[^<]*?(\d[\d.]* [KMGT]B<)/u;
const tagsIn = (html: string) => [...html.matchAll(/<([a-z][a-z0-9-]*)/giu)].map(([, name]) => name!.toLowerCase());

/** Whether Ghost's editor makes the same of it. What it would lose something of stays whole as HTML. `sought`: the ids that links in the text lead to. */
export function isGhosts(html: string, sought: Set<string>): boolean {
  const text = html.trim();
  if ([...text.matchAll(/\sid="([^"]*)"/gu)].some(([, id]) => sought.has(id!))) return false;
  const card = text.match(/^<(?:figure|div) class="kg-card kg-([a-z]+)-card(?: ([^"]*))?"/u);
  if (card) {
    const [, kind, more = ''] = card;
    if (kind === 'gallery') return !/<p[\s>]/u.test(text) && !/<figcaption/u.test(text.replace(/<figcaption>(?:(?!<\/figcaption>)[\s\S])*<\/figcaption>\s*<\/figure>$/u, ''));
    // It writes the size anew, and says 0 of one it cannot read.
    if (kind === 'file') return SIZE.test(text);
    if (kind === 'embed') return !/kg-width-/u.test(more);
    return ['image', 'video', 'audio', 'bookmark', 'callout', 'button', 'code'].includes(kind!);
  }
  if (!tagsIn(text).every((name) => WORDS.has(name)) || /\sstyle=/u.test(text)) return false;
  // Its lists have one line in each point, and its quotes only lines.
  if (/^<blockquote/iu.test(text)) return (text.match(/<p[\s>]/gu) ?? []).length <= 1 && !/<(?:ul|ol|pre|h[1-6]|hr)\b/u.test(text) && text.lastIndexOf('<blockquote') === 0;
  return !/<li[^>]*>(?:(?!<\/?li\b)[\s\S])*<\/p>\s*<(?:p|pre|blockquote)\b/u.test(text) && !/<li[^>]*>\s*<(?!p\b)(?:pre|blockquote|h[1-6]|hr)\b/u.test(text);
}

const asCard = (html: string) => `<!--kg-card-begin: html-->\n${html.replace(/<!--\s*kg-card-(?:begin|end)[\s\S]*?-->/gu, '')}\n<!--kg-card-end: html-->`;
const CUT = '\uE012';

/** A text for Ghost: in its own editor's shapes where those say the same, and as HTML in between. */
export function ghostBody({ styles, parts, release }: Pick<Whole, 'styles' | 'parts'> & { release: string }): string {
  const whole = parts.map(({ html }) => html);
  const htmls = whole.some((html) => /\[\^[^\]<]+\]/u.test(html)) ? withFootnotes(whole.join(CUT)).split(CUT) : whole;
  const sought = new Set([...htmls.join('').matchAll(/\shref="#([^"]+)"/gu)].map(([, id]) => { try { return decodeURIComponent(id!); } catch { return id!; } }));
  const lines = htmls.map((html, index) => {
    if (!html.trim()) return '';
    // By its own name for the heading, Ghost's script would shut what the reader opens.
    if (parts[index]!.module || !isGhosts(html, sought)) return asCard(html.replaceAll('<summary class="kg-toggle-heading">', '<summary>'));
    // The still of a film is told to Ghost in a word of its own.
    return html.replace(SIZE, '$1$2').replace(/^(\s*<figure class="kg-card kg-video-card[^>]*)>([\s\S]*?\sposter="([^"]+)")/u, '$1 data-kg-custom-thumbnail="$3">$2');
  });
  const sheet = linked(styles);
  // Which version this is: Inkstone looks for it in the page, whatever the theme.
  return [sheet && asCard(sheet), ...lines, asCard(`<div hidden data-inkstone-release="${release}"></div>`)].filter(Boolean).join('\n');
}

// --- What is there ----------------------------------------------------------------------

/** Of all that somebody can change there and that is written from here. */
const printOf = (entry: Entry): string => createHash('sha1').update(JSON.stringify([
  entry.title, entry.slug, entry.lexical ?? entry.mobiledoc ?? entry.html ?? '', entry.custom_excerpt ?? '', entry.feature_image ?? '', entry.feature_image_alt ?? '', entry.feature_image_caption ?? '',
  Boolean(entry.featured), entry.canonical_url ?? '', entry.meta_title ?? '', entry.meta_description ?? '', entry.published_at, (entry.tags ?? []).map(({ name }) => name),
])).digest('hex');

interface Row { post: string; lang: string; id: string; kind: Kind; print: string; seen: string | null }
/** What a site is given at once. */
export interface Given { post: string; /** Null when readers are to have it no longer. */ out: Published | null; whole: (lang: string) => Whole }

const CHANGED = 'It was changed in Ghost. Try again to replace that with this';
const TAKEN = 'Ghost has another post at this address. Try again to replace it with this';
const FORMATS = 'formats=lexical,mobiledoc';

export class Ghosts {
  constructor(private db: Database, private files: Files, private origin: string) {}

  forget(space: string): void {
    for (const table of ['ghosted', 'ghost_pictures']) this.db.query(`DELETE FROM ${table} WHERE space = ?`).run(space);
  }

  private rows(space: string, post: string): Row[] {
    return this.db.query<Row, [string, string]>('SELECT post, lang, id, kind, print, seen FROM ghosted WHERE space = ? AND post = ?').all(space, post);
  }

  private keep(space: string, { post, lang, id, kind, print, seen }: Row): void {
    this.db.query('INSERT INTO ghosted (space, post, lang, id, kind, print, seen) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (space, post, lang) DO UPDATE SET id = excluded.id, kind = excluded.kind, print = excluded.print, seen = excluded.seen').run(space, post, lang, id, kind, print, seen);
  }

  /**
   * Brings these to what is out now. Says what went wrong, or nothing. What
   * somebody changed there stays. `asked`: whoever sent it hears that, and has
   * it replaced by sending it again.
   */
  async write(space: string, ghost: Ghost, all: Given[], asked: boolean): Promise<string | null> {
    let trouble: string | null = null;
    for (const { post, out, whole } of all) {
      const langs = out ? Object.keys(out.texts) : [];
      try {
        for (const lang of langs) await this.put(space, ghost, out!, lang, whole(lang), asked);
        for (const row of this.rows(space, post)) if (!langs.includes(row.lang) && row.print) await this.takeBack(ghost, row);
      } catch (error) {
        if (!(error instanceof GhostTrouble)) throw error;
        trouble ??= error.status === 409 ? CHANGED : error.message;
        // The others would fare no better.
        if (error.field) break;
      }
    }
    return trouble;
  }

  /** It becomes a draft there, with whatever comments it has. */
  private async takeBack(ghost: Ghost, { kind, id }: Row): Promise<void> {
    const now = (await ask(ghost, 'GET', `${kind}/${id}/?fields=id,status,updated_at`))?.[kind]?.[0];
    if (now && now.status !== 'draft') await ask(ghost, 'PUT', `${kind}/${id}/`, { [kind]: [{ status: 'draft', updated_at: now.updated_at }] });
  }

  /** What stands there for this text: what was put there, or else one that goes by its id or its address. */
  private async find(ghost: Ghost, row: Row | undefined, kind: Kind, id: string | null, slug: string): Promise<{ kind: Kind; entry: Entry } | null> {
    if (row) {
      const entry = (await ask(ghost, 'GET', `${row.kind}/${row.id}/?${FORMATS}`))?.[row.kind]?.[0];
      if (entry) return { kind: row.kind, entry };
    }
    const at = async (one: Kind, path: string) => { const entry = (await ask(ghost, 'GET', `${one}/${path}/?${FORMATS}`))?.[one]?.[0]; return entry ? { kind: one, entry } : null; };
    // A post that was brought in from there kept its id.
    return (id && /^[0-9a-f]{24}$/u.test(id) ? await at(kind, id) : null) ?? await at(kind, `slug/${encodeURIComponent(slug)}`) ?? await at(kind === 'posts' ? 'pages' : 'posts', `slug/${encodeURIComponent(slug)}`);
  }

  private async put(space: string, ghost: Ghost, out: Published, lang: string, whole: Whole, asked: boolean): Promise<void> {
    const text = out.texts[lang]!;
    const own = lang === out.lang;
    const slug = own ? out.slug : `${out.slug}-${lang}`;
    const kind: Kind = out.visibility === 'page' ? 'pages' : 'posts';
    const row = this.rows(space, out.id).find((one) => one.lang === lang);
    const there = await this.find(ghost, row, kind, own ? out.id : null, slug);
    if (there && there.kind !== kind) throw new GhostTrouble(null, 'Ghost keeps pages apart from posts: delete it there first');
    const mine = row !== undefined && row.id === there?.entry.id;
    // Deleted there: nobody but a person brings it back.
    if (!there && row?.print && !asked) throw new GhostTrouble(null, CHANGED);
    const now = there && printOf(there.entry);
    if (now && !(mine && row.print === now) && !(asked && mine && row.seen === now)) {
      if (asked) this.keep(space, { post: out.id, lang, id: there.entry.id, kind, print: mine ? row.print : '', seen: now });
      throw new GhostTrouble(null, mine && row.print ? CHANGED : TAKEN);
    }
    const { image } = text.seo;
    const cover = out.shareImage;
    // It does not let a post be of the future, and its clock may be a little behind.
    const fresh = !there && Date.now() - Date.parse(out.publishedAt) < 5 * 60_000;
    const said = {
      title: (text.title || out.titles[lang] || out.titles[out.lang] || out.slug).slice(0, 255), slug, status: 'published', ...(fresh ? {} : { published_at: out.publishedAt }),
      html: ghostBody({ ...whole, release: out.release }),
      custom_excerpt: text.excerpt.slice(0, 300) || null, featured: out.featured, canonical_url: out.canonical || null,
      feature_image: cover || null, feature_image_alt: (cover && out.shareImageAlt.slice(0, 191)) || null, feature_image_caption: (cover && underCover(out, lang)) || null,
      meta_title: text.seo.title.slice(0, 300) || null, meta_description: text.seo.description.slice(0, 500) || null, ...(image && image !== cover ? { og_image: image, twitter_image: image } : { og_image: null, twitter_image: null }),
      // Its themes and its routes know a tag with # before it, and readers do not see it.
      tags: [...out.tags.map((tag) => ({ name: (tag.names[lang] || tag.name).slice(0, 191) })), ...(own ? [] : [{ name: `#${lang}` }, { name: `#${lang}:${out.slug}`.slice(0, 191) }])],
    };
    const given = await this.withPictures(space, ghost, said);
    const answer = await ask(ghost, there ? 'PUT' : 'POST', `${kind}/${there ? `${there.entry.id}/` : ''}?source=html&${FORMATS}${there ? '&save_revision=true' : ''}`, { [kind]: [{ ...given, ...(there ? { updated_at: there.entry.updated_at } : {}) }] });
    const entry = answer?.[kind]?.[0];
    if (!entry) throw new GhostTrouble(null, 'Ghost did not answer');
    this.keep(space, { post: out.id, lang, id: entry.id, kind, print: printOf(entry), seen: null });
    // It puts a number behind one that is taken.
    if (entry.slug !== slug) throw new GhostTrouble(null, `Ghost has another post at this address, and put this one at ${entry.slug}`);
  }

  /** With its pictures in Ghost, where they come in every size and stay when this server is off. One it does not take is read from here. */
  private async withPictures<Of>(space: string, ghost: Ghost, content: Of): Promise<Of> {
    const said = JSON.stringify(content);
    const media = `${this.origin.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}/media/([a-f0-9]{32}\\.\\w+)`;
    const names = [...new Set([...said.matchAll(new RegExp(media, 'gu'))].map(([, name]) => name!))].filter((name) => IN_GHOST.test(name));
    if (!names.length) return content;
    const at = new Map(this.db.query<{ name: string; url: string }, [string]>('SELECT name, url FROM ghost_pictures WHERE space = ?').all(space).map(({ name, url }) => [name, url]));
    for (const name of names) {
      if (at.has(name)) continue;
      const file = await this.files.open(name);
      if (!file) continue;
      const called = this.files.called(name);
      const form = new FormData();
      form.set('file', new File([await new Response(await file.stream()).arrayBuffer()], called, { type: this.files.typeOf(name) }));
      form.set('ref', name);
      try {
        const url = (await ask(ghost, 'POST', 'images/upload/', form))?.images?.[0]?.url;
        if (!url) continue;
        at.set(name, url);
        this.db.query('INSERT OR REPLACE INTO ghost_pictures (space, name, url) VALUES (?, ?, ?)').run(space, name, url);
      } catch (error) {
        // Too large for it, or of a kind it does not know.
        if (!(error instanceof GhostTrouble) || error.status < 400 || error.status === 401 || error.status === 403) throw error;
      }
    }
    // The sizes there are here are of no use beside a picture that is there.
    const bare = said.replaceAll(new RegExp(`<img (?:[^<>]*? )?src=\\\\"${media}\\\\"[^<>]*>`, 'gu'), (image, name: string) => (at.has(name) ? image.replace(/ (?:srcset|sizes)=\\"(?:(?!\\")[\s\S])*\\"/gu, '') : image));
    return JSON.parse(bare.replaceAll(new RegExp(media, 'gu'), (whole, name: string) => at.get(name) ?? whole)) as Of;
  }
}
