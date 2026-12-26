// Notes handed out by a link. Whoever has it can read the note as it stands,
// and, where the owner lets them, say something in the margin under a name they
// give. Nobody checks that name, so it is only ever shown as a guest's.

import { createHmac } from 'node:crypto';

import { ID, byPlace, isByHand, type Post, type Remark, type Shared, type ShareHow, type Space } from '../shared/model.ts';
import type { GuestNote, GuestRemark } from '../shared/protocol.ts';
import { findPlace, findWords, makePlace, type Quoted, type Range } from '../../../text/src/places.ts';
import { readPostLink } from '../shared/text/posts.ts';
import { hash, secret } from './auth.ts';
import type { Database } from './db.ts';
import { Kept } from './held.ts';
import type { Links } from './links.ts';
import { markOf } from './ready.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

const COOKIE = 'inkstone_guest';
/** What says that a link's code was put in here. One for each link. */
const opened = (key: string) => `inkstone_code_${hash(key).slice(0, 12)}`;
/** Without the letters and figures that are taken for one another. */
const LETTERS = '23456789abcdefghjkmnpqrstuvwxyz';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(64))].filter((one) => one < 8 * LETTERS.length).slice(0, 6).map((one) => LETTERS[one % LETTERS.length]).join('');
const YEAR_S = 365 * 24 * 60 * 60;
const LONGEST = 2000;
const LONGEST_NAME = 40;
const MOST_ON_NOTE = 300;
const MINUTE = 60_000;
/** So many in so long, by one guest and on one note. */
const PACE = { guest: [10, MINUTE], note: [120, 60 * MINUTE], code: [20, MINUTE] } as const;

