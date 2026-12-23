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
  /** Which text is open there. */
  here: Whereabouts | null;
  send(message: string | Uint8Array): void;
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

  /** The posts somebody has open, and at which lines. */
  get looking(): ReadonlyMap<string, ReadonlySet<Line>> { return this.open; }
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

const inOne = (body: string, { parts, by }: Wait, from = 0): Uint8Array => {
  const all = parts.slice(from).map(({ data }) => data);
  return writeBody({ kind: BODY.update, body, rev: parts.at(-1)!.rev, by, data: all.length > 1 ? Y.mergeUpdates(all) : all[0]! });
};

export interface Change { body: string; rev: number; by: string; data: Uint8Array; from: unknown }
/** What the others have not been told of yet. `had`: how many of these a line has already. */
interface Wait { parts: { rev: number; data: Uint8Array }[]; by: string; had: Map<unknown, number> }
const nothing = (by: string): Wait => ({ parts: [], by, had: new Map() });

/** Every line hears of the changes to a text in their order and of all of them, or it would take what it has for the whole. */
export class Letters {
  /** Texts that were changed a moment ago. */
  private waits = new Map<string, Wait>();
  private clock: ReturnType<typeof setTimeout> | undefined;

  /** `tell`: to whoever may see the post. */
  constructor(private lines: Lines, private tell: (post: string, frame: Uint8Array, but: (line: Line) => boolean, to?: Iterable<Line>) => void) {}

  /** `now`: nobody waits for this one, as for what an agent did. */
  add({ body, rev, by, data, from }: Change, now: boolean): void {
    const post = postOfBody(body);
    const near = this.lines.at(post);
    const frame = writeBody({ kind: BODY.update, body, rev, by, data });
    const wait = this.waits.get(body);
    if (wait && !now) {
      this.tell(post, frame, (line) => line === from, near);
      const all = wait.parts.push({ rev, data });
      wait.by = by;
      if ((wait.had.get(from) ?? 0) === all - 1) wait.had.set(from, all);
      return;
    }
    if (wait) this.pass(body, wait); else this.waits.set(body, nothing(by));
    this.tell(post, frame, (line) => line === from);
    this.clock ??= setTimeout(() => this.turn(), LATER_MS);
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
    this.tell(postOfBody(body), inOne(body, wait, had), () => false, [line]);
    wait.had.set(line, wait.parts.length);
  }
  /** The same with all of a post, before it is looked at. */
  open(line: Line, post: string): void { for (const body of this.waits.keys()) if (postOfBody(body) === post) this.catchUp(line, body); }

  private pass(body: string, wait: Wait): void {
    if (!wait.parts.length) return;
    const near = this.lines.at(postOfBody(body));
    for (const line of wait.had.keys()) if (this.lines.has(line as Line)) this.catchUp(line as Line, body);
    this.tell(postOfBody(body), inOne(body, wait), (line) => near.has(line) || wait.had.has(line));
    this.waits.set(body, nothing(wait.by));
  }
  /** A text that nothing came into meanwhile is quiet again. */
  private turn(): void {
    for (const [body, wait] of [...this.waits]) if (wait.parts.length) this.pass(body, wait); else this.waits.delete(body);
    this.clock = this.waits.size ? setTimeout(() => this.turn(), LATER_MS) : undefined;
  }

  /** What was undone is not told. `upTo`: how far a text is now. */
  undo(upTo: (body: string) => number): void {
    for (const [body, wait] of this.waits) {
      const parts = wait.parts.filter(({ rev }) => rev <= upTo(body));
      if (parts.length < wait.parts.length) this.waits.set(body, { ...wait, parts, had: new Map() });
    }
  }

  stop(): void { clearTimeout(this.clock); this.waits.clear(); }
}
