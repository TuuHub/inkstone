// Posts that go out by themselves at a time somebody chose. What goes out is the
// post as it stands then, so whoever may not publish must not get words out by
// changing one that is waiting: after them it stays until somebody has agreed.

import { isPerson, outward, postOfBody, type Post } from '../shared/model.ts';
import type { Issue } from '../shared/checks.ts';
import type { Releases } from './release.ts';
import type { Store } from './store.ts';

/** How long half a sentence is waited for. */
const PATIENCE_MS = 2 * 60_000;
const SOON_MS = 5_000;
/** Between one try that went wrong and the next. After the last the post says so. */
const WAITS_MS = [1, 2, 4, 8].map((minutes) => minutes * 60_000);

interface Choice { post: string; by: Set<string> }

export class Schedule {
  /** When there is something to do, if ever. Whoever keeps the time looks here. */
  next: number | null = null;
  private running = false;
  /** Those a time is being chosen for right now, and who changed them meanwhile. */
  private choosing = new Set<Choice>();
  /** The one that is going out right now, and whose words in it are to be looked at again after all. */
  private going: { post: string; doubted: Set<string> } | null = null;

  /** `lets`: whether somebody may publish what is in this space, as things are now. */
  constructor(private store: Store, private releases: Releases, private lets: (by: string, space: string) => boolean) {
    store.onActions((actions) => {
      const mine = actions.filter(({ model, op, set }) => model === 'post' && (op === 'delete' || Object.keys(set).length));
      for (const { record, op, set, by } of mine) {
        const post = store.get('post', record);
        if (op === 'delete' || set.archivedAt || set.due === null) this.forget(record);
        if (post && Object.keys(set).some((field) => field in outward(post))) this.noted(record, by);
        if (!post?.due || 'due' in set) continue;
        if (post.archivedAt || store.kindOf(post) !== 'site') this.cancel(record);
        else if (Object.keys(set).some((field) => field in outward(post))) this.touched(post, by);
      }
      if (mine.some(({ op, set }) => op === 'delete' || 'due' in set)) this.count();
      // A tag goes out with a post, by the name it has then.
      for (const { model, record, op, set, by } of actions) {
        if (model !== 'tag' || op !== 'update' || !Object.keys(set).some((field) => /^(?:name|slug)(?::|$)/u.test(field))) continue;
        for (const post of store.list('post')) if (post.tags.includes(record)) { this.noted(post.id, by); if (post.due) this.touched(post, by); }
      }
    });
    store.onBody(({ body, by }) => {
      this.noted(postOfBody(body), by);
      const post = store.get('post', postOfBody(body));
      if (post?.due) this.touched(post, by);
    });
    this.count();
  }

  private waiting(): (Post & { due: NonNullable<Post['due']> })[] {
    return this.store.list('post').filter((post): post is Post & { due: NonNullable<Post['due']> } => Boolean(post.due && !post.due.trouble));
  }
  private noted(post: string, by: string): void { for (const one of this.choosing) if (one.post === post) one.by.add(by); }
  private isChosen = (post: string): boolean => [...this.choosing].some((one) => one.post === post);
  private count(soonest = 0): void {
    const all = this.waiting().map(({ due }) => Date.parse(due.again ?? due.at));
    this.next = all.length ? Math.max(soonest, Math.min(...all)) : null;
  }

  private touched(post: Post, by: string): void {
    const { due, id, space } = post;
    if (!due || by === 'server' || due.held.includes(by) || this.lets(by, space)) return;
    this.store.set('post', id, { due: { ...due, held: [...due.held, by] } });
  }

  /** A time taken back, or one chosen later, wins over a choice still waiting on others. */
  private forget(id: string, before?: Choice): void {
    for (const one of this.choosing) {
      if (one === before) break;
      if (one.post === id) this.choosing.delete(one);
    }
  }

  /** Null for what never goes out. */
  async set(id: string, at: string, by: string, still: (post: Post) => boolean = () => true): Promise<{ at: string } | { issues: Issue[] } | { past: true } | null> {
    const before = this.store.get('post', id);
    const time = Date.parse(at);
    if (!before) return null;
    if (!(time > Date.now()) || time > Date.UTC(9999, 0)) return { past: true };
    // Whoever chooses has not seen what is written from here on.
    const meanwhile = { post: id, by: new Set<string>() };
    this.choosing.add(meanwhile);
    try {
      await this.releases.ready(before);
      if (!this.choosing.has(meanwhile)) return null;
      const post = this.store.get('post', id);
      if (!post || !still(post) || post.space !== before.space || post.archivedAt || this.store.kindOf(post) !== 'site') return null;
      const issues = this.releases.check(post).filter(({ level }) => level === 'stop');
      if (issues.length) return { issues };
      const due = { at: new Date(time).toISOString(), by, held: [...meanwhile.by].filter((one) => one !== 'server' && !this.lets(one, post.space)), trouble: null };
      this.store.set('post', id, { due, asked: null, deferred: '' }, by);
      this.forget(id, meanwhile);
      return { at: due.at };
    } finally { this.choosing.delete(meanwhile); }
  }

