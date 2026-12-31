// Calling somebody who is not here: a draft's day has come, a comment waits for
// them, an agent waits for their yes. What waits is what the page For you says
// (shared/needs.ts); here is what of it is new to them, when they may hear of
// it, and where. Whoever has Inkstone before them sees it there and is not called.

import { mayAt, seesPost } from '../shared/may.ts';
import { isPerson, isZone, OWNER, type Post } from '../shared/model.ts';
import { gather, type Need } from '../shared/needs.ts';
import type { Prefs } from '../shared/prefs.ts';
import type { Knock, SyncAction, Want } from '../shared/protocol.ts';
import { tellIn, TONGUES, type Tongue } from '../shared/words.ts';
import { hash, type Auth } from './auth.ts';
import type { Database } from './db.ts';
import { sendOut, type Send } from './hooks.ts';
import { chatOf, isPlace, newSecret, sendTo, tellAt } from './letters.ts';
import type { Line } from './lines.ts';
import type { Member, People } from './people.ts';
import { isSubscription, Push, type Subscription } from './push.ts';
import { FEW, packedIn } from './packed.ts';
import { Rounds } from './rounds.ts';
import type { Store } from './store.ts';

/** Several things that change at once are looked at once. */
const SOON_MS = 5_000;
/** With more than this since the last look, looking is less than going through it. */
const MANY = 200;
/** What could not be looked at is looked at again after so long. */
const AGAIN_MS = 60_000;
/** Somebody who writes one comment often writes another. */
const SETTLES_MS = 60_000;
const HOUR = '09:00';
/** A page says that somebody is there every half a minute. */
export const AWAKE_MS = 75_000;
const MOST = 10;
/** Of what somebody wrote, as much as a phone shows. */
const LONG = 240;
/** Bark's own, whose address needs no saying. */
const BARK = 'api.day.app';

/** What a person sees of one of theirs. `aside`: what tells it from another one. */
export interface Way { id: string; kind: 'push' | 'bark' | 'hook'; name: string; aside: string; here: boolean; trouble: string | null }
interface Row { id: string; person: string; kind: Way['kind']; name: string; url: string; secret: string; session: string | null; owned: number; told_at: string | null; trouble: string | null }
/** `quote`: somebody's own words, only for where nobody on the way can read them. */
interface Word { kind: 'due' | 'comment' | 'agent' | 'late' | 'person' | 'test'; title: string; body: string; quote?: string; path: string; topic: string }
/** One thing there is to hear of. `ripe`: from when on. */
interface Matter { key: string; ripe: number; wanted: boolean; group: string; say: (all: Matter[]) => Word; need?: Need }
export interface Whence { zone: string; tongue: string }
/** How long the log was, and who waited for the owner's word. */
interface Seen { sync: number; asks: string }

const isHeardOf = ({ model, op, set }: SyncAction): boolean => model === 'remark' || (model === 'post' && (op === 'delete' || ['asked', 'due', 'deferred', 'archivedAt', 'space'].some((field) => field in set)));

const inZone = (zone: string, at: number) => {
  const part = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map(({ type, value }) => [type, value]));
  return { day: `${part.year}-${part.month}-${part.day}`, clock: Date.parse(`${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}Z`) };
};
/** When the clock there says nine on that day. */
export function morning(day: string, zone: string): number {
  const wanted = Date.parse(`${day}T${HOUR}:00Z`);
  // How far off the clock there is can be another by then: the second look has it right.
  let at = wanted;
  for (let n = 0; n < 2; n += 1) at -= inZone(zone, at).clock - wanted;
  return at;
}

/** The address Bark shows, with the key for one phone in it, and perhaps an example behind that. */
export function barkAt(address: string): { url: string; key: string } | null {
  const url = isPlace(address);
  if (!url || url.username) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  // A server of one's own may lie under a path.
  const at = Math.max(0, parts.findIndex((part) => /^[\da-z]{20,}$/iu.test(part)));
  const key = parts[at];
  return key && key !== 'push' ? { url: `${url.origin}${[...parts.slice(0, at), 'push'].map((part) => `/${part}`).join('')}`, key: decodeURIComponent(key) } : null;
}

