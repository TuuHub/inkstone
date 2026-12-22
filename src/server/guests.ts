// Notes handed out by a link. Whoever has it can read the note as it stands,
// and, where the owner lets them, say something in the margin under a name they
// give. Nobody checks that name, so it is only ever shown as a guest's.

import type { Database } from 'bun:sqlite';

import { ID, type Post, type Remark, type Shared } from '../shared/model.ts';
import type { GuestNote, GuestRemark } from '../shared/protocol.ts';
import { findPlace, findWords, makePlace, type Quoted, type Range } from '../shared/text/places.ts';
import { hash, secret } from './auth.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

const COOKIE = 'inkstone_guest';
const YEAR_S = 365 * 24 * 60 * 60;
const LONGEST = 2000;
const LONGEST_NAME = 40;
const MOST_ON_NOTE = 300;
const MINUTE = 60_000;
/** So many in so long, by one guest and on one note. */
const PACE = { guest: [10, MINUTE], note: [120, 60 * MINUTE] } as const;

export interface Guest { id: string; name: string }
export type Trouble = 'gone' | 'closed' | 'name' | 'text' | 'place' | 'pace' | 'full' | 'theirs';
type Said = { name?: unknown; id?: unknown; text?: unknown; parent?: unknown; at?: { from?: unknown; to?: unknown } | null; quote?: unknown };
const tidy = (value: unknown) => String(value ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();

export class Guests {
  private paces = new Map<string, number[]>();

  constructor(private db: Database, private store: Store, private texts: Texts, private secure: boolean) {}

  // --- The link, which is the owner's ----------------------------------------------

  /** Opens a note to whoever has its link, or shuts it. Opened again it has another. */
  share(id: string, open: boolean, remarks: boolean | undefined, by: string): Shared | null | undefined {
    const post = this.store.get('post', id);
    if (!post || this.store.kindOf(post) !== 'notes') return undefined;
    const now = post.shared;
    const next = open ? { key: now?.key ?? secret().slice(0, 20), at: now?.at ?? new Date().toISOString(), remarks: remarks ?? now?.remarks ?? true } : null;
    if (JSON.stringify(next) !== JSON.stringify(now)) this.store.set('post', id, { shared: next }, by);
    return next;
  }

  note(key: string): Post | null {
    return this.store.list('post').find((post) => post.shared?.key === key && !post.archivedAt && this.store.kindOf(post) === 'notes') ?? null;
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

  private slow(key: string, [most, span]: readonly [number, number]): boolean {
    const now = Date.now();
    const recent = (this.paces.get(key) ?? []).filter((at) => now - at < span);
    if (this.paces.size > 5000) this.paces.clear();
    this.paces.set(key, [...recent, now]);
    return recent.length >= most;
  }

  // --- The note as they see it --------------------------------------------------------

  /** Only what guests began: what the owner and agents say to each other stays theirs. */
  private threads(post: Post): Remark[] {
    const here = this.store.list('remark').filter((remark) => remark.body === post.id);
    const open = new Set(here.filter((remark) => !remark.parent && remark.by === 'guest' && !remark.closed).map(({ id }) => id));
    return here.filter((remark) => open.has(remark.parent ?? remark.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  read(post: Post, guest: Guest | null): GuestNote {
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
      note: { title: post.title, lang: post.lang, updatedAt: post.updatedAt },
      // As it reads now, with nothing in it of how it was written or what was taken out.
      text: node.toJSON() as object,
      me: guest?.name ?? null,
      remarks: post.shared!.remarks ? this.threads(post).map((remark): GuestRemark => ({
        id: remark.id, parent: remark.parent, at: place(remark), quote: remark.quote, text: remark.text, by: remark.by,
        guest: remark.guest && { id: known(remark.guest.id), name: remark.guest.name }, createdAt: remark.createdAt, updatedAt: remark.updatedAt,
      })) : null,
    };
  }

  /** Whether a song is in the note, as only those are looked up for a guest. */
  hasSong(post: Post, id: string, source: string | null): boolean {
    let found = false;
    this.texts.read(this.store.doc(post.id)).descendants(({ type, attrs }) => { found ||= type.name === 'music' && String(attrs.id) === id && ((attrs.source as string | null) ?? null) === source; });
    return found;
  }

  /** What a link to it shows of it. */
  face(post: Post): { title: string; opening: string } {
    return { title: post.title, opening: this.texts.opening(this.texts.read(this.store.doc(post.id))).slice(0, 160) };
  }

  // --- What they say -------------------------------------------------------------------

  say(post: Post, guest: Guest | null, said: Said): { guest: Guest; cookie: string | null } | Trouble {
    if (!post.shared?.remarks) return 'closed';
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

  private own(post: Post, guest: Guest | null, id: string): Remark | null {
    const remark = this.threads(post).find((entry) => entry.id === id);
    return post.shared?.remarks && guest && remark?.guest?.id === guest.id ? remark : null;
  }

  change(post: Post, guest: Guest | null, id: string, value: unknown): Trouble | null {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text || text.length > LONGEST) return 'text';
    if (!this.own(post, guest, id)) return 'theirs';
    if (this.slow(guest!.id, PACE.guest)) return 'pace';
    this.store.set('remark', id, { text }, 'guest');
    return null;
  }

  remove(post: Post, guest: Guest | null, id: string): Trouble | null {
    if (!this.own(post, guest, id)) return 'theirs';
    // What others said under it is not theirs to take away.
    if (this.threads(post).some((remark) => remark.parent === id && remark.guest?.id !== guest!.id)) return 'theirs';
    this.store.apply({ id: crypto.randomUUID(), model: 'remark', record: id, op: 'delete', set: {}, at: new Date().toISOString() }, 'guest');
    return null;
  }
}
