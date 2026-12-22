// The people who write here besides the owner: how they are let in, what they
// may do, and what of the library reaches them. Levels, abilities and spaces
// are the ones agents have, so that both are given the same way.

import { ID, isPerson, MAIN, OWNER, newPerson, postOfBody, type Post, type Remark, type Writable } from '../shared/model.ts';
import type { AgentState, Snapshot, SyncAction, Tx } from '../shared/protocol.ts';
import { newFaces } from '../shared/face.ts';
import { ABILITIES } from '../shared/may.ts';
import { cleanEmail, isLeave, may, type Ability, type Auth, type Leave, type Permission } from './auth.ts';
import { sees } from './library-tools.ts';
import type { Store } from './store.ts';

/** Long enough to be read on Monday. */
export const INVITE_MINUTES = 7 * 24 * 60;

/** What somebody may do, and where. */
export interface Member { id: string; may: Permission; without: Ability[]; spaces: string[] | null }
export interface MemberInfo extends Member {
  /** Empty until they have come in. */
  name: string;
  email: string;
  createdAt: string;
  seenAt: string | null;
  /** Until when the link they were given is good, when it has not been used. */
  waits: number | null;
}
interface Row { id: string; name: string; email: string; may: Permission; without: string | null; spaces: string | null; let_in: number; created_at: string; seen_at: string | null; waits: number | null }

const listOf = <T>(kept: string | null) => (kept === null ? null : JSON.parse(kept) as T[]);
const toMember = ({ id, may: level, without, spaces }: Row): Member => ({ id, may: level, without: listOf<Ability>(without) ?? [], spaces: listOf<string>(spaces) });

const COLUMNS = `id, name, email, may, without, spaces, let_in, created_at,
  (SELECT MAX(seen_at) FROM sessions WHERE person = people.id) AS seen_at,
  (SELECT MAX(expires_at) FROM links WHERE person = people.id AND expires_at > ?) AS waits`;

/** How an agent is told who said something. An agent and a guest go by what the log has for them. */
export type Voice = { by: string } | { by: 'person'; name: string; /** What they may do here themselves, which is as far as their word goes. */ may: Ability[] };

export class People {
  constructor(private store: Store, private auth: Auth) {}

  private row(id: string): Row | null {
    return this.store.db.query<Row, [number, string]>(`SELECT ${COLUMNS} FROM people WHERE id = ? AND left_at IS NULL`).get(Date.now(), id);
  }

  /** What they may do. Null for one who is not, or no longer, let in. */
  member(id: string): Member | null {
    // The owner is there before they have said who they are.
    if (id === OWNER) return { id, may: 'publish', without: [], spaces: null };
    const row = this.row(id);
    return row && toMember(row);
  }

  /** Everybody but the owner. */
  all(): MemberInfo[] {
    return this.store.db.query<Row, [number, string]>(`SELECT ${COLUMNS} FROM people WHERE id <> ? AND left_at IS NULL ORDER BY created_at`).all(Date.now(), OWNER)
      .map((row) => ({ ...toMember(row), name: row.name, email: row.email, createdAt: row.created_at, seenAt: row.seen_at, waits: row.waits }));
  }

  /** What each goes by, those who left too: the log still speaks of them. */
  names(): Record<string, string> {
    return Object.fromEntries(this.store.db.query<{ id: string; name: string }, []>("SELECT id, name FROM people WHERE name <> ''").all().map(({ id, name }) => [id, name]));
  }

  /** What each looks like. */
  faces(): Record<string, number> {
    return Object.fromEntries(this.store.db.query<{ id: string; face: number }, []>('SELECT id, face FROM people').all().map(({ id, face }) => [id, face]));
  }

  voice(by: string): Voice {
    if (by === OWNER || !isPerson(by)) return { by };
    const member = this.member(by);
    const name = this.store.db.query<{ name: string }, [string]>('SELECT name FROM people WHERE id = ?').get(by)?.name ?? '';
    return { by: 'person', name, may: member ? ABILITIES.filter((ability) => may(member, ability)) : [] };
  }

  /** Whether an agent does what this one puts to it: the owner, and whoever may write in that place themselves. */
  asks(by: string, post: Pick<Post, 'space'>): boolean {
    const member = isPerson(by) ? this.member(by) : null;
    return member !== null && sees(member, post.space) && may(member, 'write');
  }

  private fits(leave: Leave): boolean {
    return isLeave(leave) && (leave.spaces ?? []).every((space) => this.store.get('space', space));
  }

