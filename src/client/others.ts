// Who else has a text open, and where in it they are. Nothing here is kept.

import { postOfBody } from '#core/shared/model.ts';
import type { BoardHere, Caret, Whereabouts } from '#core/shared/protocol.ts';
import type { Here, Sync } from './sync/sync.ts';

export interface Other { line: string; by: string; body: string; caret?: Caret; board?: BoardHere; /** Counts up as they move in the text. */ moves: number }

/** Colours that are told apart at a glance, on a light page and a dark one. */
const HUES = [255, 25, 150, 310, 65, 200, 345, 110];
/** The same for a person wherever they are, and different for people who came one after the other. */
export const hueOf = (by: string, people: Record<string, string> | undefined): number => HUES[Math.max(0, Object.keys(people ?? {}).indexOf(by)) % HUES.length]!;

/** Not every letter, and not every step of a pointer: the others look at it ten times a second. */
const TELL_MS = 100;
const NONE: Other[] = [];

export class Others {
  private lines = new Map<string, Other>();
  private listeners = new Set<() => void>();
  /** Those who also hear of every move on a board. */
  private watchers = new Set<() => void>();
  private lists = new Map<string, Other[]>();
  private boards = new Map<string, Other[]>();
  private mine: Whereabouts = { body: null };
  /** The board this page has open, in the text it is kept in. */
  private held: { body: string; board: BoardHere } | null = null;
  private told = '';
  private timer = 0;
  private up = false;

  constructor(private sync: Sync) {
    sync.onHere((here) => this.hear(here));
    sync.isSeen = (body) => this.in(postOfBody(body)).length > 0;
    sync.subscribe(() => {
      const up = !['starting', 'offline', 'signed-out'].includes(sync.status);
      if (up === this.up) return;
      this.up = up;
      // Whoever is still there says so again, and so does this page.
      if (up) { this.told = ''; this.tell(); } else if (this.lines.size) { this.lines.clear(); this.changed(); }
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  subscribeBoards = (listener: () => void): (() => void) => {
    this.watchers.add(listener);
    return () => this.watchers.delete(listener);
  };
  private changed(): void {
    this.lists.clear();
    for (const listener of this.listeners) listener();
    this.moved();
  }
  private moved(): void {
    this.boards.clear();
    for (const listener of this.watchers) listener();
  }

  /** In a post, whichever of its languages they have open. The same list until something changes. */
  in(post: string): Other[] {
    const there = this.lists.get(post) ?? [...this.lines.values()].filter(({ body }) => postOfBody(body) === post);
    this.lists.set(post, there.length ? there : NONE);
    return this.lists.get(post)!;
  }

  /** On one board of a text. The same list until something changes. */
  on(body: string, board: string): Other[] {
    const key = `${body} ${board}`;
    const there = this.boards.get(key) ?? [...this.lines.values()].filter((other) => other.body === body && other.board?.id === board);
    this.boards.set(key, there.length ? there : NONE);
    return this.boards.get(key)!;
  }

  private hear({ line, by, body, caret, board }: Here): void {
    const was = this.lines.get(line);
    if (!body) {
      if (this.lines.delete(line)) this.changed();
      return;
    }
    const went = !was || was.body !== body || String(was.caret) !== String(caret);
    this.lines.set(line, { line, by, body, caret, board, moves: (was?.moves ?? 0) + (went ? 1 : 0) });
    // A pointer on a board is nothing to what draws the text and the page around it.
    if (went) this.changed(); else this.moved();
    // Somebody new wants to know where this page is.
    if (!was) this.tell();
  }

  /** The text that is open here, until it is let go. */
  open(body: string): () => void {
    this.mine = { body };
    this.tell();
    return () => { if (this.mine.body === body) { this.mine = { body: null }; this.tell(); } };
  }
  /** Where the caret is in it, or nothing while it is not being written in. */
  move(body: string, caret: Caret | undefined): void {
    if (this.mine.body !== body) return;
    this.mine = { body, caret };
    this.soon();
  }
  /** Where this page is on a board of a text, or null when it leaves the board. */
  board(body: string, board: BoardHere | null): void {
    if (board) { this.held = { body, board }; this.soon(); } else if (this.held?.body === body) { this.held = null; this.tell(); }
  }
  private soon(): void {
    this.timer ||= window.setTimeout(() => { this.timer = 0; this.tell(); }, TELL_MS);
  }
  private tell(): void {
    // A board lies over the page, and is what is looked at.
    const body = this.held?.body ?? this.mine.body;
    const caret = this.mine.body === body ? this.mine.caret : undefined;
    // With nobody to see it, it is enough to say that this page is there.
    const seen = body !== null && this.in(postOfBody(body)).some((other) => other.body === body);
    const now: Whereabouts = !seen ? { body } : this.held ? { body, board: this.held.board } : caret ? { body, caret } : { body };
    const said = JSON.stringify(now);
    if (said === this.told || !this.up) return;
    this.told = said;
    this.sync.tellHere(now);
  }
}
