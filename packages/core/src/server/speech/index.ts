// Texts read out. Each stretch is made by itself and kept under what it was
// made of, so a change to a text costs only what was changed, and nothing is
// paid for twice. The keys stay in here: nobody is ever told one.

import { createHash } from 'node:crypto';

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { follow, mergeText } from '../../../../merge/src/index.ts';
import { offered, speak, SpeechError, type Wish as Said } from '../../../../speech/src/makers.ts';
import { joinMp3 } from '../../../../speech/src/sound.ts';
import { pronounced, secondsOf } from '../../../../speech/src/text.ts';
import { lineOf, LINES, MAKERS, newestOf, priceOf, VOICES, type Maker } from '../../../../speech/src/voices.ts';
import { bodyId, inLang, isKeptBack, langsOf, postOfBody, type Post } from '../../shared/model.ts';
import {
  NEW_CHOICE, OWNERS, partsOf, readChoice, STYLE_LIMIT, withChoice,
  type Audio, type Choice, type Reading, type SpeechSettings, type Spoken, type Trouble,
} from '../../shared/speech.ts';
import { beginningOf } from '../../shared/speech-begins.ts';
import { limited } from '../../../../speech/src/limit.ts';
import type { Config } from '../config.ts';
import type { Database } from '../db.ts';
import type { Files } from '../files.ts';
import type { Store } from '../store.ts';
import type { Texts } from '../text.ts';

type Wish = Required<Said>;

/** What stops a reading here, besides whoever reads. */
/** So many bytes of sound at most. */
const A_SECOND = 20_000;

class SpeechTrouble extends Error {
  constructor(readonly kind: Trouble['kind'], readonly said?: string) { super(said ?? kind); }
}

/** Whether there is enough to ask with. */
const isReady = ({ maker, models, voices, address }: Choice, keyed: boolean): boolean => (maker === 'custom' ? Boolean(address && models.custom && voices.custom) : keyed);

/** What was said about one stretch, and the last it was made as. */
interface Kept { source: string; own?: string; behind?: true; style?: string; skip?: true; last?: string }
interface Plan { voices: Partial<Record<Maker, string>>; style: string; parts: Kept[]; /** Of stretches that are gone, in case they come back. */ gone: Kept[] }
interface Take { key: string; name: string; seconds: number }
interface Whole { name: string; seconds: number; parts: string }

/** What can be said about one stretch. Its place alone does not say which it is while somebody writes. */
export interface PartChange { at: number; source: string; own?: string | null; style?: string; skip?: boolean }

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const AT_ONCE = 3;
const MOST_GONE = 60;
const MOST_TRIES = 30;
export const TRY_LIMIT = 500;
export const OWN_LIMIT = 5000;

const media = (name: string) => `/media/${name}`;
const says = ({ own, style, skip }: Kept) => own !== undefined || Boolean(style) || Boolean(skip);

export class Speech {
  private going = new Map<string, Promise<unknown>>();
  /** No more than a few at once: makers turn away whoever asks for all of it together. */
  private inTurn = limited(AT_ONCE);
  private looking = new Map<Maker, Promise<void>>();
  /** Texts being made at a post's own wish once it went out. */
  private following = 0;

  constructor(private db: Database, private store: Store, private texts: Texts, private files: Files, private config: Config) {}

  get busy(): boolean { return this.going.size > 0 || this.following > 0; }

  // --- What went wrong ---------------------------------------------------------------

  private troubleOf(body: string): Trouble | null {
    const row = this.db.query<{ trouble: string }, [string]>('SELECT trouble FROM speech_troubles WHERE body = ?').get(body);
    return row && JSON.parse(row.trouble) as Trouble;
  }
  /** How often something went wrong, so that what was begun before does not take back what was said since. */
  /** What went wrong last with each text. */
  private fails = new Map<string, Trouble>();
  private fail(body: string, trouble: Trouble): void { this.fails.set(body, trouble); this.db.query('INSERT OR REPLACE INTO speech_troubles (body, trouble) VALUES (?, ?)').run(body, JSON.stringify(trouble)); }
  private forgive(): void { this.db.query('DELETE FROM speech_troubles').run(); }

