// What waits for a yes, an answer or a look, by post. How it is said is in Waiting.tsx.

import { isBack, type Job, type Post, type Remark, type Unread } from '../shared/model.ts';

/** An agent, a guest who goes by any name they like, or somebody else who writes here. `by`: as the log has them. */
export interface Caller { by: string; name: string; guest: boolean }
/** The last word in a thread, and where that is. */
interface Asking { caller: Caller; at: string; text: string; remark: string; body: string }
export type Need =
  /** A draft that somebody may not put out themselves. */
  | { kind: 'publish'; by: Caller[]; at: string }
  /** Its time came and it stayed in. */
  | { kind: 'late'; by: Caller[]; at: string }
  /** Threads in the margin where the last word is not this person's, the one that has waited longest first. */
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
}
/** By post, the most pressing first. A post nobody wants anything for is not in it. */
export function gather({ posts, remarks, notes, today, isMe, nameOf }: Among): Map<string, Need[]> {
  const last = new Map<string, Remark>();
  for (const remark of remarks) if (remark.parent && remark.createdAt > (last.get(remark.parent)?.createdAt ?? '')) last.set(remark.parent, remark);
  const waiting = new Map<string, Asking[]>();
  for (const first of remarks) {
    if (first.parent || first.closed) continue;
    const { by, guest, createdAt: at, text } = last.get(first.id) ?? first;
    if (isMe(by)) continue;
    waiting.set(first.post, [...waiting.get(first.post) ?? [], { caller: { by, name: guest?.name ?? nameOf(by), guest: guest !== null }, at, text, remark: first.id, body: first.body }]);
  }
  return new Map(posts.filter((post) => !post.archivedAt).flatMap((post) => {
    const threads = (waiting.get(post.id) ?? []).sort((a, b) => a.at.localeCompare(b.at));
    const needs: Need[] = [];
    if (post.due?.trouble) needs.push({ kind: 'late', by: [], at: post.due.at });
    if (post.asked) needs.push({ kind: 'publish', by: [agent(post.asked.by)], at: post.asked.at });
    if (threads.length) needs.push({ kind: 'answer', by: each(threads.map(({ caller }) => caller)), at: threads.at(-1)!.at, threads });
    if (post.unread) needs.push({ kind: 'changes', by: post.unread.by.map(agent), at: post.unread.at, unread: post.unread });
    if (isBack(post, today) && !notes.has(post.space)) needs.push({ kind: 'back', by: [], at: `${post.deferred}T00:00` });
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
