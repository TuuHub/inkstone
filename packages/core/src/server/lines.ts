// The lines to the browsers that are connected, and which of them have what
// open. Whoever looks at a post is told of every letter in it at once. The
// others get what came into it in one piece now and then: they are many, and
// it is only for the copy they keep.

import * as Y from 'yjs';

import { postOfBody } from '../shared/model.ts';
import { BODY, writeBody, type Whereabouts } from '../shared/protocol.ts';

/** One browser that is connected. */
export interface Line {
  /** What the others call it. */
  readonly id: string;
  readonly session: string;
  /** It said what it has, and hears of everything from then on. */
  ready: boolean;
  /** Its page can take letters apart that come in one piece. */
  many: boolean;
  /** Which text is open there. */
  here: Whereabouts | null;
  /** Until when somebody is taken to be looking at it. */
  awake: number;
  /** `later`: it may wait a moment for more to go with it. Nothing that is sent after it comes before it. */
  send(message: string | Uint8Array, later?: boolean): void;
  close(code: number, reason?: string): void;
}

const NOBODY: ReadonlySet<Line> = new Set();

const [BEGINS, ENDS] = ['{"type":"sync","actions":[', ']}'];
const isActions = (word: unknown): word is string => typeof word === 'string' && word.startsWith(BEGINS);
/** Words to one line in fewer: actions that follow one another are said in one breath. */
export function inFewer<Word>(words: Word[]): (Word | string)[] {
  const fewer: (Word | string)[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const from = at;
    while (at + 1 < words.length && isActions(words[from]) && isActions(words[at + 1])) at += 1;
    fewer.push(at === from ? words[at]! : `${BEGINS}${words.slice(from, at + 1).map((word) => String(word).slice(BEGINS.length, -ENDS.length)).join(',')}${ENDS}`);
  }
  return fewer;
}

export class Lines extends Set<Line> {
  /** Those that have something open, by its post. */
  private open = new Map<string, Set<Line>>();

  at(post: string): ReadonlySet<Line> { return this.open.get(post) ?? NOBODY; }

  /** One that was there before the server was may have something open already. */
  override add(line: Line): this {
    if (line.here) this.put(line, line.here);
    return super.add(line);
  }
  override delete(line: Line): boolean {
    if (line.here) this.take(line, line.here);
    return super.delete(line);
  }
  move(line: Line, here: Whereabouts | null): void {
    if (line.here) this.take(line, line.here);
    line.here = here;
    if (here) this.put(line, here);
  }

  private put(line: Line, { body }: Whereabouts): void {
    const post = body && postOfBody(body);
    if (!post) return;
    const there = this.open.get(post);
    if (there) there.add(line); else this.open.set(post, new Set([line]));
  }
  private take(line: Line, { body }: Whereabouts): void {
    const post = body && postOfBody(body);
    const there = post && this.open.get(post);
    if (there && there.delete(line) && !there.size) this.open.delete(post);
  }
}

/** So long the others wait for what comes into a text after the first change to it. */
const LATER_MS = 1000;
/** And so long for the first, as others may begin at the same moment. */
const SOON_MS = 10;
/** Whose time comes within this goes along: one message of many texts costs little more than one of one text. */
const ALONG_MS = 250;
/** Of no more texts than this at once, and after it for so many times as long as it took something else gets done. Who writes comes before who is told. */
const TEXTS = 100;
const RESTS = 8;

const inOne = (body: string, { parts, by }: Wait, from = 0): Uint8Array => {
  const some = parts.slice(from);
  return writeBody({ kind: BODY.update, body, number: Number(some.some(({ all }) => all)), rev: parts.at(-1)!.rev, by, data: some.length > 1 ? Y.mergeUpdates(some.map(({ data }) => data)) : some[0]!.data });
};

/** What is told of one text, to all `but` some. */
export interface Letter { post: string; frame: Uint8Array; but: Iterable<Line> }
export interface Change extends Part { body: string; by: string; from: unknown }
/** `all`: there is no more to the text than this. */
interface Part { rev: number; data: Uint8Array; all: boolean }
/** What the others have not been told of yet. `had`: how many of these a line has already. */
interface Wait { parts: Part[]; by: string; had: Map<unknown, number>; due: number }
const nothing = (by: string): Wait => ({ parts: [], by, had: new Map(), due: performance.now() + LATER_MS });

/** Every line hears of the changes to a text in their order and of all of them, or it would take what it has for the whole. */
export class Letters {
  /** Texts that were changed a moment ago, the one first whose time comes first. */
  private waits = new Map<string, Wait>();
  /** Those of them that were quiet until now, or that an agent wrote in. */
  private fresh = new Set<string>();
  private clock: ReturnType<typeof setTimeout> | undefined;
  private rests = 0;

