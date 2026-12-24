// What waits for a yes, an answer or a look, by post. For the page that shows it and for
// the server that reminds of it: they must not differ. How it is said is in Waiting.tsx.

import type { Permission } from './may.ts';
import { isBack, isPerson, type Job, type Post, type Remark, type Unread } from './model.ts';

/** An agent, a guest who goes by any name they like, or somebody else who writes here. `by`: as the log has them. */
export interface Caller { by: string; name: string; guest: boolean }
/** The last word in a thread, and where that is. */
interface Asking { caller: Caller; at: string; text: string; remark: string; body: string }
export type Need =
  /** A draft that somebody may not put out themselves. */
  | { kind: 'publish'; by: Caller[]; at: string }
  /** Its time came and it stayed in. */
  | { kind: 'late'; by: Caller[]; at: string }
  /** Threads in the margin where this person is to say something, the one that has waited longest first. */
  | { kind: 'answer'; by: Caller[]; at: string; threads: Asking[] }
  /** What agents did, until it is kept or taken back. */
  | { kind: 'changes'; by: Caller[]; at: string; unread: Unread }
  /** The day it was put off to. */
  | { kind: 'back'; by: Caller[]; at: string };

const agent = (name: string): Caller => ({ by: name, name, guest: false });
/** Each once. Two guests can go by one name, and are two. */
const each = (callers: Caller[]): Caller[] => [...new Map(callers.map((caller) => [`${caller.by}:${caller.name}`, caller])).values()];

export interface Among {
  posts: readonly Post[];
  remarks: readonly Remark[];
  /** The spaces for notes: nothing in one is put off. */
  notes: ReadonlySet<string>;
  today: string;
  isMe: (by: string) => boolean;
  nameOf: (by: string) => string;
  /** What nobody but somebody else can see to is not for this person. */
  may: (need: Permission, post: Post) => boolean;
}
/**
 * Whether a thread waits for one person. It does for whoever something in it was
 * put to, and otherwise for the people who talk in it: once somebody has answered
 * it is between them, and nobody else's to see to. Before that it is for
 * everybody. `said`: all of it, the oldest first.
 */
export function isFor(said: readonly Pick<Remark, 'by' | 'asks'>[], isMe: (by: string) => boolean): boolean {
  const last = said.at(-1)!;
  if (isMe(last.by)) return false;
  if (said.slice(said.findLastIndex(({ by }) => isMe(by)) + 1).some(({ asks }) => asks !== null && isMe(asks))) return true;
  if (last.asks !== null) return false;
  return said.some(({ by }) => isMe(by)) || !said.some(({ by }) => by !== last.by && (isPerson(by) || isPerson(last.by)));
}

/** By post, the most pressing first. A post nobody wants anything for is not in it. */
export function gather({ posts, remarks, notes, today, isMe, nameOf, may }: Among): Map<string, Need[]> {
  const answers = new Map<string, Remark[]>();
  for (const remark of remarks) if (remark.parent) answers.set(remark.parent, [...answers.get(remark.parent) ?? [], remark]);
  const waiting = new Map<string, (Asking & { need: Permission })[]>();
  for (const first of remarks) {
    if (first.parent || first.closed) continue;
    const said = [first, ...(answers.get(first.id) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))];
    if (!isFor(said, isMe)) continue;
    const { by, guest, createdAt: at, text } = said.at(-1)!;
    waiting.set(first.post, [...waiting.get(first.post) ?? [], { caller: { by, name: guest?.name ?? nameOf(by), guest: guest !== null }, at, text, remark: first.id, body: first.body,
      // A change nobody has said anything to is taken or left, and that takes as much as writing.
      need: said.length === 1 && (first.edit ?? first.wish) && first.asks === null ? 'write' : 'suggest' }]);
  }
  return new Map(posts.filter((post) => !post.archivedAt).flatMap((post) => {
    const threads = (waiting.get(post.id) ?? []).filter(({ need }) => may(need, post)).map(({ need: _, ...thread }) => thread).sort((a, b) => a.at.localeCompare(b.at));
    const needs: Need[] = [];
    if (post.due?.trouble && may('publish', post)) needs.push({ kind: 'late', by: [], at: post.due.at });
    if (post.asked && may('publish', post)) needs.push({ kind: 'publish', by: [agent(post.asked.by)], at: post.asked.at });
    if (threads.length) needs.push({ kind: 'answer', by: each(threads.map(({ caller }) => caller)), at: threads.at(-1)!.at, threads });
    if (post.unread && may('write', post)) needs.push({ kind: 'changes', by: post.unread.by.map(agent), at: post.unread.at, unread: post.unread });
    if (isBack(post, today) && !notes.has(post.space) && may('write', post)) needs.push({ kind: 'back', by: [], at: `${post.deferred}T00:00` });
    return needs.length ? [[post.id, needs] as const] : [];
  }));
}

/** What an agent did for one matter, with all it did that in. */
export interface Whole extends Job { key: string; posts: Post[] }
/** Those that went through several of these posts, the last one first. Two changes nobody gave a reason for are no more than that. */
export function wholes(posts: readonly Post[]): Whole[] {
  const all = new Map<string, Whole>();
  for (const post of posts) {
    for (const { by, why, at } of post.unread?.jobs ?? []) {
      const key = `${by}\n${why}`;
      const known = all.get(key);
      all.set(key, { key, by, why, at: known && known.at > at ? known.at : at, posts: [...known?.posts ?? [], post] });
    }
  }
  return [...all.values()].filter(({ why, posts: { length } }) => length > (why ? 1 : 2)).sort((a, b) => b.at.localeCompare(a.at));
}

/** How many rows they make in a list. */
export const countOf = (needs: Need[]): number => needs.reduce((sum, need) => sum + (need.kind === 'answer' ? need.threads.length : 1), 0);
const ORDER: Need['kind'][] = ['late', 'publish', 'answer', 'changes', 'back'];
/** Whose turn it is among posts: what presses most, and what came last. */
export const byNeed = (needs: ReadonlyMap<string, Need[]>) => (a: Post, b: Post): number => {
  const [one, other] = [needs.get(a.id)![0]!, needs.get(b.id)![0]!];
  return ORDER.indexOf(one.kind) - ORDER.indexOf(other.kind) || other.at.localeCompare(one.at);
};
