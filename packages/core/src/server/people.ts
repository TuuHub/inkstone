// The people who write here besides the owner: how they are let in, what they
// may do, and what of the library reaches them. Levels, abilities and spaces
// are the ones agents have, so that both are given the same way.

import { createHash } from 'node:crypto';

import { isFace } from '@bunizao/blocks/face';

import { AT_ONCE, authorsOf, ID, isPerson, LENT, MAIN, NEW_SPACE, OWNER, SETTINGS, newPerson, postOfBody, type Author, type Post, type Remark, type Settings, type Tag, type Writable } from '../shared/model.ts';
import { isOp, type AgentState, type Snapshot, type SyncAction, type Thrown, type Tx } from '../shared/protocol.ts';
import { drawnAt, drawnIn, isLook, newLook } from '../shared/face/address.ts';
import { ABILITIES, LENDS, mayAt, mayIn, maySome, seesPost, seesSpace, type Lent, type Reach, type There } from '../shared/may.ts';
import { cleanEmail, isLeave, may, type Ability, type Agent, type Auth, type Leave, type Permission } from './auth.ts';
import type { Database } from './db.ts';
import { Kept } from './held.ts';
import { Mistake } from './mistake.ts';
import { packedIn } from './packed.ts';
import type { Store } from './store.ts';

/** Long enough to be read on Monday. */
export const INVITE_MINUTES = 7 * 24 * 60;

/** What somebody may do, and where. */
export interface Member {
  id: string;
  may: Permission;
  without: Ability[];
  spaces: string[] | null;
  /** What was shared with them one by one: shared/may.ts. */
  places: Record<string, Lent>;
  /** Whether they may put something to an agent that sees more than they do, and could tell them of it. */
  agents: boolean;
}
export type PersonLeave = Leave & { agents?: boolean };
export interface MemberInfo extends Member {
  /** What they said, or what the owner called them when they were invited. */
  name: string;
  email: string;
  createdAt: string;
  seenAt: string | null;
  /** Until when the link they were given is good, when it has not been used, or the page they asked on lets them in. */
  waits: number | null;
}
/** What a person may do, as it lies in the database. */
interface Leaves { id: string; name: string; may: Permission; without: string | null; spaces: string | null; places: string | null; agents: number }
interface Known extends Leaves { let_in: number; avatar: string | null; left_at: string | null }
interface Row extends Leaves { email: string; created_at: string; seen_at: string | null; waits: number | null }

const listOf = <T>(kept: string | null) => (kept === null ? null : JSON.parse(kept) as T[]);
const toMember = ({ id, may: level, without, spaces, places, agents }: Leaves): Member => ({
  id, may: level, without: listOf<Ability>(without) ?? [], spaces: listOf<string>(spaces), places: JSON.parse(places ?? '{}') as Member['places'], agents: agents === 1,
});

const COLUMNS = `id, name, email, may, without, spaces, places, agents, created_at,
  (SELECT MAX(seen_at) FROM sessions WHERE person = people.id) AS seen_at,
  COALESCE((SELECT MAX(expires_at) FROM links WHERE person = people.id AND expires_at > ?), (SELECT ${Number.MAX_SAFE_INTEGER} FROM knocks WHERE person = people.id)) AS waits`;

/** How an agent is told who said something. An agent and a guest go by what the log has for them. */
export type Voice = { by: string } | { by: 'person'; name: string; /** What they may do here themselves, which is as far as their word goes. */ may: Ability[] };

/** What each looks like, those who left too: they may still be who a post is by. */
export const looksIn = (db: Database): Record<string, string> =>
  Object.fromEntries(db.query<{ id: string; avatar: string }, []>('SELECT id, avatar FROM people WHERE avatar IS NOT NULL').all().map(({ id, avatar }) => [id, avatar]));

/** Of a post, what only those who see the space around it may change. */
const PLACED = ['space', 'under', 'order', 'archivedAt', 'deferred', 'featured', 'visibility'];

/**
 * Whether an agent may do as they ask. One that sees more than they do could
 * tell them of it, so that is for the owner to allow.
 */
const hearsOf = (member: Pick<Member, 'spaces' | 'places' | 'agents'>, agent: { spaces: string[] | null }): boolean =>
  member.spaces === null || member.agents || (agent.spaces !== null && agent.spaces.every((space) => seesSpace(member, space)));