  /** `tell`: to whoever may see the post, or to those of these. */
  constructor(private lines: Lines, private tell: (all: Letter[], to?: Iterable<Line>) => void) {}

  /** `now`: nobody waits long for this one, as for what an agent did. */
  add({ body, rev, by, data, all, from }: Change, now: boolean): void {
    const post = postOfBody(body);
    this.tell([{ post, frame: writeBody({ kind: BODY.update, body, number: Number(all), rev, by, data }), but: from ? [from as Line] : [] }], this.lines.at(post));
    const wait = this.waits.get(body) ?? nothing(by);
    const isFirst = !this.fresh.size;
    if (now || !this.waits.has(body)) this.fresh.add(body);
    this.waits.set(body, wait);
    if (isFirst && this.fresh.size) this.wind(SOON_MS);
    const parts = wait.parts.push({ rev, data, all });
    wait.by = by;
    if ((wait.had.get(from) ?? 0) === parts - 1) wait.had.set(from, parts);
  }

  /** Tells whoever looks at a text what is about to come into it. Once it has, they are told again, and only then how far the text is: until then it is of no revision. */
  early(body: string, data: Uint8Array, by: string, from: Line): void {
    const post = postOfBody(body);
    const there = this.lines.at(post);
    if (there.size > 1 || !there.has(from)) this.tell([{ post, frame: writeBody({ kind: BODY.update, body, rev: 0, by, data }), but: [from] }], there);
  }

  /**
   * A line that was just told how far each text is. What came before that is for it to ask for: written in by somebody
   * who was away, a text is brought together there, and is not to be added to first.
   */
  join(line: Line): void { for (const { parts, had } of this.waits.values()) had.set(line, parts.length); }

  /** Before a line is told anything else of a text. Whoever looks at it has it all. */
  catchUp(line: Line, body: string): void {
    const wait = this.waits.get(body);
    const had = wait?.had.get(line) ?? 0;
    if (!wait || had === wait.parts.length || this.lines.at(postOfBody(body)).has(line)) return;
    this.tell([{ post: postOfBody(body), frame: inOne(body, wait, had), but: [] }], [line]);
    wait.had.set(line, wait.parts.length);
  }
  /** The same with all of a post, before it is looked at. */
  open(line: Line, post: string): void { for (const body of this.waits.keys()) if (postOfBody(body) === post) this.catchUp(line, body); }

  /** What the others are to be told of a text now. Those who had some of it are told the rest at once. */
  private pass(body: string): Letter[] {
    this.fresh.delete(body);
    const wait = this.waits.get(body);
    if (!wait?.parts.length) { this.waits.delete(body); return []; }
    const post = postOfBody(body);
    const had = [...wait.had.keys()] as Line[];
    for (const line of had) if (this.lines.has(line)) this.catchUp(line, body);
    this.waits.delete(body);
    this.waits.set(body, nothing(wait.by));
    // Where all have it already, as where all who are connected look at it, it is not put together for nobody.
    let frame: Uint8Array | undefined;
    return [{ post, get frame() { return frame ??= inOne(body, wait); }, but: [...this.lines.at(post), ...had] }];
  }
  /** A text that nothing came into meanwhile is quiet again. */
  private turn(): void {
    const start = performance.now();
    const some = [...this.fresh].slice(0, TEXTS);
    for (const [body, { due }] of this.waits) {
      if (some.length >= TEXTS || due > start + ALONG_MS) break;
      if (!this.fresh.has(body)) some.push(body);
    }
    this.tell(some.flatMap((body) => this.pass(body)));
    const end = performance.now();
    this.rests = end + (end - start) * RESTS;
    const [next] = this.waits.values();
    if (next) this.wind(this.fresh.size ? 0 : next.due - end);
  }
  private wind(ms: number): void {
    clearTimeout(this.clock);
    this.clock = setTimeout(() => this.turn(), Math.max(ms, this.rests - performance.now()));
  }

  /** What was undone is not told. `upTo`: how far a text is now. */
  undo(upTo: (body: string) => number): void {
    for (const [body, wait] of this.waits) {
      const parts = wait.parts.filter(({ rev }) => rev <= upTo(body));
      if (parts.length < wait.parts.length) this.waits.set(body, { ...wait, parts, had: new Map() });
    }
  }

  stop(): void { clearTimeout(this.clock); this.waits.clear(); this.fresh.clear(); }
}
