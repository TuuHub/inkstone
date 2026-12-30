// The server: its parts, put together, and the lines to the browsers that are
// open. What is asked of it in requests comes through `doors/`.

import * as Y from 'yjs';

import { mayIn } from '../shared/may.ts';
import { AT_ONCE, MAIN, isBody, isByHand, isPerson, postOfBody } from '../shared/model.ts';
import { BLOCKS, BODY, inPieces, partOfMany, readBody, writeBody, writeMany, type BoardHere, type FromClient, type FromServer, type Presence, type Whereabouts } from '../shared/protocol.ts';
import { Agents } from './agents.ts';
import { Auth, OWNER } from './auth.ts';
import type { Backups } from './backup.ts';
import { Shelf } from './blocks.ts';
import { Cards } from './cards.ts';
import type { Config } from './config.ts';
import { watch, type Database } from './db.ts';
import { no, type Hold } from './doors/door.ts';
import { doors } from './doors/index.ts';
import { Drafts } from './drafts.ts';
import { shownBy } from './pages.ts';
import { Events } from './events.ts';
import { Exports } from './export.ts';
import { Shapes } from './shapes.ts';
import { Sheets } from './sheets/index.ts';
import { Files, type Ground } from './files.ts';
import { Ghosts } from './ghost.ts';
import { Guests } from './guests.ts';
import { moveIn } from './home.ts';
import { Gaps, handsIn, Ink } from './ink.ts';
import { Letters, Lines, type Letter, type Line } from './lines.ts';
import { Links } from './links.ts';
import { OAuth } from './oauth.ts';
import { Once } from './once.ts';
import { Out } from './out.ts';
import { Outlets } from './outlets.ts';
import { nameOf } from './library-tools.ts';
import { Notices } from './notices.ts';
import { People, Sight, type Member } from './people.ts';
import type { Lock } from './lock.ts';
import { Knocks } from './knocks.ts';
import { Models } from './model.ts';
import { Photos } from './photos.ts';
import { Preferences } from './prefs.ts';
import { Newcomers } from './newcomers.ts';
import { Ready } from './ready.ts';
import { Releases } from './release.ts';
import { Reminders } from './reminders.ts';
import { Returns } from './returns.ts';
import { Remarks } from './remarks.ts';
import { Schedule } from './schedule.ts';
import { Sites } from './sites.ts';
import { Films } from './films.ts';
import { Songs } from './songs.ts';
import { Speech } from './speech/index.ts';
import { Store } from './store.ts';
import { Texts } from './text.ts';
import { Translator } from './translate.ts';
import { UnreadEdits } from './unread.ts';
import { Updates, type Note } from './updates.ts';
import { Usage } from './usage.ts';
import { Wants } from './wants.ts';
import { Widgets } from './widgets.ts';
import { Words } from './words.ts';

export type { Line };

/** Longer than any place in a text is. */
const CARET_LIMIT = 400;
/** How far from the middle of a board a pointer can be, and how much is told of what is held on it. */
const BOARD_FAR = 1_000_000;
const PICKED_BYTES = 1000;

/** So long letters wait for the disk where every row counts, while their writer goes on. */
const INK_MS = 5000;

/** The app's own files. An address without one of its own gets the page. */
export interface Pages {
  index(): Promise<string>;
  file(path: string, request: Request, headers: Record<string, string>): Promise<Response>;
}
/** For an Inkstone without any. What is lent still says what it is called. */
export const NO_PAGES: Pages = {
  index: () => Promise.resolve('<!doctype html><title></title>'),
  file: () => Promise.resolve(new Response(null, { status: 404 })),
};

export type App = ReturnType<typeof createApp>;