export class People {
  constructor(private store: Store, private auth: Auth) { this.settle(); }

  /** Once, for whoever was here before a face was one address: what was shown for them, and which of the authors they are. */
  private settle(): void {
    const { db } = this.store;
    // Whoever came since has one.
    const packed = packedIn(db);
    if (packed.get('looks')) return;
    const rows = db.query<{ id: string; name: string; face?: number | null }, []>('SELECT * FROM people WHERE avatar IS NULL ORDER BY created_at').all();
    if (!rows.length) { packed.put('looks', 0, true); return; }
    let { authors } = this.store.settings;
    for (const { id, name, face } of rows) {
      const same = name ? authors.find((author) => author.name === name && !author.person) : undefined;
      this.auth.setLook(id, same?.avatar || (isFace(face) ? drawnAt(face) : newLook(this.auth.looks())));
      if (same) authors = authors.map((author) => (author === same ? { ...same, person: id } : author));
    }
    if (authors !== this.store.settings.authors) this.store.set('settings', SETTINGS, { authors }, OWNER);
    packed.put('looks', 0, true);
  }

  /** Everybody who was ever let in, in the order they came. Read once, and at the edge from one row. */
  private rows(): readonly Known[] {
    const { db } = this.store;
    return this.looks.of('', String(db.turn('people')), () => {
      const packed = packedIn(db);
      const kept = packed.get<Known[]>('people');
      if (kept) return kept.it;
      const all = db.query<Known, []>('SELECT id, name, avatar, may, without, spaces, places, agents, let_in, left_at FROM people ORDER BY created_at').all();
      packed.put('people', 0, all);
      return all;
    });
  }
  private looks = new Kept<readonly Known[]>(1);
  private row(id: string): Known | null { return this.rows().find((one) => one.id === id && one.left_at === null) ?? null; }
  /** Everybody but the owner who is still here, as far as it is about what they may do. */
  private members(): (Member & { name: string })[] {
    return this.rows().filter(({ id, left_at }) => id !== OWNER && left_at === null).map((row) => ({ ...toMember(row), name: row.name }));
  }

  /** What they may do. Null for one who is not, or no longer, let in. */
  member(id: string): Member | null {
    // The owner is there before they have said who they are.
    if (id === OWNER) return { id, may: 'publish', without: [], spaces: null, places: {}, agents: true };
    const row = this.row(id);
    return row && toMember(row);
  }

  /** Everybody but the owner. */
  all(): MemberInfo[] {
    return this.store.db.query<Row, [number, string]>(`SELECT ${COLUMNS} FROM people WHERE id <> ? AND left_at IS NULL ORDER BY created_at`).all(Date.now(), OWNER)
      .map((row) => ({ ...toMember(row), name: row.name, email: row.email === row.id ? '' : row.email, createdAt: row.created_at, seenAt: row.seen_at, waits: row.waits }));
  }

  /** What each goes by whom this one is to know of, and what they look like. Of those who left too: the log still speaks of them. */
  known(me: Member): { people: Record<string, string>; faces: Record<string, string> } {
    const { store } = this;
    const turn = String(store.db.turn('people'));
    const rows = this.rows();
    const who = me.spaces === null ? null : this.near.of(JSON.stringify([me.spaces, me.places]), `${turn}.${store.changed('place', 'space', 'remark')}`, () => this.around(me));
    const theirs = who ? rows.filter(({ id }) => id === me.id || who.has(id)) : rows;
    return {
      people: Object.fromEntries(theirs.filter(({ name }) => name).map(({ id, name }) => [id, name])),
      faces: Object.fromEntries(theirs.flatMap(({ id, avatar }) => (avatar ? [[id, avatar]] : []))),
    };
  }
  private near = new Kept<Set<string>>();

  /** Those who see something of what this one sees, and whoever said something there. */
  private around(me: Pick<Member, 'spaces' | 'places'>): Set<string> {
    const mine = this.store.list('post').filter((post) => seesPost(me, post));
    const posts = new Set(mine.map(({ id }) => id));
    const spaces = [...new Set([...this.store.list('space').map(({ id }) => id).filter((id) => seesSpace(me, id)), ...mine.map(({ space }) => space)])];
    const shares = (other: Member) => other.spaces === null || spaces.some((space) => seesSpace(other, space)) || Object.keys(other.places).some((id) => posts.has(id));
    return new Set([OWNER, ...this.members().filter(shares).map(({ id }) => id), ...mine.flatMap((post) => (seesSpace(me, post.space) ? post.madeBy ?? [] : [])), ...this.store.list('remark').filter(({ post }) => posts.has(post)).map(({ by }) => by)]);
  }