  // --- What was chosen --------------------------------------------------------------

  get choice(): Choice {
    const row = this.db.query<{ choice: string }, []>('SELECT choice FROM speech').get();
    return row ? withChoice(NEW_CHOICE, JSON.parse(row.choice) as Partial<Choice>) : NEW_CHOICE;
  }

  private key(maker: Maker): string { return this.db.query<{ key: string }, [string]>('SELECT key FROM speech_keys WHERE maker = ?').get(maker)?.key ?? ''; }

  get ready(): boolean { const { choice } = this; return isReady(choice, Boolean(this.key(choice.maker))); }

  settings(owner: boolean): SpeechSettings {
    const { choice } = this;
    return {
      owner, choice, ready: this.ready, models: this.models,
      keys: Object.fromEntries(MAKERS.map((maker) => [maker, Boolean(this.key(maker))])) as Record<Maker, boolean>,
      tries: this.db.query<{ id: number; text: string; voice: string; style: string; name: string; seconds: number }, [number]>('SELECT id, text, voice, style, name, seconds FROM speech_tries JOIN speech_takes ON take = key ORDER BY id DESC LIMIT ?').all(MOST_TRIES)
        .map(({ name, ...one }) => ({ ...one, url: media(name) })),
      spent: this.spent,
    };
  }

  /** Null when all of it was taken, or what was not. */
  async choose(input: Record<string, unknown>, owner: boolean): Promise<string | null> {
    if (!owner && OWNERS.some((field) => field in input)) return 'owner';
    if (typeof input.address === 'string') input = { ...input, address: input.address.trim().replace(/\/+$/u, '') };
    const read = readChoice(input);
    if ('bad' in read) return read.bad;
    const { address } = read.set;
    if (address && !this.config.ready && !await this.config.speech.mayAsk(address)) return 'inside';
    // Read after the address was looked up: something else may have been chosen meanwhile.
    const { choice } = this;
    const next = withChoice(choice, read.set);
    this.db.transaction(() => {
      this.db.query('DELETE FROM speech').run();
      this.db.query('INSERT INTO speech (choice) VALUES (?)').run(JSON.stringify(next));
      // The key to one place is not sent on to another.
      if (address !== undefined && URL.parse(address)?.origin !== URL.parse(choice.address)?.origin) this.setKey('custom', '');
    })();
    this.forgive();
    return null;
  }

  setKey(maker: Maker, key: string): void {
    this.db.query('DELETE FROM speech_keys WHERE maker = ?').run(maker);
    // Another key may have others to choose from.
    this.db.query('DELETE FROM speech_models WHERE maker = ?').run(maker);
    this.db.query('DELETE FROM speech_refusing').run();
    if (key) this.db.query('INSERT INTO speech_keys (maker, key) VALUES (?, ?)').run(maker, key);
    this.forgive();
  }

  // --- Which model ------------------------------------------------------------------------

  private offers(maker: Maker): { names: string[]; at: number } | null {
    const row = this.db.query<{ names: string; at: number }, [string]>('SELECT names, at FROM speech_models WHERE maker = ?').get(maker);
    return row && { names: JSON.parse(row.names) as string[], at: row.at };
  }

  /** Asks a maker what it has, unless it said so just now. Never by the clock: only when the settings are opened, or a model will not read. Where it does not say, what was known goes on. */
  async lookAround(maker = this.choice.maker, old = DAY): Promise<void> {
    const key = this.key(maker);
    const known = this.offers(maker);
    if (maker === 'custom' || !key || (known && Date.now() - known.at < old)) return;
    const work = this.looking.get(maker) ?? offered(maker, key, this.config.speech).then((names) => {
      // The key was changed meanwhile: this is the answer to another.
      if (this.key(maker) !== key) return;
      this.db.query('INSERT INTO speech_models (maker, names, at) VALUES (?, ?, ?) ON CONFLICT (maker) DO UPDATE SET names = excluded.names, at = excluded.at').run(maker, JSON.stringify(names ?? known?.names ?? []), names ? Date.now() : 0);
    }).finally(() => this.looking.delete(maker));
    this.looking.set(maker, work);
    await work;
  }