export class Reminders {
  /** When there is something to look at, if ever. Whoever keeps the time looks here. */
  get next(): number | null { return this.due; }
  /** Written down where it wakes up all the time, or it would have to look each time. */
  set next(at: number | null) {
    this.due = at;
    if (this.kept === at) return;
    if (packedIn(this.db).put('reminders', at ?? 0, this.seen())) this.kept = at;
  }
  /** What there was by then. What came later and is not in what was put by has yet to be looked at. */
  private seen = (): Seen => ({ sync: this.store.last(), asks: [...this.wants(), ...this.knocks()].map(({ id }) => id).join() });
  private due: number | null = null;
  private kept: number | null = null;
  private rounds: Rounds;
  readonly push: Push;

  constructor(
    private db: Database, private store: Store, private auth: Auth, private people: People, private origin: string,
    private likes: (person: string) => Prefs, private wants: () => Want[], private knocks: () => Knock[], private lines: Iterable<Line>, reach: { push?: Send; waits?: number[] } = {},
  ) {
    this.push = new Push(db, origin, reach.push ?? sendOut);
    this.rounds = new Rounds(db, 'reminders', 'way', async (way, id, said) => {
      const row = this.row(way);
      if (!row) return undefined;
      const trouble = await this.send(row, id, JSON.parse(said) as Word);
      if (trouble === undefined) this.drop(way); else this.note(way, trouble);
      return trouble;
    }, reach.waits);
    store.onActions((actions) => { if (actions.some(isHeardOf)) this.soon(); });
  }

  get busy(): boolean { return this.rounds.busy; }

  /** Something may have come that somebody is to hear of. */
  soon(): void {
    if (this.db.query('SELECT 1 FROM ways LIMIT 1').get()) this.next = Math.min(this.next ?? Infinity, Date.now() + SOON_MS);
  }

  resume(): void {
    this.db.query('DELETE FROM reminders WHERE way NOT IN (SELECT id FROM ways)').run();
    this.rounds.resume();
    // With nowhere to say anything there is nothing to look for, and what was put by is of no use.
    if (!this.db.query('SELECT 1 FROM ways LIMIT 1').get()) return;
    const kept = packedIn(this.db).get<Seen | null>('reminders');
    if (kept) this.due = this.kept = kept.upTo || null;
    if (!kept?.it || this.isBehind(kept.it)) this.soon();
    else if (this.store.last() - kept.it.sync > FEW) packedIn(this.db).put('reminders', kept.upTo, this.seen());
  }
  /** Something came, and that it is to be looked at could not be put by. */
  private isBehind({ sync, asks }: Seen): boolean {
    const since = this.store.fewSince(sync, MANY);
    return since === null || since.some(isHeardOf) || asks !== this.seen().asks;
  }

  // --- Where to ------------------------------------------------------------------

  private row = (id: string) => this.db.query<Row, [string]>('SELECT * FROM ways WHERE id = ?').get(id);
  /** A browser where they signed out hears nothing more. */
  private stands = ({ session, person }: Row): boolean => session === null || this.auth.personIn(session) === person;
  private of = (person: string) => this.db.query<Row, [string]>('SELECT * FROM ways WHERE person = ? ORDER BY rowid').all(person).filter((row) => this.stands(row) || (this.drop(row.id), false));

  all(person: string, session: string | null): Way[] {
    return this.of(person).map(({ id, kind, name, url, session: theirs, trouble }) => {
      const { host } = new URL(url);
      return { id, kind, name, aside: kind === 'bark' && host !== BARK ? host : '', here: theirs !== null && theirs === session, trouble };
    });
  }