  /** Whether there is somebody who does not see everything, and so has to hear when that changes. */
  get some(): boolean { return this.members().some(({ spaces }) => spaces !== null); }

  voice(by: string, post?: Post): Voice {
    if (by === OWNER || !isPerson(by)) return { by };
    const member = this.member(by);
    return { by: 'person', name: this.called(by), may: member && post ? ABILITIES.filter((ability) => mayAt(member, ability, post)) : [] };
  }

  /** By whichever name an agent knows them: another agent, or a person. */
  called = (id: string): string => (id === OWNER || !isPerson(id) ? id : this.rows().find((one) => one.id === id)?.name ?? '');

  /** Who can say something beside a post, and so can be asked something there, as far as they have a name. The owner comes first. */
  beside = (post: Post): string[] => [OWNER, ...this.members().filter((member) => member.name && mayAt(member, 'suggest', post)).map(({ id }) => id)];

  /** The one of them that an agent means. */
  meant(name: string, post: Post): string {
    const [all, clean] = [this.beside(post), name.trim().toLowerCase()];
    const found = all.filter((id) => this.called(id).toLowerCase() === clean);
    if (found.length === 1) return found[0]!;
    if (found.length) throw new Mistake(`${found.length} people here go by "${name.trim()}". Say in the comment which of them you mean.`);
    throw new Mistake(`Nobody who works on this post goes by "${name.trim()}". There is ${all.map((id) => this.called(id)).join(', ')}.`);
  }

  /** Whether an agent does what this one puts to it: the owner, and whoever may write in that place themselves. */
  asks(by: string, post: Post, agent: Pick<Agent, 'spaces'>): boolean {
    const member = isPerson(by) ? this.member(by) : null;
    return member !== null && mayAt(member, 'write', post) && hearsOf(member, agent);
  }

  private fits(leave: PersonLeave, empty = false): boolean {
    return isLeave(leave, empty) && ['undefined', 'boolean'].includes(typeof leave.agents) && (leave.spaces ?? []).every((space) => this.store.get('space', space));
  }

  /** Makes a place for somebody. They fill in the rest themselves, with the link that `linkFor` gives. */
  invite(email: string, { may: level = 'write', without = [], spaces = null }: Leave): { id: string } | { wrong: 'email' | 'taken' | 'leave' } {
    const address = cleanEmail(email);
    if (!address) return { wrong: 'email' };
    if (this.store.db.query('SELECT 1 FROM people WHERE email = ?').get(address)) return { wrong: 'taken' };
    if (!this.fits({ may: level, without, spaces })) return { wrong: 'leave' };
    return { id: this.add('', address, { may: level, without, spaces }) };
  }

  /**
   * Shares one space or one post with somebody, by their id, or by an email or
   * just a name. `isNew`: they were not here before, and need a link.
   */
  share(place: string, who: string, level: Permission): { id: string; isNew: boolean } | { wrong: 'who' | 'place' | 'leave' } {
    if (!this.isPlace(place)) return { wrong: 'place' };
    if (!LENDS.includes(level)) return { wrong: 'leave' };
    const address = cleanEmail(who);
    const known = who === OWNER ? null : isPerson(who) ? who : address && this.store.db.query<{ id: string }, [string]>('SELECT id FROM people WHERE email = ? AND left_at IS NULL').get(address)?.id;
    if (known) return known !== OWNER && this.lend(known, place, level) ? { id: known, isNew: false } : { wrong: 'who' };
    const name = who.replace(/\s+/gu, ' ').trim().slice(0, 80);
    if (!name || isPerson(name) || (!address && name.includes('@'))) return { wrong: 'who' };
    const id = this.add(address ? '' : name, address, { may: 'read', without: [], spaces: [] });
    this.lend(id, place, level);
    return { id, isNew: true };
  }