  /** Those that can read for what was chosen, the first one first. One that would not is left alone for a while: the one before it reads. */
  private readersOf(maker: Maker, model: string): string[] {
    const line = lineOf(maker, model);
    if (!line) return [model];
    const all = newestOf(line, this.offers(maker)?.names ?? null);
    const refusing = new Set(this.db.query<{ model: string }, [number]>('SELECT model FROM speech_refusing WHERE until >= ?').all(Date.now()).map((row) => row.model));
    const willing = all.filter((id) => !refusing.has(id));
    return willing.length ? willing : all;
  }

  get models(): SpeechSettings['models'] {
    const { maker } = this.choice;
    const names = this.offers(maker)?.names ?? null;
    return {
      lines: LINES[maker].map(({ id }) => ({ id, now: this.readersOf(maker, id)[0]! })),
      // The two newest of each: what is older is on its way out.
      fixed: LINES[maker].flatMap((line) => newestOf(line, names).slice(0, 2)),
    };
  }

  /** With the newest known of a line. Its maker is asked what else there is only when that one will not read: it may be gone, or not be for this key. */
  private async speak(wish: Wish, secret: string): ReturnType<typeof speak> {
    const { ready } = this.config;
    if (ready) {
      const sound = ready.read(wish.text, wish.voice);
      if (!sound) throw new SpeechTrouble('demo');
      return sound;
    }
    const read = (model: string) => speak({ ...wish, model }, secret, this.config.speech);
    const [first] = this.readersOf(wish.maker, wish.model);
    try {
      return await read(first!);
    } catch (error) {
      if (!lineOf(wish.maker, wish.model) || !(error instanceof SpeechError) || !['other', 'key'].includes(error.kind)) throw error;
      await this.lookAround(wish.maker, MINUTE);
      const other = this.readersOf(wish.maker, wish.model).find((id) => id !== first);
      if (!other) throw error;
      // Where that does not help either, it was not the model.
      const sound = await read(other).catch(() => { throw error; });
      this.db.query('INSERT OR REPLACE INTO speech_refusing (model, until) VALUES (?, ?)').run(first!, Date.now() + DAY);
      return sound;
    }
  }

  // --- What it costs --------------------------------------------------------------------

  /** Since the month began, as the clock of the makers has it. */
  private get spent(): { seconds: number; cost: number } {
    const row = this.db.query<{ seconds: number | null; cost: number | null }, [string]>('SELECT SUM(seconds) AS seconds, SUM(cost) AS cost FROM speech_spent WHERE at >= ?').get(new Date().toISOString().slice(0, 7));
    return { seconds: row?.seconds ?? 0, cost: row?.cost ?? 0 };
  }

  // --- One stretch -----------------------------------------------------------------------

  private voiceOf({ maker, voices }: Choice, own?: string): string {
    return own && (maker === 'custom' || VOICES[maker].some(({ id }) => id === own)) ? own : voices[maker];
  }
  private wish(choice: Choice, said: string, voice: string, style: string): Wish {
    return { maker: choice.maker, model: choice.models[choice.maker], address: choice.maker === 'custom' ? choice.address : '', voice, style: style.trim(), text: pronounced(said, choice.says) };
  }
  /** By the line and not by the model it had: a newer one must not make all that is there out of date, and be paid for again. */
  private keyOf = (wish: Wish): string => createHash('sha256').update(JSON.stringify([wish.maker, wish.model, wish.address, wish.voice, wish.style, wish.text])).digest('hex').slice(0, 32);
  private take = (key: string): Take | null => this.db.query<Take, [string]>('SELECT key, name, seconds FROM speech_takes WHERE key = ?').get(key);

