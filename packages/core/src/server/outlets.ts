// Sites that are built from files get theirs here: each post as a page in the
// site's repository, taken away again when the post is. One that Ghost runs has
// them as Ghost's own posts (`ghost.ts`). What was written is
// remembered, so that a post at a new address does not leave its old page
// behind, and nothing is touched that somebody else put there.

import { MAIN, type SpaceFields } from '../shared/model.ts';
import { former } from './addresses.ts';
import type { Shelf } from './blocks.ts';
import type { Cards } from './cards.ts';
import { Ghosts, GhostTrouble, isGhostKey, openGhost, type Ghost } from './ghost.ts';
import { canHide, frontTrouble, GENERATORS, isApart, isPlace, pagesOf, PROFILES, recognise, type Form, type Generator } from './pages.ts';
import { allOf } from './paid.ts';
import type { Published, PublishedText } from './release.ts';
import { commit, listed, nameOf, openRepo, RepoTrouble, type Changes, type Repo, type RepoField } from './repos.ts';
import type { Sites } from './sites.ts';
import { withAudio } from './speech/player.ts';
import type { Store } from './store.ts';
import { contentOf } from './out.ts';

export type Outlet = (Repo & Form) | Ghost;
export interface OutletInput { /** `ghost`, or left out to go by the key. */ host?: string; address?: string; branch?: string; key?: string; generator?: string; place?: string; front?: string }
export type OutletField = RepoField | 'generator' | 'place' | 'front';
export interface OutletRefusal { field: OutletField | null; error: string }

/** Between one look at Ghost and the next. */
const LOOK_MS = 2 * 60_000;