  /** Somebody who came by the link to a place, or asked there and was told yes. They have said who they are. */
  letIn(place: string, { name, avatar }: { name: string; avatar: unknown }, level: Permission, link = false): string {
    const id = this.add(name, '', { may: 'read', without: [], spaces: [] });
    this.store.db.query('UPDATE people SET met = 1 WHERE id = ?').run(id);
    // A picture of their own can wait until they are in.
    this.auth.setLook(id, isLook(avatar) && drawnIn(avatar) !== null ? avatar : newLook());
    this.lend(id, place, level, link);
    return id;
  }

  private isPlace = (id: string): boolean => ID.test(id) && Boolean(this.store.get('space', id) ?? this.store.get('post', id));

  /** Shares a place with somebody who is here, or takes it back. False when they, or it, are not. */
  lend(id: string, place: string, level: Permission | null, link = false): boolean {
    const known = id === OWNER ? null : this.member(id);
    if (!known || (level && !(LENDS.includes(level) && this.isPlace(place)))) return false;
    const { [place]: before, ...others } = known.places;
    if (!level && !before) return false;
    // Those that are gone meanwhile are not kept. One in the trash may come back.
    const kept = Object.fromEntries(Object.entries(others).filter(([other]) => this.isPlace(other) || this.store.wasIn(other) !== null));
    const next = level ? { ...kept, [place]: { may: level, since: before?.since ?? new Date().toISOString(), ...(before?.link || (link && !before) ? { link: true as const } : {}) } } : kept;
    this.store.db.query('UPDATE people SET places = ?, let_in = CASE WHEN ? THEN ? ELSE let_in END WHERE id = ?').run(JSON.stringify(next), before && level ? 0 : 1, this.store.last(), id);
    return true;
  }

  /** What somebody who was invited to one thing alone is to read at the door. */
  invited({ spaces, places }: Member): { kind: 'post' | 'space'; name: string } | null {
    const [only, ...more] = Object.keys(places).filter(this.isPlace);
    if (!only || more.length || spaces?.length !== 0) return null;
    const post = this.store.get('post', only);
    return post ? { kind: 'post', name: post.title.trim() } : { kind: 'space', name: this.store.get('space', only)!.name };
  }

  private add(name: string, address: string, { may: level, without, spaces }: Omit<Required<Leave>, 'asks'>): string {
    const id = newPerson();
    this.store.db.query('INSERT INTO people (id, name, email, created_at, may, without, spaces, let_in, avatar, met) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)')
      .run(id, name, address || id, new Date().toISOString(), level, without.length ? JSON.stringify(without) : null, spaces && JSON.stringify(spaces), this.store.last(), newLook(this.auth.looks()));
    return id;
  }

  /** A way in for one of them, good once. The one before it is not good any more. */
  linkFor(id: string): string | null {
    if (id === OWNER || !this.row(id)) return null;
    this.store.db.query('DELETE FROM links WHERE person = ?').run(id);
    return this.auth.makeLink(INVITE_MINUTES, id);
  }

  allow(id: string, leave: PersonLeave): boolean {
    const known = id === OWNER ? null : this.member(id);
    if (!known || !this.fits(leave, Object.keys(known.places).length > 0)) return false;
    const next = { ...known, ...Object.fromEntries(Object.entries(leave).filter(([, value]) => value !== undefined)) } as Member;
    const moved = JSON.stringify(next.spaces) !== JSON.stringify(known.spaces);
    this.store.db.query('UPDATE people SET may = ?, without = ?, spaces = ?, agents = ?, let_in = CASE WHEN ? THEN ? ELSE let_in END WHERE id = ?')
      .run(next.may, next.without.length ? JSON.stringify([...new Set(next.without)]) : null, next.spaces && JSON.stringify(next.spaces), next.agents ? 1 : 0, moved ? 1 : 0, this.store.last(), id);
    return true;
  }

  /** Every way in ends. The name stays with what they wrote, and the address is free again. */
  remove(id: string): boolean {
    if (id === OWNER || !this.row(id)) return false;
    const { db } = this.store;
    db.transaction(() => {
      for (const table of ['sessions', 'links', 'passkeys', 'ways', 'reminded', 'knocks']) db.query(`DELETE FROM ${table} WHERE person = ?`).run(id);
      db.query('UPDATE people SET left_at = ?, email = id, password = NULL WHERE id = ?').run(new Date().toISOString(), id);
    })();
    return true;
  }