  /** `again`: another reading of the same, in place of the one there is. */
  private async make(wish: Wish, by: string, body: string | null, again = false, stopped: () => boolean = () => false): Promise<Take | null> {
    const key = this.keyOf(wish);
    const there = again ? null : this.take(key);
    if (there) return there;
    const under = this.going.get(key) as Promise<Take | null> | undefined;
    if (under) return under;
    const work = this.inTurn(async () => {
      if (stopped()) return null;
      const { limit } = this.choice;
      const about = priceOf(wish.maker, wish.model, secondsOf(wish.text));
      if (limit && about !== null && this.spent.cost + about > limit) throw new SpeechTrouble('limit');
      const secret = this.key(wish.maker);
      if (!secret && wish.maker !== 'custom') throw new SpeechTrouble('missing');
      // Before it is paid for. Nothing else may take that room meanwhile, or it would have to be paid for once more.
      const letGo = this.files.hold(secondsOf(wish.text) * A_SECOND);
      if (!letGo) throw new SpeechTrouble('full');
      try {
        const { mp3, seconds } = await this.speak(wish, secret);
        const cost = priceOf(wish.maker, wish.model, seconds);
        const at = new Date().toISOString();
        // Paid for, wherever it ends up.
        this.db.query('INSERT INTO speech_spent (at, by, body, seconds, cost) VALUES (?, ?, ?, ?, ?)').run(at, by, body, seconds, cost);
        const name = await this.keep(mp3, letGo);
        this.db.query('INSERT INTO speech_takes (key, name, seconds, at) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET name = excluded.name, seconds = excluded.seconds, at = excluded.at').run(key, name, seconds, at);
        return { key, name, seconds };
      } finally { letGo(); }
    }).finally(() => this.going.delete(key));
    this.going.set(key, work);
    return work;
  }

  private async keep(mp3: Uint8Array, held?: () => void): Promise<string> {
    const url = await this.files.keepOwn('audio/mpeg', mp3, held).catch((error: Error) => { throw error.message === 'full' ? new SpeechTrouble('full') : new SpeechTrouble('other', 'The sound could not be kept'); });
    return url.slice('/media/'.length);
  }

  /** Reads out a line, to hear how it sounds. */
  async try({ text, voice, style }: { text: string; voice?: string; style?: string }, by: string): Promise<{ id: number } | { trouble: Trouble }> {
    const { choice } = this;
    const wish = this.wish(choice, text, this.voiceOf(choice, voice), (style ?? choice.style).slice(0, STYLE_LIMIT));
    try {
      const { key } = (await this.make(wish, by, null))!;
      // The same once more is no other try, but the last one again.
      this.db.query('DELETE FROM speech_tries WHERE take = ?').run(key);
      this.db.query('INSERT INTO speech_tries (take, text, voice, style, at) VALUES (?, ?, ?, ?, ?)').run(key, text, wish.voice, wish.style, new Date().toISOString());
      return { id: this.db.query<{ id: number }, []>('SELECT MAX(id) AS id FROM speech_tries').get()!.id };
    } catch (error) {
      return { trouble: this.asTrouble(error) };
    }
  }
  dropTry(id: number): void { this.db.query('DELETE FROM speech_tries WHERE id = ?').run(id); }

  private asTrouble(error: unknown): Trouble {
    if (error instanceof SpeechTrouble || error instanceof SpeechError) return { kind: error.kind, ...(error.said ? { said: error.said } : {}) };
    console.error('speech', error);
    return { kind: 'other' };
  }

  // --- A text -----------------------------------------------------------------------------