/** All of it, since Ghost holds back what is not for everybody. A reading of that would stand before the paywall, and stays here. */
const forGhost = (said: PublishedText, lang: string): PublishedText => (said.paid ? withAudio(allOf(said), null, lang, false) : said);

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export class Outlets {
  private last = new Map<string, Promise<unknown>>();
  private under = 0;
  get busy(): boolean { return this.under > 0; }

  constructor(private store: Store, private sites: Sites, private shelf: Shelf, private outside: <Of>(content: Of, lang?: string) => Of, private cards: Cards, private ghosts: Ghosts) {}

  /** Tries it before it is kept. What is left out is found out, or stays as it was. */
  async connect(space: string, input: OutletInput): Promise<OutletRefusal | null> {
    const before = this.sites.outlet(space);
    if (input.host === 'ghost' || isGhostKey(text(input.key)) || (!input.host && before?.host === 'ghost' && text(input.address).trim() === before.web)) return this.haunt(space, input, before);
    const was = before?.host === 'ghost' ? null : before;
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
      if (before && !same) this.forget(space);
      this.sites.setOutlet(space, { ...repo, generator, place, front });
      return null;
    } catch (error) {
      if (error instanceof RepoTrouble) return { field: error.field, error: error.message };
      throw error;
    }
  }

  /** The same for Ghost, which says itself where its posts are. */
  private async haunt(space: string, input: OutletInput, before: Outlet | null): Promise<OutletRefusal | null> {
    const was = before?.host === 'ghost' ? before : null;
    const address = text(input.address).trim() || was?.web || '';
    try {
      const { ghost, places } = await openGhost({ address, key: text(input.key).trim() || (was?.web === address ? was.key : '') });
      if (before && was?.api !== ghost.api) this.forget(space);
      this.sites.setOutlet(space, ghost);
      const now = this.sites.places(space);
      // What was set here is left alone: its readers may be somewhere else than Ghost.
      const free = !now.address || now.address === places.address;
      const said: Partial<SpaceFields> = free ? Object.fromEntries(Object.entries(places).filter(([name]) => !now[name as keyof typeof places])) : {};
      if (Object.keys(said).length) this.store.set('space', space, said);
      return null;
    } catch (error) {
      if (error instanceof GhostTrouble) return { field: error.field, error: error.message };
      throw error;
    }
  }

  /** The pages stay where they are: they are the site's. */
  leave(space: string): void {
    this.sites.setOutlet(space, null);
    this.forget(space);
  }

  private forget(space: string): void {
    this.store.db.query('DELETE FROM filed WHERE space = ?').run(space);
    this.ghosts.forget(space);
  }

  private async placeIn(repo: Repo, generator: Generator): Promise<string> {
    const { place, folders } = PROFILES[generator];
    if (!folders) return place;
    const there = new Set((await listed(repo, folders.in)).filter(({ type }) => type === 'dir').map(({ name }) => name));
    return place.replace(`/${folders.names[0]}/`, `/${folders.names.find((name) => there.has(name)) ?? folders.names[0]}/`);
  }

  /** Brings the pages of these posts to what is out now. Says what went wrong, or nothing. `asked`: for this very post, by somebody who hears what comes of it. */
  send(space: string, posts: string[], message: string, asked = false): Promise<string | null> {
    return this.inTurn(space, () => this.write(space, posts, message, asked));
  }

  /** One after another: each builds on what the one before left. */
  private inTurn<Of>(space: string, work: () => Promise<Of>): Promise<Of> {
    const next = (this.last.get(space) ?? Promise.resolve()).then(work, work);
    this.last.set(space, next);
    this.under += 1;
    return next.finally(() => { this.under -= 1; });
  }

  private async write(space: string, posts: string[], message: string, asked: boolean): Promise<string | null> {
    const outlet = this.sites.outlet(space);
    if (!outlet) return null;
    if (outlet.host === 'ghost') return this.writeGhost(space, outlet, posts, asked);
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
        const given = this.cards.give(JSON.parse(contentOf(db, post, row.content)) as Published);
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
    return hidden ? 'This site cannot hide posts from its lists' : null;
  }

  private async writeGhost(space: string, ghost: Ghost, posts: string[], asked: boolean): Promise<string | null> {
    let hidden = 0;
    const all = posts.map((post) => {
      const row = this.store.db.query<{ content: string }, [string, string]>('SELECT content FROM published WHERE post = ? AND space = ?').get(post, space);
      const given = row && this.cards.give(JSON.parse(contentOf(this.store.db, post, row.content)) as Published);
      // Ghost lists every post it shows.
      if (given?.visibility === 'unlisted') hidden += 1;
      return { post, out: given && given.visibility !== 'unlisted' ? this.outside(given) : null, whole: (lang: string) => this.outside(this.shelf.whole(forGhost(given!.texts[lang]!, lang)), lang), blocks: (lang: string) => this.shelf.inBlocks(allOf(given!.texts[lang]!).markdown) };
    });
    try {
      return await this.ghosts.write(space, ghost, all, asked) ?? (hidden ? 'This site cannot hide posts from its lists' : null);
    } catch (error) {
      console.error('ghost', error);
      return 'Ghost could not be written to';
    }
  }

  private looked = 0;
  /** Brings back what was changed in Ghost, now and then. */
  look(every = LOOK_MS): void {
    if (Date.now() - this.looked < every) return;
    this.looked = Date.now();
    for (const { id } of this.store.list('space')) {
      const outlet = this.sites.outlet(id);
      if (outlet?.host !== 'ghost') continue;
      void this.inTurn(id, () => this.ghosts.look(id, outlet)).catch((error: unknown) => { if (!(error instanceof GhostTrouble)) console.error('ghost', error); });
    }
  }

  /** Everything that is out, in one go. */
  async sendAll(space = MAIN): Promise<{ sent: number; error: string | null }> {
    const posts = this.store.db.query<{ post: string }, [string]>('SELECT post FROM published WHERE space = ?').all(space).map(({ post }) => post);
    return { sent: posts.length, error: posts.length ? await this.send(space, posts, `Bring ${posts.length} posts up to date`) : null };
  }
}