  // --- What they may change -------------------------------------------------------

  /** Deleted posts they could have back: those that were where they may write. */
  trash = (member: Reach, need: Permission | Ability = 'write', all = this.store.trash()): Thrown[] => all.filter(({ space }) => mayIn(member, need, space));

  /** Why they may not send this change, or null when they may. The store then looks at the change itself. */
  trouble(member: Member, tx: Tx): string | null {
    const { model, op, record, set } = tx;
    if (!isOp(op)) return 'op';
    if (member.id === OWNER) return null;
    const says = (yes: boolean) => (yes ? null : 'may');
    // One that is not there is refused by the store, in the same words as one they do not see.
    const reach = (post: There | null) => post === null || seesPost(member, post);
    const at = (need: Permission | Ability, post: There | null) => says(post === null || mayAt(member, need, post));
    /** Also where it was before it was deleted, which they may not have heard of yet. */
    const place = (id: string): There | null => { const space = this.store.get('post', id)?.space ?? this.store.wasIn(id); return space === null ? null : { id, space }; };
    switch (model as Writable) {
      case 'post': {
        const post = place(record);
        if (!reach(post)) return 'gone';
        // It was deleted while they wrote in it, and would come back where it was.
        if (post && op === 'create' && !this.store.has('post', record) && !mayIn(member, 'write', post.space)) return 'may';
        // Not taken in somewhere else, as one of the owner's would be: they may not see where that is.
        const space = set.space ?? (op === 'create' ? MAIN : undefined);
        if (space !== undefined && !(seesSpace(member, String(space)) && this.store.get('space', String(space)))) return 'space';
        if (space !== undefined && !mayIn(member, 'write', String(space))) return 'may';
        // Where it is kept and whether it is kept at hand is for those who see what is around it.
        if (post && op === 'update' && !seesSpace(member, post.space) && PLACED.some((field) => field in set)) return 'may';
        return op === 'create' ? null : at(op === 'delete' ? 'delete' : 'write', post);
      }
      case 'remark': {
        const remark = this.store.get('remark', record);
        const post = place(String(op === 'create' ? set.post : remark?.post ?? this.store.lies(tx)));
        if (!reach(post) || !reach(remark && this.store.get('post', remark.post))) return 'gone';
        if (op !== 'create' || !set.asks) return at('suggest', post);
        // To a person it is only something said to them.
        if (isPerson(String(set.asks))) return at('suggest', post);
        // An agent does what it is asked with its own hands, so asking one takes as much as writing does.
        const agent = this.auth.agents().find(({ name }) => name === set.asks);
        return agent && !hearsOf(member, agent) ? 'may' : at('write', post);
      }
      case 'tag': {
        const need = AT_ONCE.some((field) => (op === 'create' ? set[field] : field in set)) ? 'publish' : 'write';
        if (op === 'create') return says(maySome(member, need));
        if (!new Sight(this.store, member).tag(record)) return 'gone';
        // The others have it on their posts too.
        return says(op === 'delete' ? member.spaces === null && may(member, 'delete') : member.spaces === null ? may(member, need) : this.store.list('space').some(({ id: space }) => mayIn(member, need, space)));
      }
      default:
        // Spaces, blocks and settings are everybody's.
        return says(member.spaces === null && may(member, 'manage'));
    }
  }

  /** What of the library is theirs, as a word that a new browser is given with it and says again on its line. */
  reach({ spaces, places }: Member): string { return spaces === null ? 'all' : createHash('sha256').update(JSON.stringify([spaces, places])).digest('base64url').slice(0, 16); }

  /** Whether what they have, as far as the log was then, is still what they may see. `reach`: what it was made for, where the page knows. */
  current(member: Member, sync: number, reach?: string): boolean {
    return member.spaces === null && member.id === OWNER || reach === this.reach(member) || sync > (this.row(member.id)?.let_in ?? Infinity);
  }

  /** Whether they may write in this text, or might where it was before it was deleted. */
  writes(member: Member, body: string): boolean {
    const id = postOfBody(body);
    const space = this.store.get('post', id)?.space ?? this.store.wasIn(id);
    return space !== null && mayAt(member, 'write', { id, space });
  }