  private plan(body: string): Plan {
    const row = this.db.query<{ plan: string }, [string]>('SELECT plan FROM speech_plans WHERE body = ?').get(body);
    return row ? JSON.parse(row.plan) as Plan : { voices: {}, style: '', parts: [], gone: [] };
  }
  private save(body: string, plan: Plan): void {
    this.db.query('INSERT INTO speech_plans (body, plan) VALUES (?, ?) ON CONFLICT (body) DO UPDATE SET plan = excluded.plan').run(body, JSON.stringify(plan));
  }

  /** What was said about each stretch, brought to the text as it stands now. */
  private follow(plan: Plan, sources: string[]): Plan {
    if (sources.length === plan.parts.length && sources.every((source, at) => source === plan.parts[at]!.source)) return plan;
    const from = follow(plan.parts.map(({ source }) => source), sources);
    let gone = [...plan.parts.filter((part, at) => !from.includes(at) && says(part)), ...plan.gone];
    const parts = sources.map((source, at): Kept => {
      const was = from[at] === null ? gone.find((part) => part.source === source) : plan.parts[from[at]!];
      if (!was) return { source };
      gone = gone.filter((part) => part !== was);
      if (was.own === undefined || was.source === source) return { ...was, source };
      // Written for words that are others now: with what became of them, where that can be told.
      const own = mergeText(was.source, was.own, source);
      return own === null ? { ...was, source, behind: true } : own === source ? { ...was, source, own: undefined } : { ...was, source, own };
    });
    return { ...plan, parts, gone: gone.slice(0, MOST_GONE) };
  }

  private now(post: Post, lang: string, node = this.texts.read(this.store.doc(bodyId(post, lang)))) {
    const { choice } = this;
    const parts = partsOf(node, inLang(post, 'title', lang), choice.reads);
    const known = this.plan(bodyId(post, lang));
    const plan = this.follow(known, parts.map(({ source }) => source));
    const voice = this.voiceOf(choice, plan.voices[choice.maker]);
    // The narrower word goes last, and so goes before.
    const wishes = plan.parts.map(({ source, own, style }) => this.wish(choice, own ?? source, voice, [plan.style || choice.style, style].filter((one) => one?.trim()).join('\n')));
    return { choice, parts, plan, voice, wishes, moved: plan !== known };
  }

  reading(post: Post, lang: string): Reading {
    const body = bodyId(post, lang);
    const { choice, parts, plan, wishes, moved } = this.now(post, lang);
    if (moved) this.save(body, plan);
    let left = { parts: 0, seconds: 0, cost: 0 as number | null };
    let making = 0;
    const spoken = parts.map((part, at): Spoken => {
      const { own, behind, style = '', skip, last } = plan.parts[at]!;
      const key = this.keyOf(wishes[at]!);
      const made = this.take(key);
      const under = this.going.has(key);
      const heard = made ?? (last ? this.take(last) : null);
      const seconds = made?.seconds ?? secondsOf(wishes[at]!.text);
      if (under) making += 1;
      if (!made && !skip) left = { parts: left.parts + 1, seconds: left.seconds + seconds, cost: left.cost };
      return { ...part, own: own ?? null, behind: Boolean(behind), style, skip: Boolean(skip), stand: under ? 'making' : made ? 'made' : heard ? 'old' : 'none', url: heard && media(heard.name), seconds };
    });
    left.cost = priceOf(choice.maker, choice.models[choice.maker], left.seconds);
    const whole = left.parts ? null : this.whole(wishes.filter((_, at) => !plan.parts[at]!.skip));
    return {
      body, voice: plan.voices[choice.maker] ?? '', style: plan.style, parts: spoken, left, making,
      whole: whole && { url: media(whole.name), seconds: whole.seconds },
      trouble: this.troubleOf(body),
      readers: null,
    };
  }