  /** Makes a place for somebody. They fill in the rest themselves, with the link that `linkFor` gives. */
  invite(email: string, { may: level = 'write', without = [], spaces = null }: Leave): { id: string } | { wrong: 'email' | 'taken' | 'leave' } {
    const address = cleanEmail(email);
    if (!address) return { wrong: 'email' };
    if (this.store.db.query('SELECT 1 FROM people WHERE email = ?').get(address)) return { wrong: 'taken' };
    if (!this.fits({ may: level, without, spaces })) return { wrong: 'leave' };
    const id = newPerson();
    this.store.db.query('INSERT INTO people (id, name, email, created_at, may, without, spaces, let_in, face) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, '', address, new Date().toISOString(), level, without.length ? JSON.stringify(without) : null, spaces && JSON.stringify(spaces), this.store.last(), newFaces(1, this.auth.faces())[0]!);
    return { id };
  }

  /** A way in for one of them, good once. The one before it is not good any more. */
  linkFor(id: string): string | null {
    if (id === OWNER || !this.row(id)) return null;
    this.store.db.query('DELETE FROM links WHERE person = ?').run(id);
    return this.auth.makeLink(INVITE_MINUTES, id);
  }

  allow(id: string, leave: Leave): boolean {
    const known = id === OWNER ? null : this.member(id);
    if (!known || !this.fits(leave)) return false;
    const next = { ...known, ...Object.fromEntries(Object.entries(leave).filter(([, value]) => value !== undefined)) } as Member;
    const moved = JSON.stringify(next.spaces) !== JSON.stringify(known.spaces);
    this.store.db.query('UPDATE people SET may = ?, without = ?, spaces = ?, let_in = CASE WHEN ? THEN ? ELSE let_in END WHERE id = ?')
      .run(next.may, next.without.length ? JSON.stringify([...new Set(next.without)]) : null, next.spaces && JSON.stringify(next.spaces), moved ? 1 : 0, this.store.last(), id);
    return true;
  }

  /** Every way in ends. The name stays with what they wrote, and the address is free again. */
  remove(id: string): boolean {
    if (id === OWNER || !this.row(id)) return false;
    const { db } = this.store;
    db.transaction(() => {
      for (const table of ['sessions', 'links', 'passkeys']) db.query(`DELETE FROM ${table} WHERE person = ?`).run(id);
      db.query('UPDATE people SET left_at = ?, email = id, password = NULL WHERE id = ?').run(new Date().toISOString(), id);
    })();
    return true;
  }

  // --- What they may change -------------------------------------------------------

  /** Why they may not send this change, or null when they may. The store then looks at the change itself. */
  trouble(member: Member, { model, op, record, set }: Tx): string | null {
    if (member.id === OWNER) return null;
    const wants = (need: Permission | Ability, whole = false) => (may(member, need) && !(whole && member.spaces) ? null : 'may');
    // One that is not there is refused by the store, in the same words as one they do not see.
    const reach = (post: Pick<Post, 'space'> | null) => post === null || sees(member, post.space);
    switch (model as Writable) {
      case 'post': {
        const post = this.store.get('post', record);
        if (!reach(post)) return 'gone';
        // Not taken in somewhere else, as one of the owner's would be: they may not see where that is.
        const space = set.space ?? (op === 'create' ? MAIN : undefined);
        if (space !== undefined && !(sees(member, String(space)) && this.store.get('space', String(space)))) return 'space';
        return wants(op === 'delete' ? 'delete' : 'write');
      }
      case 'remark': {
        const remark = this.store.get('remark', record);
        const post = String(op === 'create' ? set.post : remark?.post);
        if (!reach(this.store.get('post', post)) || !reach(remark && this.store.get('post', remark.post))) return 'gone';
        // An agent does what it is asked with its own hands, so asking one takes as much as writing does.
        return wants(op === 'create' && set.asks ? 'write' : 'suggest');
      }
      case 'tag':
        return wants(op === 'delete' ? 'delete' : 'write', op === 'delete');
      default:
        // Spaces, blocks and settings are everybody's.
        return wants('manage', true);
    }
  }

  /** Whether what they have, as far as the log was then, is still what they may see. */
  current(member: Member, sync: number): boolean {
    return member.spaces === null && member.id === OWNER || sync > (this.row(member.id)?.let_in ?? Infinity);
  }

  /** Whether they may write in this text. */
  writes(member: Member, body: string): boolean {
    const post = this.store.get('post', postOfBody(body));
    return post !== null && sees(member, post.space) && may(member, 'write');
  }
}

// --- What reaches them -----------------------------------------------------------------

/** The library as one person sees it. `spaces`: null for all of it. */
export class Sight {
  constructor(private store: Store, private spaces: string[] | null) {}