  /** Whether they may clear away what others said there. */
  clears(member: Member, { model, record }: Tx): boolean {
    const remark = model === 'remark' ? this.store.get('remark', record) : null;
    const post = remark && this.store.get('post', remark.post);
    return post !== null && mayAt(member, 'delete', post);
  }
}

// --- What reaches them -----------------------------------------------------------------

/** After the server was away everybody comes back at once. */
const revisions = new WeakMap<Store, Kept<string>>();

/** Said of a post that was shared alone: nothing of what is around it, or of what goes on between the owner and agents. */
const ALONE = { under: '', order: 0, deferred: '', asked: null, unread: null, shared: null, madeBy: null } as const;
type Fields = Record<string, unknown>;
type Step = Pick<SyncAction, 'model' | 'record' | 'op' | 'set'>;
const whole = ({ id: _, ...fields }: { id: string }) => fields as Fields;

/** The library as one person sees it. */
export class Sight {
  /** Nothing is kept from them. */
  private all: boolean;
  constructor(private store: Store, private me: Pick<Member, 'id' | 'spaces' | 'places' | 'agents'>) { this.all = me.spaces === null; }

  space = (id: string): boolean => seesSpace(this.me, id);

  /** What a post looks like to them, or null when they do not see it. */
  shown(post: Post): Post | null {
    if (this.space(post.space)) return post;
    return seesPost(this.me, post) ? this.alone(post, whole(post)) as unknown as Post : null;
  }

  /** Those of these fields that somebody hears of to whom the post was shared alone. */
  private alone(post: Post, fields: Fields): Fields {
    const space = LENT[this.store.kindOf(post)];
    const { live } = fields as Partial<Post>;
    const cover = (some: object): object => Object.fromEntries(Object.entries(some).map(([key, value]) => [key, key === 'space' ? space : key in ALONE ? ALONE[key as keyof typeof ALONE] : value]));
    return { ...('id' in post ? { id: post.id } : {}), ...cover(fields), ...(live ? { live: { ...live, fields: cover(live.fields) } } : {}) };
  }
  /** The space such posts seem to be in. It holds nothing else, and says nothing of the one they are in. */
  private lent(post: Post): Step {
    const kind = this.store.kindOf(post);
    return { model: 'space', record: LENT[kind], op: 'create', set: { ...NEW_SPACE, kind, card: '', order: -1, createdAt: post.createdAt, updatedAt: post.createdAt } };
  }

  /** Where something that is there no more was, as the log has it. */
  private lay(model: string, record: string): { id: string; space: string } | null {
    const told = (of: string, id: string, key: string) => this.store.db.query<{ value: string }, [string, string, string]>(
      'SELECT fields ->> ?1 AS value FROM log WHERE model = ?2 AND record = ?3 AND fields ->> ?1 IS NOT NULL ORDER BY sync DESC LIMIT 1',
    ).get(key, of, id)?.value ?? null;
    const id = model === 'post' ? record : told('remark', record, 'post');
    if (!id) return null;
    const space = this.store.get('post', id)?.space ?? told('post', id, 'space');
    return space === null ? null : { id, space };
  }

  private lost(model: string, record: string): boolean {
    if (model === 'space') return this.space(record);
    if (model !== 'post' && model !== 'remark') return true;
    const there = this.lay(model, record);
    return there !== null && seesPost(this.me, there);
  }

  /** What was deleted on purpose, of what they knew. */
  gone(): string[] {
    if (this.all) return this.store.gone();
    return this.store.db.query<{ model: string; record: string }, []>("SELECT DISTINCT model, record FROM log WHERE op = 'delete'").all().filter(({ model, record }) => this.lost(model, record)).map(({ record }) => record);
  }

  post(id: string): boolean {
    if (this.all) return ID.test(id) && this.store.has('post', id);
    const post = ID.test(id) ? this.store.get('post', id) : null;
    return post !== null && seesPost(this.me, post);
  }

  /** Since when a post is theirs, where it was shared with them alone. Null when they may know all that was before. */
  since(id: string): string | null {
    if (this.all) return null;
    const post = this.store.get('post', id);
    return post && !this.space(post.space) ? this.me.places[id]?.since ?? null : null;
  }

  // --- What is on every post ---

  private posts = (): Post[] => this.store.list('post').flatMap((post) => this.shown(post) ?? []);

