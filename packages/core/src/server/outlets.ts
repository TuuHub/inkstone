// Sites that are built from files get theirs here: each post as a page in the
// site's repository, taken away again when the post is. What was written is
// remembered, so that a post at a new address does not leave its old page
// behind, and nothing is touched that somebody else put there.

import { MAIN } from '../shared/model.ts';
import { former } from './addresses.ts';
import type { Shelf } from './blocks.ts';
import type { Cards } from './cards.ts';
import { canHide, frontTrouble, GENERATORS, isApart, isPlace, pagesOf, PROFILES, recognise, type Form, type Generator } from './pages.ts';
import type { Published } from './release.ts';
import { commit, listed, nameOf, openRepo, RepoTrouble, type Changes, type Repo, type RepoField } from './repos.ts';
import type { Sites } from './sites.ts';
import type { Store } from './store.ts';

export type Outlet = Repo & Form;
export interface OutletInput { address?: string; branch?: string; key?: string; generator?: string; place?: string; front?: string }
export type OutletField = RepoField | 'generator' | 'place' | 'front';
export interface OutletRefusal { field: OutletField | null; error: string }

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export class Outlets {
  private last = new Map<string, Promise<unknown>>();
  private under = 0;
  get busy(): boolean { return this.under > 0; }

  constructor(private store: Store, private sites: Sites, private shelf: Shelf, private outside: <Of>(content: Of, lang?: string) => Of, private cards: Cards) {}

  /** Tries it before it is kept. What is left out is found out, or stays as it was. */
  async connect(space: string, input: OutletInput): Promise<OutletRefusal | null> {
    const was = this.sites.outlet(space);
    try {
      const address = text(input.address).trim() || was?.web || '';
      const repo = await openRepo({ address, branch: text(input.branch) || (was?.web === address ? was.branch : ''), key: text(input.key).trim() || (was?.web === address ? was.key : '') });
      const same = was?.web === repo.web ? was : null;
      if (input.generator && !GENERATORS.includes(input.generator as Generator)) return { field: 'generator', error: `One of ${GENERATORS.join(', ')}` };
      const generator = (input.generator as Generator | undefined) || same?.generator || recognise((await listed(repo)).map(({ name }) => name));
      const kept = same?.generator === generator ? same : null;
      const place = text(input.place).trim() || kept?.place || await this.placeIn(repo, generator);
      if (!isPlace(place)) return { field: 'place', error: 'A path with {slug} in it that ends in .md' };
      const front = text(input.front).trim() ? text(input.front) : kept?.front ?? PROFILES[generator].front;
      const trouble = frontTrouble(front);
      if (trouble) return { field: 'front', error: 'blank' in trouble ? `There is no {${trouble.blank}}` : trouble.yaml };
      // Another repository has none of what the one before was given.
      if (was && !same) this.store.db.query('DELETE FROM filed WHERE space = ?').run(space);
      this.sites.setOutlet(space, { ...repo, generator, place, front });
      return null;
    } catch (error) {
      if (error instanceof RepoTrouble) return { field: error.field, error: error.message };
      throw error;
    }
  }

  /** The pages stay where they are: they are the site's. */
  leave(space: string): void {
    this.sites.setOutlet(space, null);
    this.store.db.query('DELETE FROM filed WHERE space = ?').run(space);
  }

  private async placeIn(repo: Repo, generator: Generator): Promise<string> {
    const { place, folders } = PROFILES[generator];
    if (!folders) return place;
    const there = new Set((await listed(repo, folders.in)).filter(({ type }) => type === 'dir').map(({ name }) => name));
    return place.replace(`/${folders.names[0]}/`, `/${folders.names.find((name) => there.has(name)) ?? folders.names[0]}/`);
  }

  /** Brings the pages of these posts to what is out now. Says what went wrong, or nothing. */
  send(space: string, posts: string[], message: string): Promise<string | null> {
    // One after another: each builds on what the one before left.
    const next = (this.last.get(space) ?? Promise.resolve()).then(() => this.write(space, posts, message));
    this.last.set(space, next);
    this.under += 1;
    return next.finally(() => { this.under -= 1; });
  }

  private async write(space: string, posts: string[], message: string): Promise<string | null> {
    const outlet = this.sites.outlet(space);
    if (!outlet) return null;
    const { db } = this.store;
    const usual = this.store.settings.languages[0]!;
    const own = PROFILES[outlet.generator].files ?? [];
    const changes: Changes = new Map(own.map((file) => [file.path, file.text]));
    const mine = new Map(db.query<{ path: string; hash: string }, [string]>('SELECT path, hash FROM filed WHERE space = ?').all(space).map(({ path, hash }) => [path, hash]));
    let theirs: string[] = [];
    const owner = new Map<string, string>();
    const apart = Boolean(this.store.get('space', space)?.pages);
    let hidden = 0;
    try {
      for (const post of posts) {
        const row = db.query<{ content: string }, [string, string]>('SELECT content FROM published WHERE post = ? AND space = ?').get(post, space);
        if (!row) continue;
        const given = this.cards.give(JSON.parse(row.content) as Published);
        const out = this.outside(given);
        // Better on no page than in every list.
        if (out.visibility !== 'public' && !canHide(outlet.front) && !isApart(out, outlet.generator, apart)) { hidden += 1; continue; }
        for (const page of pagesOf({ ...out, former: former(db, space, out) }, outlet, usual, (_, lang) => this.outside(this.shelf.whole(given.texts[lang]!), lang), apart)) { changes.set(page.path, page.text); owner.set(page.path, post); }
      }
      for (const post of posts) {
        for (const { path } of db.query<{ path: string }, [string, string]>('SELECT path FROM filed WHERE space = ? AND post = ?').all(space, post)) if (!changes.has(path)) changes.set(path, null);
      }
      theirs = (await commit(outlet, changes, message, mine)).filter((path) => !own.some((file) => file.path === path));
      db.transaction(() => {
        for (const [path, text] of changes) {
          if (theirs.includes(path)) continue;
          if (text === null) db.query('DELETE FROM filed WHERE space = ? AND path = ?').run(space, path);
          else if (owner.has(path)) db.query('INSERT INTO filed (space, path, post, hash) VALUES (?, ?, ?, ?) ON CONFLICT (space, path) DO UPDATE SET post = excluded.post, hash = excluded.hash').run(space, path, owner.get(path)!, nameOf(text));
        }
      })();
    } catch (error) {
      if (error instanceof RepoTrouble) return error.message;
      console.error('outlet', error);
      return 'The repository could not be written to';
    }
    if (theirs.length) return `Somebody else wrote ${theirs[0]}: delete it there to have it from here`;
    return hidden ? 'This site cannot keep a post out of its lists' : null;
  }

  /** Everything that is out, in one go. */
  async sendAll(space = MAIN): Promise<{ sent: number; error: string | null }> {
    const posts = this.store.db.query<{ post: string }, [string]>('SELECT post FROM published WHERE space = ?').all(space).map(({ post }) => post);
    return { sent: posts.length, error: posts.length ? await this.send(space, posts, `Bring ${posts.length} posts up to date`) : null };
  }
}