/** `site`: where the styles and letters of previews come from. They run no scripts. */
const appPolicy = (site: string, cards: string) => [
  // Typst, which lays out pages, is WebAssembly.
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", `img-src 'self' https: data: blob: ${cards}`, "media-src 'self' https: blob:", "connect-src 'self' ws: wss: https:",
  `style-src 'self' 'unsafe-inline' ${site}`, `font-src 'self' data: ${site}`, `frame-src 'self' https: blob: data: ${site}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

/** What the app stands on, which is not the same everywhere. */
interface Under {
  db: Database;
  ground: Ground;
  pages: Pages;
  times?: { every: number; late: number };
  /** How agents that wait at an address are told. */
  reach?: ConstructorParameters<typeof Events>[5];
  /** How people are, who are not looking. */
  calls?: ConstructorParameters<typeof Reminders>[9];
  /** Copies of the database, where there is somewhere to put them. */
  backups?: Backups;
  /** For a file that asks somebody outside for an update. */
  note?: Note;
  /** For keys that are entered in the app. Without it they are only taken from outside. */
  lock?: Lock;
  /** How many bytes of finished answers may be held, and what packs them where nobody else does. */
  room?: number;
  zip?: ConstructorParameters<typeof Ready>[2];
}

/** The parts of the app, put together. The doors open onto these. */
export type House = ReturnType<typeof build>;

/** So much of what readers and sites ask for is held ready, where nothing else is said. */
const ROOM = 8 * 1024 * 1024;

function build(config: Config, { db: under, ground, pages, times, reach, calls, backups, lock, note, room = ROOM, zip }: Under) {
  const db = watch(under);
  const store = new Store(db);
  const texts = new Texts(config.songSources);
  const sites = new Sites(store, config);
  const cards = new Cards(store, config, (space) => sites.zone(space));
  const songs = new Songs(db, config, sites);
  const shelf = new Shelf(store, texts, config, songs, new Films(db));
  const files = new Files(db, ground, config.bucket, config.origin);
  const out = new Out(db, config.origin);
  const words = new Words(store, texts, config.origin);
  const links = new Links(store, texts, config.origin, out, words);
  /** For readers: with the addresses they can use. `lang`: of a part of a post. */
  const shapes = new Shapes(files, config.origin);
  const outside = <Of>(content: Of, lang?: string, led?: Set<string>): Of => files.outside(links.outside(content, lang, led));
  const ghosts = new Ghosts(db, files, config.origin);
  const outlets = new Outlets(store, sites, shelf, outside, cards, ghosts);
  const speech = new Speech(db, store, texts, files, config);
  const releases = new Releases(store, texts, shelf, config, sites, outlets, speech, out, times);
  const notices = new Notices(db, store, (post) => outside(cards.give(post)), (id) => { const space = store.get('space', id); return space ? nameOf(store, space) : ''; });
  // The site has just been built anew, so what it says of itself may be new too.
  releases.onLive = (release) => { notices.reached(release); void sites.hear(release.space ?? MAIN).catch((error: unknown) => console.error('site', error)); };
  const ready = new Ready(room, () => out.moved(), zip);
  const newcomers = new Newcomers(store, room, zip);
  /** Another word whenever these posts of a space, or without any its lists, are not given to readers and sites as they were. */
  const given = (space: string, posts?: string[]): string => {
    const kept = posts ? null : store.get('space', space);
    return `${db.turn('sites', 'songs', 'films', 'widgets')}.${files.changed()}.${store.changed('settings', 'space', 'block', 'tag')}.${out.changed(...posts ?? [])}.${kept && isByHand(kept) ? store.changed('place') : ''}.${sites.zone(space)}`;
  };
  const drafts = new Drafts(db, store, releases, sites, config, (post, lang) => {
    const whole = outside(cards.give(shelf.give(post, { draws: new Set() })));
    const { title, html, seo: { description } } = whole.texts[lang]!;
    // A site that is given files makes its page of the Markdown in them.
    const isFiled = sites.links(store.get('post', post.id)!.space).outlet !== null;
    return { title, html: isFiled ? shownBy(outside(shelf.whole(post.texts[lang]!), lang)) : html, description, publishedAt: whole.publishedAt, zone: sites.zone(store.get('post', post.id)!.space), shareImage: whole.shareImage, lang };
  });
  const exports = new Exports(store, texts, config, files);
  const sheets = new Sheets(store, releases, shelf, links, files, outside, config.origin, (space) => sites.zone(space));
  const unread = new UnreadEdits(store);
  const widgets = new Widgets(db, files, pages, config.origin, zip !== undefined);
  shelf.heights = (name) => widgets.known(name);
  const usage = new Usage(store, files);
  const guests = new Guests(db, store, texts, links, config.origin);
  const updates = new Updates(db, config, undefined, note);
  const auth = new Auth(db, config.origin, config.linkKey);
  const people = new People(store, auth);
  const prefs = new Preferences(db);
  const oauth = new OAuth(db, auth, config.origin, () => store.settings.name);
  const schedule = new Schedule(store, releases, (by, space) => {
    const member = isPerson(by) ? people.member(by) : auth.agents().find(({ name }) => name === by) ?? null;
    return member !== null && mayIn({ places: {}, ...member }, 'publish', space);
  });
  const guard = () => ({ 'Content-Security-Policy': appPolicy(sites.origins().join(' '), sites.cards().join(' ')), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  const lines = new Lines();
  interface End { me: Member; sight: Sight }
  /** Who is at the other end of a line, and what of the library is theirs. Looked up again when that changes. */
  const ends = new WeakMap<Line, End>();
  function endOf(line: Line): End | null {
    const known = ends.get(line);
    if (known) return known;
    const person = auth.personIn(line.session);
    const me = person && people.member(person);
    if (!me) return null;
    const end = { me, sight: new Sight(store, me) };
    ends.set(line, end);
    return end;
  }
  type Said = string | Uint8Array | null;
  /**
   * To every page that is connected, whatever of it is for the person there. Whoever sees everything is told the same,
   * which is made once, but for those who are `apart`. `now`: who does not wait for it, where not everybody is to hear it
   * at once.
   */
  function tell(make: (end: End) => FromServer | Said, { to = lines, but, apart, now }: { to?: Iterable<Line>; but?: (line: Line) => boolean; apart?: 'all' | ReadonlySet<string>; now?: (line: Line) => boolean } = {}): void {
    const said = new Map<string, Said>();
    for (const line of to) {
      const end = line.ready && !but?.(line) ? endOf(line) : null;
      if (!end) continue;
      const { id, spaces } = end.me;
      const who = spaces === null && apart !== 'all' && !apart?.has(id) ? '' : id;
      let message = said.get(who);
      if (message === undefined) {
        const made = make(end);
        message = made === null || typeof made === 'string' || made instanceof Uint8Array ? made : JSON.stringify(made);
        said.set(who, message);
      }
      if (message) line.send(message, now && !now(line));
    }
  }
  /** Whoever may see more than before may also have more to be reminded of. */
  const introduce = () => { tell(({ me }) => youAre(me), { apart: 'all' }); reminders.soon(); };
  const present = (presence: Presence) => tell(({ sight }) => (sight.post(presence.post) ? { type: 'presence', presence } : null));
  const youAre = (me: Member): FromServer => { const { id, may, without, spaces, places } = me; return { type: 'you', ...(db.counted ? { counted: true } : {}), you: { id, may, without, spaces, places, ...people.known(me), asks: Boolean(models.now) } }; };
  const photos = new Photos(config, db, lock);
  const models = new Models(db, config, lock);
  const likes = (person: string): FromServer => ({ type: 'prefs', prefs: prefs.of(person) });
  /** Every page of theirs that is open turns at once. Says what is wrong with it, or nothing. */
  const prefer = (person: string, set: Record<string, unknown>): string | null => {
    const trouble = prefs.set(person, set);
    if (!trouble) tell(({ me }) => (me.id === person ? likes(person) : null), { apart: new Set([person]) });
    return trouble;
  };

  /** To the others who have the same post open. Nobody else has a use for it: whoever opens one is told who is there. */
  function tellHere(line: Line, by: string, now: Whereabouts | null, was: Whereabouts | null): void {
    const [post, before] = [now, was].map((there) => (there?.body ? postOfBody(there.body) : null));
    const tellAt = (where: string, what: Whereabouts) => tell(({ me, sight }) => (me.id === by ? (db.counted ? { type: 'beside', line: line.id, body: what.body } : null) : !sight.post(where) ? null : { type: 'here', line: line.id, by, ...what }), { to: lines.at(where), but: (other) => other === line, apart: new Set([by]) });
    if (post) tellAt(post, now!);
    if (before && before !== post) tellAt(before, { body: null });
  }
  /** Those that have a post open which is not there for them, as one that they have just made and that comes after. */
  const early = new Map<Line, Whereabouts>();
  function hearHere(line: Line, { body, caret, board }: Whereabouts, { me, sight }: End): void {
    if (!line.ready) return;
    const was = line.here;
    const place = (value: unknown) => typeof value === 'string' && value.length <= CARET_LIMIT;
    const isOne = typeof body === 'string' && isBody(body);
    const post = isOne && sight.post(postOfBody(body)) ? postOfBody(body) : null;
    if (isOne && !post) early.set(line, { body }); else early.delete(line);
    // From now on it hears of every letter there, so it has to have those before.
    if (post && !lines.at(post).has(line)) {
      ink.settle();
      letters.open(line, post);
      for (const other of lines.at(post)) tellWhere(line, other, me, other.here!);
    }
    const before = was?.body ? postOfBody(was.body) : null;
    if (before && before !== post) for (const other of lines.at(before)) tellWhere(line, other, me, { body: null });
    const onBoard = boardHere(board);
    // One or the other: what is kept of a line stays small.
    lines.move(line, post ? { body, ...(onBoard ? { board: onBoard } : Array.isArray(caret) && caret.length === 2 && caret.every(place) ? { caret: [caret[0], caret[1]] } : {}) } : null);
    if (line.here || was) tellHere(line, me.id, line.here, was);
  }
  /** What of it is as it should be. Nothing where it names no board. */
  function boardHere(said: unknown): BoardHere | undefined {
    const { id, at, picked } = (typeof said === 'object' && said ? said : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/u.test(id)) return;
    const spot = Array.isArray(at) && at.length === 2 && at.every((one) => typeof one === 'number' && Math.abs(one) <= BOARD_FAR);
    // As many of what they hold as fit beside the rest.
    let room = PICKED_BYTES;
    const held = (Array.isArray(picked) ? picked : []).filter((one): one is string => typeof one === 'string' && one.length > 0 && one.length <= 80 && !(one in {}) && (room -= Buffer.byteLength(one) + 3) >= 0);
    return { id, ...(spot ? { at: [at[0], at[1]] as [number, number] } : {}), ...(held.length ? { picked: held } : {}) };
  }
  /** Where another one is. */
  function tellWhere(line: Line, other: Line, me: Member, where: Whereabouts): void {
    const by = other === line ? null : endOf(other)?.me.id;
    if (by && by !== me.id) line.send(JSON.stringify({ type: 'here', line: other.id, by, ...where } satisfies FromServer));
    else if (by && db.counted) line.send(JSON.stringify({ type: 'beside', line: other.id, body: where.body } satisfies FromServer));
  }
  /** The browser at the other end is gone. */
  function leave(line: Line): void {
    early.delete(line);
    ink.settle();
    if (!lines.delete(line) || !line.here) return;
    // They may have been shut out, so who it was is not asked for again.
    const by = ends.get(line)?.me.id ?? auth.personIn(line.session);
    if (by) tellHere(line, by, null, line.here);
  }
  /** What was written in texts, in one piece where a page can take that apart: with many who write and many more who watch, telling each of each would be all there is time for. */
  const letters = new Letters(lines, (all, to = lines) => {
    if (!all.length) return;
    const apart = new Map<Line, Set<Letter>>();
    for (const letter of all) for (const line of letter.but) { const some = apart.get(line); if (some) some.add(letter); else apart.set(line, new Set([letter])); }
    interface Piece { of: Set<Letter>; whole?: Uint8Array }
    const said = new Map<string, { theirs: Letter[]; pieces?: Piece[] }>();
    const parts = new Map<Letter, Uint8Array>();
    const partOf = (letter: Letter) => { const part = parts.get(letter) ?? partOfMany(letter.frame); parts.set(letter, part); return part; };
    for (const line of to) {
      const end = line.ready ? endOf(line) : null;
      if (!end) continue;
      const { me: { id, spaces }, sight } = end;
      const who = spaces === null ? '' : id;
      const same = said.get(who) ?? { theirs: all.filter(({ post }) => sight.post(post)) };
      said.set(who, same);
      const but = apart.get(line);
      if (!line.many || same.theirs.length < 2) { for (const letter of same.theirs) if (!but?.has(letter)) line.send(letter.frame); continue; }
      // Most who are told have written something of it themselves, and that is in one of the pieces only.
      for (const piece of same.pieces ??= inPieces(same.theirs, partOf).map((some): Piece => ({ of: new Set(some) }))) {
        const theirs = but && [...but].some((letter) => piece.of.has(letter)) ? [...piece.of].filter((letter) => !but.has(letter)) : null;
        if (!theirs) line.send(piece.whole ??= writeMany([...piece.of].map(partOf)));
        else if (theirs.length) line.send(writeMany(theirs.map(partOf)));
      }
    }
  });

  // First, so that a page has heard of a comment before it hears that an agent has.
  store.onActions((actions) => {
    // What it was made of is for whoever made it.
    const bare = actions.map(({ made: _, ...action }) => action);
    let whole: string | undefined;
    // Whoever has a post open sees what changes about it. In all other lists it may be there a moment later.
    const near = actions.map(({ model, record, set }) => lines.at(model === 'post' ? record : model === 'remark' ? store.get('remark', record)?.post ?? String(set.post) : ''));
    tell(({ me, sight }) => {
      const theirs = sight.actions(actions.some(({ by }) => by === me.id) ? actions : bare);
      if (theirs === bare) return whole ??= JSON.stringify({ type: 'sync', actions: bare } satisfies FromServer);
      return theirs.length ? { type: 'sync', actions: theirs } : null;
    }, { apart: new Set(actions.map(({ by }) => by)), now: (line) => near.some((there) => there.has(line)) });
    for (const [line, here] of [...early]) {
      const end = actions.some(({ record }) => record === postOfBody(here.body!)) && endOf(line);
      if (end) hearHere(line, here, end);
    }
  });
  store.onActions((actions) => {
    const tags = actions.filter(({ model, op, set }) => model === 'tag' && op === 'update' && AT_ONCE.some((field) => field in set)).map(({ record }) => record);
    if (tags.length) releases.pictured(tags);
    for (const { model, op, set, record } of actions) if (model === 'space' && op === 'update' && ['card', 'cardTheme', 'cardOver'].some((field) => field in set)) releases.recarded(record);
  });
  // Whoever sees a post is known to the others who do, and that is not the same in another space.
  store.onActions((actions) => { if (actions.some(({ model, op, set }) => op === 'update' && ((model === 'post' && 'space' in set) || (model === 'space' && 'kind' in set))) && people.some) introduce(); });
  const events = new Events(store, auth, people, config.origin, (states) => tell(({ sight }) => ({ type: 'agents', agents: sight.agents(states) })), reach, lines);
  const remarks = new Remarks(store, texts, people);
  const translator = new Translator(store, texts, remarks, models, (body) => { ink.settle(); return !gaps.has(body); });
  ghosts.returns = new Returns(store, texts, unread, remarks, config.origin);
  const once = new Once(db);
  const wants = new Wants(store.db, auth, (all) => { tell(({ me }) => (me.id === OWNER ? { type: 'wants', wants: all } : null), { apart: new Set([OWNER]) }); reminders.soon(); });
  const knocks = new Knocks(db, store, people, (all) => { tell(({ me }) => (me.id === OWNER ? { type: 'knocks', knocks: all } : null), { apart: new Set([OWNER]) }); reminders.soon(); });
  const reminders = new Reminders(db, store, auth, people, config.origin, (person) => prefs.of(person), () => wants.waiting(), () => knocks.waiting(), lines, calls);
  wants.onNews = () => events.nudge();
  // Whoever asked for it to go out, or an agent that sent it itself, hears how it went.
  releases.onSettled = ({ asker, by, post, kind, state, url, error }) => {
    const [name, down, good] = [asker ?? by, kind === 'unpublish', state === 'live'];
    if (isPerson(name)) return;
    wants.settled(name, down ? 'unpublish_post' : 'publish_post', store.get('post', post) ?? { id: post, title: '' }, good ? 'done' : 'failed',
      good ? JSON.stringify(down ? { unpublished: true, readers_have_it: false } : { published: true, readers_have_it: true, url }) : `${error ?? 'The site did not take it'}. retry_release sends it once more.`);
  };
  /** What each line heard of the trash last. That something happened there which is not theirs is not theirs to know either. */
  let heard = new WeakMap<Line, string>();
  const trashOf = (me: Member, all = store.trash()) => JSON.stringify({ type: 'trash', trash: people.trash(me, 'write', all) } satisfies FromServer);
  const tellTrash = (line: Line, said: string) => {
    if (heard.get(line) !== said) line.send(said);
    heard.set(line, said);
  };
  store.onTrash(() => {
    const all = store.trash();
    const theirs = new Map<string, string>();
    for (const line of lines) {
      const me = line.ready ? endOf(line)?.me : null;
      if (!me) continue;
      const said = theirs.get(me.id) ?? trashOf(me, all);
      theirs.set(me.id, said);
      tellTrash(line, said);
    }
  });
  const agents = new Agents(store, texts, releases, auth.agent, config, unread, present, photos, remarks, (by) => { const voice = people.voice(by); return 'name' in voice ? voice.name : by; }, drafts, exports, guests, sites, files, events, shelf, outlets, schedule, widgets, speech, notices, wants, links, words, {
    wear: (avatar) => { const taken = auth.setLook(OWNER, avatar); if (taken) introduce(); return taken; },
    likes: () => prefs.of(OWNER),
    prefer: (set) => prefer(OWNER, set),
    version: () => updates.look(),
    backups,
    usage,
  });
  // Whoever wrote it has it. What an agent did is shown wherever they are.
  store.onBody((change) => letters.add(change, !isPerson(change.by) && change.by !== 'server'));

  // --- The socket ------------------------------------------------------------------

  /** A device that was signed out hears nothing more. */
  const hangUp = (session: string | null) => { for (const line of lines) if (line.session === session) line.close(4401, 'signed out'); };

  const linesOf = (person: string) => [...lines].filter(({ session }) => auth.personIn(session) === person);
  /** What was theirs is no longer known, and they are told to go or to come back. */
  const shut = (which: Line[], code: number, reason: string) => { for (const line of which) { ends.delete(line); line.close(code, reason); } };

  function hear(line: Line, message: string | Uint8Array): void {
    try {
      if (typeof message === 'string') hearRecord(line, JSON.parse(message) as FromClient);
      else hearBody(line, message);
    } catch (error) {
      console.error('socket', error);
      line.close(1003);
    }
  }

  /** Texts of which something that was typed could not be put by, until their writers have sent it again. */
  const gaps = new Gaps();
  /** What was typed, where it does not go to the disk letter by letter. */
  const ink = new Ink<Line>(db.counted ? INK_MS : 0, (body, drops) => {
    for (const drop of drops) {
      const { from, by, parts, numbers } = drop;
      try {
        if (gaps.stop(body, drop)) throw new Error('What it was written after is not there.');
        const rev = store.write(body, parts.length > 1 ? Y.mergeUpdates(parts) : parts[0]!, by, from);
        gaps.came(body, drop);
        // The revision counts what others wrote before it, which one who has left the post was not told yet.
        letters.catchUp(from, body);
        for (const number of numbers) from.send(writeBody({ kind: BODY.ack, body, number, rev: rev ?? 0 }));
      } catch (error) {
        gaps.lost(body, drop);
        console.error('Not put by:', body, error);
        from.send(JSON.stringify({ type: 'stuck', of: body } satisfies FromServer));
      }
    }
  });

  /** All of it goes to the disk in one step. If that fails none of it was done, and nobody may be told of any of it. */
  function together(work: () => void): boolean {
    try {
      store.db.transaction(work)();
      return true;
    } catch (error) {
      console.error('Not put by together:', error);
      letters.undo((body) => store.revOf(body));
      heard = new WeakMap();
      return false;
    }
  }

  function hearRecord(line: Line, message: FromClient): void {
    const end = endOf(line);
    if (!end) return line.close(4401, 'signed out');
    const { me, sight } = end;
    // Nothing of what was typed matters to these.
    if (!['awake', 'ping', 'here'].includes(message.type)) ink.settle();
    const answer = (reply: FromServer) => line.send(JSON.stringify(reply));
    if (message.type === 'hello') {
      // Where nothing runs while nobody is here, this is the time for it.
      outlets.look();
      // A page of a later version stays open when somebody goes back to this one.
      if (message.blocks !== BLOCKS) {
        answer({ type: 'old' });
        line.close(4426, 'old');
        return;
      }
      line.ready = true;
      line.many = message.many === true;
      // Before anything is said of what there is.
      const { run } = store;
      const last = store.last();
      const has = Number(message.sync) || 0;
      const ours = message.db === store.id && has > 0;
      const strayed = ours && store.strayed({ run: message.run, sync: has, rev: Number(message.rev) || 0 });
      answer(youAre(me));
      answer(likes(me.id));
      if (ours && !strayed && people.current(me, has, message.reach)) {
        const { said, begun } = sight.missed(has);
        const whole = Number(message.whole) || 0;
        const bodies = sight.revisions(whole > 0 ? { whole, lacks: new Set(message.lacks), new: begun } : undefined);
        line.send(`{"type":"since","run":${JSON.stringify(run)},"sync":${last},"actions":${said},"bodies":${bodies}${whole > 0 ? `,"whole":${whole}` : ''}}`);
      } else line.send(`${JSON.stringify({ type: 'all', db: store.id, run, sync: last, records: sight.records(), ...(strayed ? { gone: sight.gone() } : {}) }).slice(0, -1)},"bodies":${sight.revisions()}}`);
      letters.join(line);
      answer({ type: 'agents', agents: sight.agents(events.greet()) });
      if (me.id === OWNER) { answer({ type: 'wants', wants: wants.waiting() }); answer({ type: 'knocks', knocks: knocks.waiting() }); }
      tellTrash(line, trashOf(me));
    } else if (message.type === 'ping') {
      // Somebody who looked at it still does.
      if (line.awake) reminders.awake(line, me.id, true);
      answer({ type: 'pong' });
    } else if (message.type === 'now') {
      // Nothing more: what was typed is on the disk by here.
    } else if (message.type === 'here') {
      hearHere(line, message, end);
    } else if (message.type === 'awake') {
      reminders.awake(line, me.id, message.is === true, message);
    } else if (message.type === 'tx') {
      let done: ReturnType<typeof store.apply>;
      try {
        const trouble = people.trouble(me, message.tx);
        done = trouble ? { refused: trouble } : store.apply(message.tx, me.id, people.clears(me, message.tx));
      } catch (error) {
        // A full disk is no reason to hang up: the page keeps it, and the rest may go through.
        console.error('Not put by:', message.tx.id, error);
        answer({ type: 'stuck', of: message.tx.id });
        return;
      }
      if ('refused' in done) answer({ type: 'refused', tx: message.tx.id, reason: done.refused });
      // One sent twice was told to everyone the first time.
      else answer({ type: 'sync', actions: sight.actions([done]) });
    }
  }

  function hearBody(line: Line, bytes: Uint8Array): void {
    const frame = readBody(bytes);
    const end = endOf(line);
    if (!end || !line.ready || !isBody(frame.body)) return;
    try {
      answerBody(line, frame, end);
    } catch (error) {
      console.error('Not put by:', frame.body, error);
      if (frame.kind === BODY.update && people.writes(end.me, frame.body)) {
        // What is no change at all leaves none missing.
        try { gaps.lost(frame.body, handsIn(frame.data)); } catch { /* It is told of below. */ }
      }
      line.send(JSON.stringify({ type: 'stuck', of: frame.body } satisfies FromServer));
    }
  }

  function answerBody(line: Line, frame: ReturnType<typeof readBody>, { me, sight }: { me: Member; sight: Sight }): void {
    const { kind, body } = frame;
    const post = postOfBody(body);
    // One they may not see is answered as one that is not there.
    const there = sight.post(post);
    const writes = people.writes(me, body);
    // One that was deleted while they wrote in it takes that in as any other does, to come back with it. They hear of
    // revision 0, which says that its post is gone: the page decides what becomes of it.
    const takes = there || writes;
    if (there && writes && kind === BODY.update && !frame.vector.length && !frame.by) {
      store.room(frame.data.length);
      if (ink.holds(body, line, me.id, frame.number, frame.data)) {
        letters.catchUp(line, body);
        letters.early(body, frame.data, me.id, line);
        return;
      }
    } else ink.settle();
    if (there && kind !== BODY.ask && !writes) line.send(JSON.stringify({ type: 'barred', body } satisfies FromServer));
    else store.whereItLies(post, () => {
      if (there && kind !== BODY.keep) letters.catchUp(line, body);
      if (kind === BODY.ask) {
        const { rev, state: kept } = takes ? store.body(body) : { rev: 0, state: Y.encodeStateAsUpdate(new Y.Doc()) };
        // Letters that were typed and deleted lie in it for a while, and are not for somebody who came later.
        const state = takes && sight.since(post) ? Y.encodeStateAsUpdate(store.docFrom(kept)) : kept;
        line.send(writeBody({
          kind: BODY.answer, body, rev: there ? rev : 0,
          data: frame.data.length ? Y.diffUpdate(state, frame.data) : state,
          vector: Y.encodeStateVectorFromUpdate(state),
        }));
      } else if (kind === BODY.update) {
        const hands = handsIn(frame.data);
        if (gaps.stop(body, hands)) throw new Error('What it was written after is not there.');
        const { rev, change, left } = !takes ? { rev: null } : frame.vector.length ? remarks.bringTogether(frame, me.id, line) : { rev: store.write(body, frame.data, me.id, line, frame.by) };
        gaps.came(body, hands);
        if (there && change) line.send(writeBody({ kind: BODY.update, body, rev: rev!, by: 'server', data: change }));
        line.send(writeBody({ kind: BODY.ack, body, number: frame.number, rev: there ? rev ?? 0 : 0, by: there && left ? 'left' : '' }));
      } else if (kind === BODY.keep) {
        if (takes) store.keepBoth(body, frame.data, me.id);
        line.send(writeBody({ kind: BODY.keep, body, by: frame.by }));
      }
    });
  }

  const whoIs = (request: Request): Member | null => {
    const person = auth.personOf(request);
    return person === null ? null : people.member(person);
  };

  return {
    config, pages, store, texts, words, links, sites, cards, songs, shelf, files, shapes, usage, outside, outlets, releases, ready, newcomers, given, drafts, exports, sheets, unread, widgets, guests, auth, people, oauth, photos, models, events, agents, schedule, speech, notices, reminders, wants, knocks, once, prefs, prefer, backups, remarks, updates, translator,
    lines, letters, ink, leave, hear, together, hangUp, linesOf, shut, introduce, whoIs, guard, atEdge: ground.kind === 'r2',
  };
}

export function createApp(config: Config, under: Under) {
  const house = build(config, under);
  const { guests, knocks, store, texts, words, links, releases, schedule, outlets, auth, people, agents, files, drafts, exports, sheets, widgets, events, speech, notices, reminders, wants, oauth, backups, remarks, updates, lines, letters, ink, leave, hear, together, whoIs, ready } = house;
  const { fetch: open, routes } = doors(house);

  function fetch<Taken>(request: Request, hold: Hold<Taken>): Response | Promise<Response | Taken> {
    // What many ask for does not have to look for its door.
    return (request.method === 'GET' ? ready.again(request) : null) ?? enter(request, hold);
  }
  async function enter<Taken>(request: Request, hold: Hold<Taken>): Promise<Response | Taken> {
    ink.settle();
    // A line is no answer to give, so it goes past the doors.
    if (new URL(request.url).pathname !== '/sync') return open(request, hold);
    if (!whoIs(request) || !auth.sameOrigin(request)) return no(401);
    return hold.upgrade(auth.sessionOf(request)!) ?? no(426);
  }

  return {
    config, store, texts, words, links, guests, knocks, releases, auth, people, agents, files, drafts, exports, sheets, widgets, speech, notices, reminders, wants, outlets, oauth, backups, remarks, updates, lines, leave, hear, together, fetch, routes,
    /** Before anybody comes in: files get this address, and what a stop cut short goes on. */
    resume: () => { moveIn(store, config.origin); store.sweep(); void files.mend().catch((error: unknown) => console.error('files', error)); releases.resume(); notices.resume(); reminders.resume(); events.resume(); },
    /** Before its database is closed while the process goes on. */
    close: () => { for (const line of [...lines]) { line.close(4409, 'closed'); leave(line); } ink.settle(); letters.stop(); releases.stop(); events.stop(); },
    /** When a post is to go out or somebody is to be reminded, and doing so once that is come. */
    get next() { const all = [schedule.next, reminders.next, events.next].filter((at) => at !== null); return all.length ? Math.min(...all) : null; },
    /** Each by itself: one that fails does not keep the others from their time. */
    keepTime: async () => {
      ink.settle();
      const wrong: unknown[] = [];
      for (const job of [() => reminders.run(), () => events.run(), () => outlets.look(), () => schedule.run()]) {
        try { await job(); } catch (error) { wrong.push(error); }
      }
      if (wrong.length) throw new AggregateError(wrong, 'Not all that was due got done');
    },
    /** Whether something is going on that no request waits for. */
    get busy() { return releases.busy || outlets.busy || files.busy || events.busy || speech.busy || notices.busy || reminders.busy; },
  };
}