  cancel(id: string, by = 'server'): void {
    if (this.store.get('post', id)?.due) this.store.set('post', id, { due: null }, by);
    else this.forget(id);
  }

  /** Somebody who may publish has looked at what agents did to it, or at what one of them did. */
  agree(id: string, by?: string): void {
    const stays = (one: string) => (by === undefined ? isPerson(one) : one !== by);
    // Also where a time is being chosen, or the post is on its way: what is changed from here on counts anew.
    const under = [...[...this.choosing].filter(({ post }) => post === id).map((one) => one.by), ...(this.going?.post === id ? [this.going.doubted] : [])];
    for (const names of under) for (const one of names) if (!stays(one)) names.delete(one);
    const due = this.store.get('post', id)?.due;
    if (due?.held.length) this.store.set('post', id, { due: { ...due, held: due.held.filter(stays) } });
  }

  /** They would rather look at what this one did again. */
  doubt(id: string, by: string): void {
    const post = this.store.get('post', id);
    if (!post) return;
    this.noted(id, by);
    if (this.going?.post === id) this.going.doubted.add(by);
    this.touched(post, by);
  }

  /** Costs nothing while it is nobody's time. */
  async run(now = Date.now()): Promise<void> {
    if (this.running || this.next === null || now < this.next) return;
    this.running = true;
    let soonest = 0;
    try {
      for (const post of this.waiting().sort((a, b) => a.due.at.localeCompare(b.due.at))) {
        if (Date.parse(post.due.at) > now) break;
        // The ones before it took their time, and it may be another by now.
        const wait = await this.send(post.id, now);
        if (wait) soonest = now + wait;
      }
    } finally {
      this.running = false;
      this.count(soonest);
    }
  }

  /** How long until it should be tried again, or 0. */
  private async send(id: string, now: number): Promise<number> {
    const post = this.store.get('post', id);
    const due = post?.due;
    if (!due || due.trouble || Date.parse(due.again ?? due.at) > now) return 0;
    // Somebody is at choosing another time, and that is the one that counts.
    if (this.isChosen(id)) return SOON_MS;
    /** Its time as it is now, unless that was taken back or somebody chose another. */
    const same = () => { const is = this.store.get('post', id)?.due; return is?.at === due.at && is.by === due.by && !is.trouble ? is : null; };
    const may = () => { const is = this.store.get('post', id); return Boolean(is && this.lets(due.by, is.space)); };
    const fail = (trouble: 'changed' | 'issues' | 'right' | 'failed') => { const is = same(); if (is) this.store.set('post', id, { due: { ...is, trouble } }); return 0; };
    if (!may()) return fail('right');
    if (due.held.length) return fail('changed');
    if (this.store.busy(id, '') && now - Date.parse(due.at) < PATIENCE_MS) return SOON_MS;
    const going = this.going = { post: id, doubted: new Set<string>() };
    // What is written from here on is not in what goes out. What was there already, and is doubted now, is.
    const isDoubted = () => Boolean(same()?.held.some((by) => going.doubted.has(by)));
    try {
      const went = await this.releases.publish(id, due.by, {}, () => same() !== null && may() && !this.isChosen(id) && !isDoubted());
      if (!went) { if (!may()) return fail('right'); if (this.isChosen(id)) return SOON_MS; if (isDoubted()) return fail('changed'); if (same()) this.cancel(id); }
      else if ('issues' in went) return fail('issues');
      return 0;
    } catch (error) {
      console.error('schedule', id, error);
      const is = same();
      if (!is) return 0;
      // Kept with the post: whoever keeps the time may have forgotten all else by the next try.
      const wait = WAITS_MS[is.tries ?? 0];
      if (wait === undefined) return fail('failed');
      this.store.set('post', id, { due: { ...is, tries: (is.tries ?? 0) + 1, again: new Date(now + wait).toISOString() } });
      return 0;
    } finally { this.going = null; }
  }
}