export interface Guest { id: string; name: string }
/** What a link leads to: every page, the first one first. `turn`: another word when it is not what it was. */
interface Lot { shared: Shared; all: Map<string, Post>; space: Space | null; pages: GuestNote['pages']; turn: string }
/** One of them. */
export interface Lent extends Lot { post: Post }
export type Trouble = 'gone' | 'closed' | 'name' | 'text' | 'place' | 'pace' | 'full' | 'theirs' | 'code';
type Said = { name?: unknown; id?: unknown; text?: unknown; parent?: unknown; at?: { from?: unknown; to?: unknown } | null; quote?: unknown };
const tidy = (value: unknown) => String(value ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();

export class Guests {
  constructor(private db: Database, private store: Store, private texts: Texts, private links: Links, private origin: string) {}

  private get secure() { return this.origin.startsWith('https:'); }

  // --- The link, which is the owner's ----------------------------------------------

  /** Opens a note, or a whole space, to whoever has its link, or shuts it. Opened again it has another. */
  share(model: 'post' | 'space', id: string, open: boolean, { remarks, under, code }: ShareHow, by: string): Shared | null | undefined {
    const place = this.store.get(model, id);
    if (!place) return undefined;
    const now = place.shared ?? null;
    const asks = open && (code ?? Boolean(now?.code)) ? { code: now?.code ?? newCode() } : {};
    const next = open ? { key: now?.key ?? secret().slice(0, 20), at: now?.at ?? new Date().toISOString(), remarks: remarks ?? now?.remarks ?? true, under: under ?? now?.under ?? false, ...asks } : null;
    if (JSON.stringify(next) !== JSON.stringify(now)) this.store.set(model, id, { shared: next }, by);
    return next;
  }

  /** `page`: one under it, where those come along. One that is moved away is out of reach at once. */
  lent(key: string, page = ''): Lent | null {
    const lot = this.lot(key);
    const post = page ? lot?.all.get(page) : lot?.all.values().next().value;
    return lot && post ? { ...lot, post } : null;
  }

  private keys = new Kept<Map<string, Post | Space>>(1);
  private near = new Kept<Map<string, Post[]>>(1);
  private lots = new Kept<Lot>(64);
  private lot(key: string): Lot | null {
    const turn = String(this.store.changed('post', 'space'));
    const first = this.keys.of('', turn, () => {
      const [posts, spaces] = [this.store.list('post').filter(({ archivedAt }) => !archivedAt), this.store.list('space').filter(isByHand)];
      // What goes by date has nothing under it, and no first page.
      return new Map([...posts, ...spaces].toReversed().flatMap((one) => (one.shared ? [[one.shared.key, one] as const] : [])));
    }).get(key);
    return first?.shared ? this.lots.of(key, turn, () => this.gather(first, first.shared!)) : null;
  }
  private gather(first: Post | Space, shared: Shared): Lot {
    const near = (space: string, under = '') => (this.near.of('', String(this.store.changed('post', 'space')), () => {
      // How to write in a space is said to agents, and whoever shares a book or a space does not think of it. Its own link leads there.
      const toAgents = new Set(this.store.list('space').map(({ conventions }) => conventions));
      return Map.groupBy(this.store.list('post').filter(({ id, archivedAt, keptAs }) => !archivedAt && !keptAs && !toAgents.has(id)), ({ space: at, under: over }) => `${at} ${over}`);
    }).get(`${space} ${under}`) ?? []).toSorted(byPlace);
    const down = (post: Post): Post[] => [post, ...near(post.space, post.id).flatMap(down)];
    const space = 'slug' in first ? null : first;
    const all = new Map(('slug' in first ? shared.under ? down(first) : [first] : near(first.id).flatMap(down)).map((post) => [post.id, post]));
    const pages = all.size > 1 ? Array.from(all.values(), ({ id, title, lang, under }) => ({ id, title, lang, under: all.has(under) ? under : '' })) : [];
    return { shared, all, space, pages, turn: markOf(JSON.stringify([shared, space?.name, pages])) };
  }

  /** What a browser shows that was told the code. Whoever has the link knows its key, so it is signed: else they could make one for every code there is. */
  private proofOf = (key: string, code: string) => createHmac('sha256', this.db.query<{ key: string }, []>('SELECT key FROM link_key').get()!.key).update(`${key} ${code}`).digest('hex');

  /** Whether a link asks nothing, or was told its code here before. Another code since then is asked for again. */
  opens({ key, code }: Shared, request: Request): boolean {
    if (!code) return true;
    return request.headers.get('cookie')?.split(/;\s*/u).includes(`${opened(key)}=${this.proofOf(key, code)}`) ?? false;
  }

  /** The cookie for the right code. So many wrong ones in a minute, and nobody new gets in until it is over. */
  tryCode({ key, code = '' }: Shared, said: unknown): string | Trouble {
    if (this.tried(`code ${key}`, PACE.code) >= PACE.code[0]) return 'pace';
    if (hash(String(said ?? '').replace(/\s+/gu, '').toLowerCase()) !== hash(code)) {
      this.slow(`code ${key}`, PACE.code);
      return 'code';
    }
    return `${opened(key)}=${this.proofOf(key, code)}; Path=/api/note; HttpOnly; SameSite=Lax; Max-Age=${YEAR_S}${this.secure ? '; Secure' : ''}`;
  }

  // --- Who it is --------------------------------------------------------------------

  guestOf(request: Request): Guest | null {
    const token = request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`, 'u'))?.[1];
    return token ? this.db.query<Guest, [string]>('SELECT id, name FROM guests WHERE hash = ?').get(hash(token)) : null;
  }

  private welcome(name: string): { guest: Guest; cookie: string } {
    const token = secret();
    const guest = { id: crypto.randomUUID(), name };
    this.db.query('INSERT INTO guests (id, name, hash, created_at) VALUES (?, ?, ?, ?)').run(guest.id, name, hash(token), new Date().toISOString());
    return { guest, cookie: `${COOKIE}=${token}; Path=/api/note; HttpOnly; SameSite=Lax; Max-Age=${YEAR_S}${this.secure ? '; Secure' : ''}` };
  }

  private tried = (key: string, [, span]: readonly [number, number]): number =>
    this.db.query<{ n: number }, [string, number]>('SELECT COUNT(*) AS n FROM paces WHERE what = ? AND at > ?').get(key, Date.now() - span)!.n;

  private slow(key: string, pace: readonly [number, number]): boolean {
    const [most, span] = pace;
    const now = Date.now();
    this.db.query('DELETE FROM paces WHERE expires_at <= ?').run(now);
    const recent = this.tried(key, pace);
    if (this.db.query<{ n: number }, []>('SELECT COUNT(DISTINCT what) AS n FROM paces').get()!.n > 5000) this.db.query('DELETE FROM paces').run();
    this.db.query('INSERT INTO paces (what, at, expires_at) VALUES (?, ?, ?)').run(key, now, now + span);
    // No more than it takes to say that it is too much.
    this.db.query('DELETE FROM paces WHERE rowid IN (SELECT rowid FROM paces WHERE what = ? ORDER BY at DESC, rowid DESC LIMIT -1 OFFSET ?)').run(key, most);
    return recent >= most;
  }

  // --- The note as they see it --------------------------------------------------------

  /** Only what guests began: what the owner and agents say to each other stays theirs. */
  private threads(post: Post): Remark[] {
    const here = this.store.by('remark', 'body', post.id);
    const open = new Set(here.filter((remark) => !remark.parent && remark.by === 'guest' && !remark.closed).map(({ id }) => id));
    return here.filter((remark) => open.has(remark.parent ?? remark.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** A link to a page they have too stays with them. Any other goes where all readers go, or is words only. */
  private linked(node: unknown, lent: Lent, led: Set<string>): unknown {
    if (Array.isArray(node)) return node.map((one) => this.linked(one, lent, led));
    if (typeof node !== 'object' || node === null) return node;
    const to = (href: string) => {
      const link = readPostLink(this.origin, href);
      return !link ? href : lent.all.has(link.id) ? `${this.origin}/n/${lent.shared.key}/${link.id}${link.hash}` : this.links.outside(href, '', led);
    };
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key,
      key === 'marks' && Array.isArray(value) ? value.flatMap((mark: { type: string; attrs?: { href?: unknown } }) => {
        if (mark.type !== 'link' || typeof mark.attrs?.href !== 'string') return [mark];
        const href = to(mark.attrs.href);
        return href ? [{ ...mark, attrs: { ...mark.attrs, href } }] : [];
      }) : typeof value === 'string' && key !== 'text' && key !== 'type' ? to(value) : this.linked(value, lent, led)]));
  }

  /** Another word whenever a page is not what it was. `led`: the posts that it leads to. */
  turn({ post, turn }: Lent, led: string[] = []): string {
    const { title, lang, numbering, updatedAt } = post;
    return JSON.stringify([turn, title, lang, numbering, updatedAt, this.store.revOf(post.id), this.store.changed('settings', 'block', 'remark'), led.length && this.links.changed(led)]);
  }

  /** `led`: takes the ids of the posts that its text leads to, but for those that they were given. */
  read(lent: Lent, guest: Guest | null, led = new Set<string>()): GuestNote {
    const { post, shared, space, pages } = lent;
    const doc = this.store.doc(post.id);
    const node = this.texts.read(doc);
    const place = (remark: Remark): GuestRemark['at'] => {
      if (!remark.start) return null;
      const range = findPlace(this.texts.fragment(doc), node, remark);
      return range && (range.to > range.from || !remark.quote) ? range : 'lost';
    };
    const { name, logo, logoInk, accent, font } = this.store.settings;
    // Ids tell one guest from another, and are not for the others to know.
    const names = new Map<string, string>();
    const known = (id: string) => (id === guest?.id ? 'me' : names.get(id) ?? names.set(id, `guest-${names.size + 1}`).get(id)!);
    return {
      of: { name, logo, logoInk, accent, font },
      note: { title: post.title, lang: post.lang, numbering: post.numbering, updatedAt: post.updatedAt },
      // As it reads now, with nothing in it of how it was written or what was taken out.
      text: this.linked(node.toJSON(), lent, led) as object,
      space: space?.name ?? '',
      pages,
      page: post.id,
      me: guest?.name ?? null,
      remarks: shared.remarks ? this.threads(post).map((remark): GuestRemark => ({
        id: remark.id, parent: remark.parent, at: place(remark), quote: remark.quote, text: remark.text, by: remark.by,
        guest: remark.guest && { id: known(remark.guest.id), name: remark.guest.name }, createdAt: remark.createdAt, updatedAt: remark.updatedAt,
      })) : null,
    };
  }

  /** Whether a song is in what they were given, as only those are looked up for a guest. */
  hasSong({ all, turn }: Lent, id: string, source: string | null): boolean {
    return this.played.of(JSON.stringify([turn, id, source]), String(this.store.db.turn('bodies', 'body_updates')), () => {
      // It lies in a text as it is, so only those few are read that have it somewhere.
      const near = this.db.query<{ body: string }, [string, string]>(`
        SELECT DISTINCT body FROM (SELECT body, state AS data FROM bodies UNION ALL SELECT body, data FROM body_updates)
        WHERE body IN (SELECT value FROM json_each(?)) AND instr(data, CAST(? AS BLOB)) > 0`).all(JSON.stringify([...all.keys()]), id);
      return near.some(({ body }) => {
        let found = false;
        this.texts.read(this.store.doc(body)).descendants(({ type, attrs }) => { found ||= type.name === 'music' && String(attrs.id) === id && ((attrs.source as string | null) ?? null) === source; });
        return found;
      });
    });
  }
  private played = new Kept<boolean>(256);

  private faces = new Kept<string>(256);
  /** What a link to it shows of it. */
  face({ id, title }: Post): { title: string; opening: string } {
    return { title, opening: this.faces.of(id, String(this.store.revOf(id)), () => this.texts.opening(this.texts.read(this.store.doc(id))).slice(0, 160)) };
  }

  // --- What they say -------------------------------------------------------------------

  say({ post, shared }: Lent, guest: Guest | null, said: Said): { guest: Guest; cookie: string | null } | Trouble {
    if (!shared.remarks) return 'closed';
    const text = typeof said.text === 'string' ? said.text.trim() : '';
    if (!text || text.length > LONGEST) return 'text';
    const id = String(said.id ?? '');
    if (!ID.test(id)) return 'text';
    const there = this.store.get('remark', id);
    // Sent twice.
    if (there) return guest && there.guest?.id === guest.id ? { guest, cookie: null } : 'text';

    const threads = this.threads(post);
    const parent = said.parent ? threads.find((remark) => remark.id === said.parent && !remark.parent) : null;
    if (parent === undefined) return 'gone';
    const place = parent || !said.at ? { start: '', end: '', quote: '' } : this.place(post, said.at, String(said.quote ?? ''));
    if (!place) return 'place';
    if (threads.length >= MOST_ON_NOTE) return 'full';
    const name = tidy(said.name).slice(0, LONGEST_NAME);
    if (!guest && !name) return 'name';
    if (this.slow(post.id, PACE.note) || (guest && this.slow(guest.id, PACE.guest))) return 'pace';

    const { guest: by, cookie } = guest ? { guest, cookie: null } : this.welcome(name);
    this.store.add('remark', id, { post: post.id, body: post.id, parent: parent?.id ?? null, ...place, text, edit: null, closed: null, by: 'guest', guest: by }, 'guest');
    return { guest: by, cookie };
  }

  /** The text may have moved on since they saw it. Then the words themselves tell where. */
  private place(post: Post, { from, to }: { from?: unknown; to?: unknown }, quote: string): Required<Quoted> | null {
    const doc = this.store.doc(post.id);
    const node = this.texts.read(doc);
    const reads = (range: Range) => node.textBetween(range.from, range.to, '\n').slice(0, 2000);
    const given = Number.isInteger(from) && Number.isInteger(to) && Number(from) >= 0 && Number(to) > Number(from) && Number(to) <= node.content.size ? { from: Number(from), to: Number(to) } : null;
    const range = given && reads(given) === quote ? given : findWords(node, quote);
    return range && { ...makePlace(this.texts.fragment(doc), node, range), quote: reads(range) };
  }

  private own({ post, shared }: Lent, guest: Guest | null, id: string): Remark | null {
    const remark = this.threads(post).find((entry) => entry.id === id);
    return shared.remarks && guest && remark?.guest?.id === guest.id ? remark : null;
  }

  change(lent: Lent, guest: Guest | null, id: string, value: unknown): Trouble | null {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text || text.length > LONGEST) return 'text';
    if (!this.own(lent, guest, id)) return 'theirs';
    if (this.slow(guest!.id, PACE.guest)) return 'pace';
    this.store.set('remark', id, { text }, 'guest');
    return null;
  }

  remove(lent: Lent, guest: Guest | null, id: string): Trouble | null {
    if (!this.own(lent, guest, id)) return 'theirs';
    // What others said under it is not theirs to take away.
    if (this.threads(lent.post).some((remark) => remark.parent === id && remark.guest?.id !== guest!.id)) return 'theirs';
    this.store.apply({ id: crypto.randomUUID(), model: 'remark', record: id, op: 'delete', set: {}, at: new Date().toISOString() }, 'guest');
    return null;
  }
}