  /** Null when it was taken, or what is wrong. */
  change(post: Post, lang: string, { voice, style, part }: { voice?: unknown; style?: unknown; part?: PartChange }): string | null {
    const body = bodyId(post, lang);
    const { choice, plan } = this.now(post, lang);
    if (voice !== undefined) {
      if (typeof voice !== 'string' || voice.length > 200 || (voice && this.voiceOf(choice, voice) !== voice)) return 'voice';
      plan.voices = { ...plan.voices, [choice.maker]: voice || undefined };
    }
    if (style !== undefined) {
      if (typeof style !== 'string' || style.length > STYLE_LIMIT) return 'style';
      plan.style = style;
    }
    if (part) {
      const near = plan.parts.map((one, at) => ({ one, at })).filter(({ one }) => one.source === part.source).sort((a, b) => Math.abs(a.at - part.at) - Math.abs(b.at - part.at))[0];
      if (!near) return 'gone';
      const next = { ...near.one };
      if (part.own !== undefined) {
        if (part.own !== null && (typeof part.own !== 'string' || part.own.length > OWN_LIMIT)) return 'own';
        // What says the same, or nothing, is not a wish.
        next.own = part.own === null || !part.own.trim() || part.own === part.source ? undefined : part.own;
        next.behind = undefined;
      }
      if (part.style !== undefined) {
        if (typeof part.style !== 'string' || part.style.length > STYLE_LIMIT) return 'style';
        next.style = part.style.trim() || undefined;
      }
      if (part.skip !== undefined) next.skip = part.skip === true || undefined;
      plan.parts = plan.parts.map((one, at) => (at === near.at ? next : one));
    }
    this.save(body, plan);
    return null;
  }

  /** Makes what is not there yet: all of it, or the stretches named. Goes on by itself. */
  start(post: Post, lang: string, by: string, { only, again = false }: { only?: number[]; again?: boolean } = {}): Promise<void> {
    const body = bodyId(post, lang);
    if (!this.ready) { this.fail(body, { kind: 'missing' }); return Promise.resolve(); }
    this.db.query('DELETE FROM speech_troubles WHERE body = ?').run(body);
    const { plan, wishes } = this.now(post, lang);
    const named = (at: number) => (only ? only.includes(at) : !plan.parts[at]!.skip);
    const lacks = wishes.map((wish) => !this.take(this.keyOf(wish)));
    const makes = wishes.filter((_, at) => named(at) && (lacks[at] || (again && only)));
    // All of it put together has to find room too, or what was paid for would never be heard as one.
    const whole = lacks.some((lack, at) => lack && !plan.parts[at]!.skip && !named(at)) ? [] : wishes.filter((_, at) => !plan.parts[at]!.skip);
    if (makes.length && !this.files.hasRoom([...makes, ...whole].reduce((sum, { text }) => sum + secondsOf(text), 0) * A_SECOND)) { this.fail(body, { kind: 'full' }); return Promise.resolve(); }
    let stop = false;
    const work = plan.parts.map(async (part, at) => {
      if (!named(at)) return;
      const wish = wishes[at]!;
      try {
        // Another reading, only of what was named: nobody means all of it.
        const made = await this.make(wish, by, body, again && Boolean(only), () => stop);
        if (made) this.remember(body, part.source, at, made.key);
      } catch (error) {
        // Whatever stopped this one stops the others too.
        stop = true;
        this.fail(body, this.asTrouble(error));
      }
    });
    return Promise.all(work).then(() => undefined);
  }

  /** So that it can still be heard once something about it is changed. */
  private remember(body: string, source: string, at: number, key: string): void {
    const post = this.store.get('post', postOfBody(body));
    const lang = body.split(':')[1] ?? post?.lang;
    if (!post || !lang) return;
    const { plan } = this.now(post, lang);
    const [near] = plan.parts.map((part, index) => ({ part, index })).filter(({ part }) => part.source === source).sort((a, b) => Math.abs(a.index - at) - Math.abs(b.index - at));
    if (!near) return;
    this.save(body, { ...plan, parts: plan.parts.map((part, index) => (index === near.index ? { ...part, last: key } : part)) });
  }