  /** Whether they know a tag: it is on something of theirs, or they made it. */
  tag(id: string, used = this.used()): boolean {
    return this.all || used.has(id) || this.store.db.query("SELECT 1 FROM log WHERE model = 'tag' AND record = ? AND op = 'create' AND by = ?").get(id, this.me.id) !== null;
  }
  tags(): Tag[] {
    const used = this.used();
    return this.store.list('tag').filter(({ id }) => this.tag(id, used));
  }
  /** The tags that are on something of theirs. */
  private used = (): Set<string> => new Set(this.all ? [] : this.posts().flatMap(({ tags }) => tags));

  /** Whether there is a space they see all of. */
  private get inside(): boolean { return this.all || this.store.list('space').some(({ id }) => this.space(id)); }

  /** Who can be put on a post is for those who are let into a space. The others know who is on theirs. */
  private authors(all: Author[]): Author[] {
    if (this.inside) return all;
    const named = new Set(this.posts().flatMap((post) => authorsOf(post, { authors: all })));
    return all.filter((author) => named.has(author));
  }
  settings(): Settings {
    const { settings } = this.store;
    return { ...settings, authors: this.authors(settings.authors) };
  }

  records(): Snapshot[] {
    if (this.all) return this.store.all();
    const posts = this.posts();
    const lent = new Map(posts.filter(({ space }) => !this.space(space)).map((post) => [post.space, post]));
    const known = new Set(posts.map(({ id }) => id));
    const [settings, tags] = [this.settings(), new Set(this.tags().map(({ id }) => id))];
    return [
      ...[...lent.values()].map((post) => { const { record, set } = this.lent(post); return { model: 'space' as const, record: { ...set, id: record } }; }),
      ...posts.map((post) => ({ model: 'post' as const, record: post as unknown as Snapshot['record'] })),
      ...this.store.all().flatMap(({ model, record }): Snapshot[] => {
        if (model === 'post') return [];
        if (model === 'settings') return [{ model, record: settings as unknown as Snapshot['record'] }];
        const theirs = model === 'space' || model === 'release' ? this.space(String(model === 'space' ? record.id : record.space))
          : model === 'remark' ? known.has(String((record as unknown as Remark).post)) : model !== 'tag' || tags.has(record.id);
        return theirs ? [{ model, record }] : [];
      }),
    ];
  }

  /**
   * The newest revision of each text of theirs, as JSON. `known`: only those that somebody cannot know of who has all others
   * as they were at that revision, as they were written in since, or came to them with the posts that are `new`.
   */
  revisions(known?: { whole: number; lacks: ReadonlySet<string>; new: ReadonlySet<string> }): string {
    const { store, me } = this;
    if (known) return store.saidRevisions(this.all ? undefined : (post) => this.post(post), new Set([...store.heads.since(known.whole), ...known.lacks, ...[...known.new].flatMap((post) => store.heads.of(post))]));
    const there = revisions.get(store) ?? new Kept<string>(8);
    revisions.set(store, there);
    const turn = `${store.db.turn('bodies', 'body_updates', 'trash')}.${store.changed('place')}`;
    return this.all ? there.of('', turn, () => store.saidRevisions()) : there.of(JSON.stringify([me.spaces, me.places]), turn, () => store.saidRevisions((post) => this.post(post)));
  }

  /** Those they may put a word to, and no more of where these are let in than they know of. */
  agents(all: AgentState[]): AgentState[] {
    if (this.all) return all;
    const alone = Object.keys(this.me.places).flatMap((id) => this.store.get('post', id) ?? []).filter((post) => !this.space(post.space));
    return all.filter((agent) => hearsOf(this.me, agent)).map((agent) => ({
      ...agent,
      spaces: agent.spaces && [...new Set(agent.spaces.flatMap((space) => (this.space(space) ? [space] : alone.filter((post) => post.space === space).map((post) => LENT[this.store.kindOf(post)]))))],
    })).filter(({ spaces }) => spaces === null || spaces.length > 0);
  }

  /**
   * What happened, as far as they are to know. A post that is brought into
   * their sight begins there, and one that is taken out of it is gone. The same list when all of it is theirs as it is.
   */
  actions(all: SyncAction[]): SyncAction[] {
    const seen = this.all ? all : all.flatMap((action) => this.seen(action));
    if (seen.some(({ made, by }) => made && by !== this.me.id)) return seen.map(({ made, ...action }) => (made && action.by === this.me.id ? { ...action, made } : action));
    return seen.length === all.length && seen.every((action, index) => action === all[index]) ? all : seen;
  }