  space = (id: string): boolean => sees({ spaces: this.spaces }, id);

  /** Where something that is there no more was, as the log has it. */
  private lay(model: string, record: string): string | null {
    const told = (of: string, id: string, key: string) => this.store.db.query<{ value: string }, [string, string, string]>(
      'SELECT fields ->> ?1 AS value FROM log WHERE model = ?2 AND record = ?3 AND fields ->> ?1 IS NOT NULL ORDER BY sync DESC LIMIT 1',
    ).get(key, of, id)?.value ?? null;
    if (model === 'post') return told('post', record, 'space');
    const post = told('remark', record, 'post');
    return post && (this.store.get('post', post)?.space ?? told('post', post, 'space'));
  }

  private lost(model: string, record: string): boolean {
    if (model === 'space') return this.space(record);
    return model !== 'post' && model !== 'remark' ? true : this.space(this.lay(model, record) ?? '');
  }

  /** What was deleted on purpose, of what they knew. */
  gone(): string[] {
    if (!this.spaces) return this.store.gone();
    return this.store.db.query<{ model: string; record: string }, []>("SELECT DISTINCT model, record FROM log WHERE op = 'delete'").all().filter(({ model, record }) => this.lost(model, record)).map(({ record }) => record);
  }

  post(id: string): boolean {
    if (!this.spaces) return true;
    const post = ID.test(id) ? this.store.get('post', id) : null;
    return post !== null && this.space(post.space);
  }

  private shows({ model, record }: Snapshot): boolean {
    if (model === 'space') return this.space(record.id);
    if (model === 'post' || model === 'release') return this.space(String(record.space));
    return model !== 'remark' || this.post(String((record as unknown as Remark).post));
  }

  records(): Snapshot[] {
    const all = this.store.all();
    return this.spaces ? all.filter((one) => this.shows(one)) : all;
  }

  revisions(): Record<string, number> {
    const all = this.store.revisions();
    return this.spaces ? Object.fromEntries(Object.entries(all).filter(([body]) => this.post(postOfBody(body)))) : all;
  }

  /** Those they may put a word to, and no more of where these are let in than they know of. */
  agents(all: AgentState[]): AgentState[] {
    const mine = this.spaces;
    if (!mine) return all;
    return all.map((agent) => ({ ...agent, spaces: agent.spaces?.filter((space) => mine.includes(space)) ?? null })).filter(({ spaces }) => spaces === null || spaces.length > 0);
  }

  /**
   * What happened, as far as they are to know. A post that is brought into
   * their sight begins there, and one that is taken out of it is gone.
   */
  actions(all: SyncAction[]): SyncAction[] {
    return this.spaces ? all.flatMap((action) => this.seen(action)) : all;
  }

  private seen(action: SyncAction): SyncAction[] {
    const { model, record, op, set } = action;
    if (op === 'delete') return this.lost(model, record) ? [action] : [];
    if (model === 'space') return this.space(record) ? [action] : [];
    if (model === 'remark') {
      const remark = this.store.get('remark', record);
      return remark && this.post(remark.post) ? [action] : [];
    }
    if (model === 'release') return this.space(this.store.get('release', record)?.space ?? '') ? [action] : [];
    if (model !== 'post') return [action];
    const post = this.store.get('post', record);
    // What became of it since comes later in the log.
    if (!post) return [];
    if (op === 'create' || !('space' in set)) return this.space(post.space) ? [action] : [];
    const remarks = this.store.list('remark').filter((remark) => remark.post === record);
    const whole = ({ id: _, ...fields }: { id: string }) => fields as Record<string, unknown>;
    const steps: Pick<SyncAction, 'model' | 'record' | 'op' | 'set'>[] = this.space(post.space)
      ? [...remarks.map((remark) => ({ model: 'remark' as const, record: remark.id, op: 'create' as const, set: whole(remark) })), { model, record, op: 'create', set: whole(post) }]
      : [...remarks.map((remark) => ({ model: 'remark' as const, record: remark.id, op: 'delete' as const, set: {} })), { model, record, op: 'delete', set: {} }];
    // Between this number and the one before it, as a browser takes each number once.
    return steps.map((step, index) => ({ ...action, ...step, tx: index === steps.length - 1 ? action.tx : null, sync: action.sync - 1 + (index + 1) / steps.length }));
  }
}