  // --- All of a text ------------------------------------------------------------------------

  /** By the takes it is put together from, so another reading of one makes another whole. */
  private wholeKey(wishes: Wish[]): { key: string; takes: Take[] } | null {
    const takes = wishes.map((wish) => this.take(this.keyOf(wish)));
    if (!takes.length || takes.includes(null)) return null;
    return { key: createHash('sha256').update(takes.map((take) => take!.name).join()).digest('hex').slice(0, 32), takes: takes as Take[] };
  }
  private whole(wishes: Wish[]): Whole | null {
    const known = this.wholeKey(wishes);
    return known && this.db.query<Whole, [string]>('SELECT name, seconds, parts FROM speech_wholes WHERE key = ?').get(known.key);
  }

  /** Puts together what is there in all its stretches. Asks nobody, and costs nothing. */
  async gather(post: Post, lang: string, node?: ProseMirrorNode): Promise<void> {
    const { plan, wishes } = this.now(post, lang, node);
    const known = this.wholeKey(wishes.filter((_, at) => !plan.parts[at]!.skip));
    if (!known || this.db.query('SELECT 1 FROM speech_wholes WHERE key = ?').get(known.key)) return;
    const key = `whole ${known.key}`;
    const body = bodyId(post, lang);
    const was = this.fails.get(body);
    const work = this.going.get(key) ?? this.inTurn(async () => {
      const sounds = await Promise.all(known.takes.map(async ({ name }) => {
        const file = await this.files.open(name);
        return file && new Uint8Array(await new Response(await file.stream()).arrayBuffer());
      }));
      if (sounds.includes(null)) {
        // A file that is gone can be made again; one that is only believed to be there cannot be heard.
        for (const [index, sound] of sounds.entries()) if (!sound) this.db.query('DELETE FROM speech_takes WHERE key = ?').run(known.takes[index]!.key);
        return;
      }
      const { mp3, seconds, times } = await joinMp3(sounds as Uint8Array[]);
      this.db.query('INSERT INTO speech_wholes (key, name, seconds, parts) VALUES (?, ?, ?, ?) ON CONFLICT (key) DO NOTHING').run(known.key, await this.keep(mp3), seconds, JSON.stringify(times));
    }).finally(() => this.going.delete(key));
    this.going.set(key, work);
    try {
      await work;
      if (was === this.fails.get(body)) this.db.query('DELETE FROM speech_troubles WHERE body = ?').run(body);
    } catch (error) {
      if (!(error instanceof SpeechTrouble)) throw error;
      this.fail(body, this.asTrouble(error));
    }
  }

  /** What goes out with a text: all of it as it stands, or nothing. Half a reading, or one of other words, helps nobody. */
  audio(post: Post, lang: string, node: ProseMirrorNode): Audio | null {
    const { parts, plan, wishes } = this.now(post, lang, node);
    const heard = parts.filter((_, at) => !plan.parts[at]!.skip);
    const whole = heard.length ? this.whole(wishes.filter((_, at) => !plan.parts[at]!.skip)) : null;
    if (!whole) return null;
    const round = (seconds: number) => Math.round(seconds * 100) / 100;
    return {
      url: new URL(media(whole.name), this.config.origin).href, seconds: round(whole.seconds),
      parts: (JSON.parse(whole.parts) as [number, number][]).map(([from, to], at) => ({ from: round(from), to: round(to), begins: beginningOf(heard[at]!.source) })),
    };
  }

  /** Makes all that a post lacks after it went out, and then says so. */
  followUp(post: Post, by: string, then: () => void): void {
    if (!this.choice.auto || !this.ready) return;
    this.following += 1;
    void Promise.all(langsOf(post).filter((lang) => !isKeptBack(post, lang)).map(async (lang) => { await this.start(post, lang, by); await this.gather(post, lang); }))
      .then(then).catch((error: unknown) => console.error('speech', error)).finally(() => { this.following -= 1; });
  }
}