  /**
   * What somebody who was away since then has to hear, as JSON. Their own changes come first, for a page that does not know
   * yet that they got here. What came of them is in the rest, so they have the number of something that it has. `begun`: the
   * posts that were not there before.
   */
  missed(since: number): { said: string; begun: Set<string> } {
    const missed = this.store.missed(since);
    const own = this.actions(this.store.acted(missed.sentBy(this.me.id))).flatMap((action) => (action.tx ? [{ ...action, sync: since }] : []));
    const all = missed.actions;
    const theirs = this.actions(all);
    const said = theirs === all ? missed.said : JSON.stringify(theirs);
    return {
      said: own.length ? `${JSON.stringify(own).slice(0, -1)}${theirs.length ? ',' : ''}${said.slice(1)}` : said,
      begun: new Set(theirs.flatMap(({ model, op, record }) => (model === 'post' && op === 'create' ? [record] : []))),
    };
  }

  /** Between this number and the one before it, as a browser takes each number once. */
  private inSteps = (action: SyncAction, steps: Step[]): SyncAction[] =>
    steps.map((step, index) => ({ ...action, ...step, tx: index === steps.length - 1 ? action.tx : null, sync: action.sync - 1 + (index + 1) / steps.length }));

  /** What is in a space goes out from now on, or stays. Whoever sees one of those alone is told of that, and not of the space. */
  private turned(action: SyncAction): SyncAction[] {
    const theirs = this.store.list('post').filter((post) => post.space === action.record && seesPost(this.me, post));
    if (!theirs.length) return [];
    return this.inSteps(action, [this.lent(theirs[0]!), ...theirs.map((post): Step => ({ model: 'post', record: post.id, op: 'update', set: { space: LENT[this.store.kindOf(post)] } }))]);
  }

  private seen(action: SyncAction): SyncAction[] {
    const { model, record, op, set } = action;
    if (op === 'delete') return this.lost(model, record) ? [action] : [];
    if (model === 'space') return this.space(record) ? [action] : 'kind' in set && op === 'update' ? this.turned(action) : [];
    if (model === 'tag') return this.tag(record) ? [action] : [];
    if (model === 'settings') return [Array.isArray(set.authors) && !this.inside ? { ...action, set: { ...set, authors: this.authors(set.authors as Author[]) } } : action];
    if (model === 'remark') {
      const remark = this.store.get('remark', record);
      return remark && this.post(remark.post) ? [action] : [];
    }
    if (model === 'release') return this.space(this.store.get('release', record)?.space ?? '') ? [action] : [];
    if (model !== 'post') return [action];
    const post = this.store.get('post', record);
    // What became of it since comes later in the log.
    if (!post) return [];
    const shown = this.shown(post);
    const moves = op === 'update' && 'space' in set;
    const remarks = moves ? this.store.by('remark', 'post', record) : [];
    if (!shown) return moves ? this.inSteps(action, [...remarks.map(({ id }): Step => ({ model: 'remark', record: id, op: 'delete', set: {} })), { model, record, op: 'delete', set: {} }]) : [];
    const steps: Step[] = [];
    if (shown !== post && (moves || op === 'create')) steps.push(this.lent(post));
    // On a post of theirs now, so they are to know them.
    if (moves || Array.isArray(set.tags)) for (const tag of this.store.list('tag')) if (post.tags.includes(tag.id)) steps.push({ model: 'tag', record: tag.id, op: 'create', set: whole(tag) });
    if ((moves || Array.isArray(set.authors)) && !this.inside) steps.push({ model: 'settings', record: SETTINGS, op: 'update', set: { authors: this.settings().authors } });
    if (moves) return this.inSteps(action, [...steps, ...remarks.map((remark): Step => ({ model: 'remark', record: remark.id, op: 'create', set: whole(remark) })), { model, record, op: 'create', set: whole(shown) }]);
    if (shown === post && !steps.length) return [action];
    const { id: _, ...told } = shown === post ? { id: '', ...set } : { id: '', ...this.alone(post, set) };
    return this.inSteps(action, [...steps, { model, record, op, set: told }]);
  }
}