  private add(person: string, { kind, name, url, secret, session = null, owned }: Pick<Row, 'kind' | 'name' | 'url' | 'secret'> & { session?: string | null; owned: boolean }, whence: Whence): { id: string; secret: string } | 'there' | 'many' {
    const there = this.of(person);
    let left = there.length;
    if (kind === 'push') {
      // A browser is one, whoever signed in there before.
      for (const { id, person: who } of this.db.query<Row, [string, string | null]>("SELECT * FROM ways WHERE kind = 'push' AND (url = ? OR session = ?)").all(url, session)) {
        this.drop(id);
        if (who === person) left -= 1;
      }
    } else if (there.some((row) => row.url === url && (kind === 'hook' || row.secret === secret))) return 'there';
    if (left >= MOST) return 'many';
    const id = crypto.randomUUID();
    this.db.query('INSERT INTO ways (id, person, kind, name, url, secret, session, owned) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, person, kind, name, url, secret, session, Number(owned));
    this.settle(person, whence);
    this.db.query("INSERT OR IGNORE INTO reminded (person, zone, tongue) VALUES (?, 'UTC', 'en')").run(person);
    // Whatever waits by now they can see for themselves.
    if (!there.length) { this.db.query('UPDATE reminded SET known = NULL WHERE person = ?').run(person); this.lookFor(person, Date.now()); }
    this.soon();
    return { id, secret };
  }

  async addBrowser(person: string, session: string, name: string, subscription: Subscription, whence: Whence): Promise<{ id: string } | 'many' | null> {
    if (!await isSubscription(subscription)) return null;
    const { endpoint: url, p256dh, auth } = subscription;
    const made = this.add(person, { kind: 'push', name, url, secret: JSON.stringify({ p256dh, auth }), session, owned: false }, whence);
    return typeof made === 'string' ? 'many' : { id: made.id };
  }

  addBark(person: string, address: string, whence: Whence): { id: string } | 'there' | 'many' | null {
    const bark = barkAt(address);
    if (!bark) return null;
    const made = this.add(person, { kind: 'bark', name: 'Bark', url: bark.url, secret: bark.key, owned: person === OWNER }, whence);
    return typeof made === 'string' ? made : { id: made.id };
  }

  /** The secret is what it can check a call by; a chat has no use for one. */
  addHook(person: string, address: string, whence: Whence): { id: string; secret: string | null } | 'there' | 'many' | null {
    const url = isPlace(address);
    if (!url) return null;
    const chat = chatOf(url.href);
    const made = this.add(person, { kind: 'hook', name: chat?.name ?? url.host, url: url.href, secret: newSecret(), owned: person === OWNER }, whence);
    return typeof made === 'string' ? made : { id: made.id, secret: chat ? null : made.secret };
  }

  private drop(id: string): void {
    this.db.query('DELETE FROM ways WHERE id = ?').run(id);
    this.rounds.forget(id);
  }
  remove(person: string, id: string): boolean {
    if (this.row(id)?.person !== person) return false;
    this.drop(id);
    return true;
  }

  /** Says hello once, to see whether it works. What went wrong, or null; undefined when there is no such one. */
  async test(person: string, id: string): Promise<string | null | undefined> {
    const row = this.of(person).find((one) => one.id === id);
    if (!row) return undefined;
    const trouble = await this.send(row, `msg_${crypto.randomUUID()}`, { kind: 'test', title: 'Inkstone', body: this.wordsOf(person).say('Reminders are on'), path: '/settings/remind', topic: 'test' });
    if (trouble === undefined) { this.drop(id); return 'Error 410'; }
    this.note(id, trouble);
    return trouble;
  }

  private note(id: string, trouble: string | null): void {
    this.db.query(`UPDATE ways SET trouble = ?${trouble ? '' : ', told_at = ?'} WHERE id = ?`).run(...(trouble ? [trouble, id] : [null, new Date().toISOString(), id]));
  }

  /** Undefined when nobody is there any more. */
  private async send(row: Row, id: string, { kind, title, body, quote, path, topic }: Word): Promise<string | null | undefined> {
    if (!this.stands(row)) return undefined;
    const url = `${this.origin}${path}`;
    if (row.kind === 'push') {
      // As a browser shows it by itself where it can, and as sw.js does elsewhere.
      const tag = hash(topic).slice(0, 32);
      const went = await this.push.to({ endpoint: row.url, ...JSON.parse(row.secret) as Omit<Subscription, 'endpoint'> }, JSON.stringify({ web_push: 8030, notification: { title, body: quote ?? body, navigate: url, tag } }), tag);
      return went === 'gone' ? undefined : went;
    }
    if (row.kind === 'bark') {
      try {
        const { status, text } = await sendTo(row.owned === 1)(row.url, { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': 'Inkstone' }, JSON.stringify({ device_key: row.secret, title, body, url, group: 'Inkstone', ...(this.origin.startsWith('https:') ? { icon: `${this.origin}/icon-180.png` } : {}) }));
        if (status < 200 || status > 299) return `Error ${status}`;
        const { code } = JSON.parse(text) as { code?: number };
        return code === 200 ? null : `Error ${code ?? status}`;
      } catch {
        return 'No response';
      }
    }
    return tellAt(row, id, { type: 'reminder', timestamp: new Date().toISOString(), data: { kind, title, body, url } }, [title, body, url].join('\n'));
  }

  // --- Who, and where they are ------------------------------------------------------

  /** Their clock and their language, as the last page of theirs had it. */
  settle(person: string, { zone, tongue }: Whence): void {
    if (typeof zone !== 'string' || zone.length > 60 || !isZone(zone) || !TONGUES.some(([id]) => id === tongue)) return;
    const now = this.db.query<Whence, [string]>('SELECT zone, tongue FROM reminded WHERE person = ?').get(person);
    if (now?.zone === zone && now.tongue === tongue) return;
    this.db.query('INSERT INTO reminded (person, zone, tongue) VALUES (?1, ?2, ?3) ON CONFLICT (person) DO UPDATE SET zone = ?2, tongue = ?3').run(person, zone, tongue);
    this.soon();
  }

  /** Somebody looks at this page, or has turned away from it. */
  awake(line: Line, person: string, is: boolean, whence?: Whence): void {
    line.awake = is ? Date.now() + AWAKE_MS : 0;
    if (whence) this.settle(person, whence);
  }
  private isHere(person: string, now: number): boolean {
    for (const { awake, session } of this.lines) if (awake > now && this.auth.personIn(session) === person) return true;
    return false;
  }

  private wordsOf(person: string): { zone: string; known: string[] | null; say: ReturnType<typeof tellIn> } {
    const kept = this.db.query<Whence & { known: string | null }, [string]>('SELECT zone, tongue, known FROM reminded WHERE person = ?').get(person);
    return { zone: kept?.zone ?? 'UTC', known: kept?.known ? JSON.parse(kept.known) as string[] : null, say: tellIn(kept?.tongue as Tongue | undefined ?? 'en') };
  }

  // --- What is new ---------------------------------------------------------------

  /** Costs nothing while there is nothing to look at. */
  run(now = Date.now()): void {
    if (this.next === null || now < this.next) return;
    // Or what waits would be forgotten until something else comes, if this goes wrong.
    let next: number | null = now + AGAIN_MS;
    try {
      this.due = null;
      for (const { person } of this.db.query<{ person: string }, []>('SELECT DISTINCT person FROM ways').all()) this.lookFor(person, now);
      next = this.due;
    } finally {
      this.next = next;
    }
  }

  private lookFor(person: string, now: number): void {
    const me = this.people.member(person);
    const ways = me ? this.of(person) : [];
    if (!me || !ways.length) return;
    const { zone, known, say } = this.wordsOf(person);
    const matters = this.matters(me, zone, say, now);
    const knew = new Set(known);
    const fresh = Map.groupBy(matters.filter(({ key }) => !knew.has(key)), ({ group }) => group);
    // What is no more is forgotten, or this would only ever grow.
    const knows = matters.filter(({ key }) => knew.has(key)).map(({ key }) => key);
    const quiet = known === null || this.isHere(person, now);
    let next = Infinity;
    for (const all of fresh.values()) {
      const ripe = Math.min(...all.map((one) => one.ripe));
      if (ripe > now) { next = Math.min(next, ripe); continue; }
      knows.push(...all.map(({ key }) => key));
      if (quiet || !all[0]!.wanted) continue;
      const word = JSON.stringify(all[0]!.say(all));
      for (const { id } of ways) this.rounds.add(id, word);
    }
    if (JSON.stringify(knows) !== JSON.stringify(known)) this.db.query('UPDATE reminded SET known = ? WHERE person = ?').run(JSON.stringify(knows), person);
    if (next !== Infinity) this.due = Math.min(this.due ?? Infinity, next);
  }

  /** All that waits for them, and the days that are still to come. */
  private matters(me: Member, zone: string, say: ReturnType<typeof tellIn>, now: number): Matter[] {
    const { store, people } = this;
    const { day: today } = inZone(zone, now);
    const { remind, remindJoin } = this.likes(me.id);
    const posts = store.list('post').filter((post) => seesPost(me, post));
    const notes = new Set(store.list('space').filter(({ kind }) => kind === 'notes').map(({ id }) => id));
    const nameOf = (by: string) => (!isPerson(by) ? by : by === OWNER ? this.auth.person(OWNER)?.name || store.settings.name : people.called(by)) || say('Somebody');
    const title = (post: Post) => (post.title.trim() ? say('“{title}”', { title: post.title.trim() }) : say('Untitled'));
    const needs = gather({ posts, remarks: store.list('remark'), notes, today, isMe: (by) => by === me.id, nameOf, may: (need, post) => mayAt(me, need, post) });
    const matters: Matter[] = [];
    const one = (key: string, wanted: boolean, word: Omit<Word, 'topic'>, ripe = 0) => matters.push({ key, ripe, wanted, group: key, say: () => ({ ...word, topic: key }) });
    for (const post of posts) {
      const path = `/p/${post.id}`;
      for (const need of needs.get(post.id) ?? []) {
        if (need.kind === 'late') one(`late:${post.id}:${need.at}`, true, { kind: 'late', title: title(post), body: say('Did not go out on time'), path });
        if (need.kind === 'publish') one(`publish:${post.id}:${need.at}`, remind.includes('agents'), { kind: 'agent', title: title(post), body: say('{by} asks to publish', { by: need.by[0]!.name }), path });
        if (need.kind === 'back') {
          // One whose day went by while nobody kept the time is told of all the same, though not in the night.
          const late = post.deferred < today;
          one(`back:${post.id}:${post.deferred}`, remind.includes('due'), { kind: 'due', title: title(post), body: late ? say('Overdue') : say('Due today'), path }, morning(today, zone));
        }
        if (need.kind === 'answer') {
          const group = `answer:${post.id}`;
          for (const { remark, body, at, caller, text } of need.threads) {
            matters.push({
              key: `answer:${remark}:${at}`, group, wanted: remind.includes('comments'), ripe: Date.parse(at) + SETTLES_MS,
              say: (all) => {
                const names = [...new Set(need.threads.filter((thread) => all.some(({ key }) => key === `answer:${thread.remark}:${thread.at}`)).map((thread) => thread.caller.name))];
                const [n, by] = [all.length, names.length > 1 ? say('{by} and {n} more', { by: names[0]!, n: names.length - 1 }) : names[0]!];
                const words = text.trim().replace(/\s+/gu, ' ');
                const lang = body.split(':')[1];
                return {
                  kind: 'comment', title: title(post), topic: group,
                  body: n > 1 ? say('{n} new comments from {by}', { n, by }) : say('New comment from {by}', { by }),
                  ...(n === 1 && words ? { quote: say('{by}: {text}', { by: caller.name, text: words.length > LONG ? `${words.slice(0, LONG - 1)}…` : words }) } : {}),
                  path: `${path}${lang && lang !== post.lang ? `/${lang}` : ''}#comment-${remark}`,
                };
              },
            });
          }
        }
      }
      // The clock has to be looked at on its day.
      if (post.deferred > today && /^\d/u.test(post.deferred) && !post.live && !post.archivedAt && !notes.has(post.space) && mayAt(me, 'write', post)) {
        one(`back:${post.id}:${post.deferred}`, remind.includes('due'), { kind: 'due', title: '', body: '', path }, Math.max(now + 1, morning(post.deferred, zone)));
      }
    }
    if (me.id === OWNER) {
      for (const { id, place, name } of this.knocks()) {
        const about = store.get('post', place);
        one(`knock:${id}`, remindJoin, { kind: 'person', title: about ? title(about) : store.get('space', place)?.name ?? '', body: say('{name} asks to join', { name }), path: '/waiting' });
      }
      for (const { id, agent, what, post } of this.wants()) {
        const about = post === null ? null : store.get('post', post);
        one(`want:${id}`, remind.includes('agents'), { kind: 'agent', title: about ? title(about) : agent, body: about ? what === 'publish_post' ? say('{by} asks to publish', { by: agent }) : say('{by} requests approval', { by: agent }) : say('Requests approval'), path: '/waiting' });
      }
    }
    return matters;
  }
}
