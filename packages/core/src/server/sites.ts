// The sites that posts go out to. Where a post ends up is part of its space,
// which every browser has. What is kept here stays here: the address that is
// called when something changes, and the key that this server and the site know
// each other by. The first site may have both from the environment instead.

import { timingSafeEqual } from 'node:crypto';

import { MAIN, OWNER, type Space } from '../shared/model.ts';
import { placesOf } from '../shared/says.ts';
import { secret } from './auth.ts';
import type { Config } from './config.ts';
import { heardAt, heardFrom } from './face.ts';
import type { Outlet } from './outlets.ts';
import type { Form } from './pages.ts';
import type { Heard } from './says.ts';
import type { Store } from './store.ts';

/** What the owner is shown: enough to tell one from another. */
export interface SiteLinks { space: string; hook: string | null; key: boolean; /** Set here, so it can be taken away here. */ own: { hook: boolean; key: boolean }; /** The repository its pages go to. */ outlet: (Omit<Form, 'generator'> & { generator: string; address: string; branch: string }) | null; /** Where its Ghost is. */ ghost: string | null }

interface Row { space: string; hook: string | null; key: string | null; /** The keys, as JSON. The last one made is also `key`. */ ring: string | null; outlet: string | null }
/** `used`: whether the site ever came with it. `until`: when it stops, once a later one was used. */
interface Key { key: string; used: boolean; until: number | null }

/** How long an old key goes on after the new one was first used: a site may run in more than one place. */
const OVERLAP_MS = 24 * 60 * 60_000;
const KEPT = 5;

const same = (a: string, b: string) => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

/** A deploy hook is a secret in itself, so only whose it is is said. */
const hint = (hook: string) => new URL(hook).host;

export class Sites {
  constructor(private store: Store, private config: Config, private listen = { at: (file: string) => heardAt(file), from: (site: string) => heardFrom(site) }) {}

  private row(space: string): Row | null {
    return this.store.db.query<Row, [string]>('SELECT * FROM sites WHERE space = ?').get(space);
  }

  private put(space: string, set: Partial<Omit<Row, 'space'>>): void {
    const { hook, key, ring, outlet } = { hook: null, key: null, ring: null, outlet: null, ...this.row(space), ...set };
    this.store.db.query('INSERT INTO sites (space, hook, key, ring, outlet) VALUES (?, ?, ?, ?, ?) ON CONFLICT (space) DO UPDATE SET hook = excluded.hook, key = excluded.key, ring = excluded.ring, outlet = excluded.outlet').run(space, hook, key, ring, outlet);
  }

  /** Whether anybody hears of it when something goes out. A site can also look by itself. */
  hears(space: string): boolean { return this.hook(space) !== null || this.outlet(space) !== null; }

  /** Every key that opens, the last one made first. */
  private ring(space: string): Key[] {
    const row = this.row(space);
    if (row?.ring) return (JSON.parse(row.ring) as Key[]).filter(({ until }) => until === null || until > Date.now());
    const key = row?.key ?? (space === MAIN ? this.config.siteToken : null);
    return key === null ? [] : [{ key, used: true, until: null }];
  }

  /** The space of a site, or null when it is something else. */
  get(id: string): Space | null {
    const space = this.store.get('space', id);
    return space?.kind === 'site' ? space : null;
  }

  hook(space: string): string | null {
    return this.row(space)?.hook ?? (space === MAIN ? this.config.hook : null);
  }

  /** The one the site has, as far as anybody can tell: a new one counts from when it first came with it. */
  key(space: string = MAIN): string | null {
    const ring = this.ring(space);
    return (ring.find(({ used }) => used) ?? ring[0])?.key ?? null;
  }

  /** All that it may have by now, that one first. */
  keys(space: string): string[] {
    return [...new Set([this.key(space), ...this.ring(space).map(({ key }) => key)])].filter((key) => key !== null);
  }

  /** The key of the site that has this address, for asking it for a page. */
  keyAt(address: string): string | null {
    const origin = URL.parse(address)?.origin;
    const at = origin && this.store.list('space').find(({ id, kind }) => kind === 'site' && URL.parse(this.places(id).address)?.origin === origin);
    return at ? this.key(at.id) : null;
  }

  outlet(space: string): Outlet | null {
    const kept = this.row(space)?.outlet;
    return kept ? JSON.parse(kept) as Outlet : null;
  }

  /** Where its posts are, as far as anybody said. */
  places(space: string): ReturnType<typeof placesOf> {
    const at = placesOf(this.get(space) ?? { address: '', translation: '', pages: '', draft: '', zone: '' });
    return !at.address && space === MAIN && this.config.site ? { ...at, address: this.config.site.post, translation: this.config.site.translation } : at;
  }

  setOutlet(space: string, outlet: Outlet | null): void {
    this.put(space, { outlet: outlet && JSON.stringify(outlet) });
  }

  /** Where the days of its posts begin and end: as it was set, or else where the owner last was. */
  zone(space: string): string {
    return this.places(space).zone || this.store.db.query<{ zone: string }, [string]>('SELECT zone FROM reminded WHERE person = ?').get(OWNER)?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  /** Whether readers find its posts on pages of this server as well. Always while they are nowhere else. */
  reader(space: string): boolean {
    const { address } = this.places(space);
    return this.get(space)?.reader !== false || !address || URL.parse(address)?.origin === this.config.origin;
  }

  /** The site's own page for a post that is not out yet. */
  draft(space: string): string | null {
    const it = this.get(space);
    return (it && placesOf(it).draft) || (space === MAIN ? this.config.draft : null);
  }

  /** Which site is asking. */
  whose(key: string): string | null {
    for (const { id, kind } of this.store.list('space')) {
      const ring = kind === 'site' ? this.ring(id) : [];
      const at = ring.findIndex((known) => same(key, known.key));
      if (at < 0) continue;
      // It has arrived, so those before it have a day left.
      if (!ring[at]!.used) this.put(id, { ring: JSON.stringify(ring.map((known, index) => (index < at ? known : index === at ? { ...known, used: true } : { ...known, until: known.until ?? Date.now() + OVERLAP_MS }))) });
      return id;
    }
    return null;
  }

  links(space: string): SiteLinks {
    const row = this.row(space);
    const hook = this.hook(space);
    const outlet = this.outlet(space);
    return { space, hook: hook && hint(hook), key: this.key(space) !== null, own: { hook: Boolean(row?.hook), key: Boolean(row?.key) }, ghost: outlet?.host === 'ghost' ? outlet.web : null, outlet: outlet && outlet.host !== 'ghost' ? { address: outlet.web, branch: outlet.branch, generator: outlet.generator, place: outlet.place, front: outlet.front } : null };
  }

  all(): SiteLinks[] {
    return this.store.list('space').filter(({ kind }) => kind === 'site').map(({ id }) => this.links(id));
  }

  /**
   * Asks a site what it says of itself, and goes by that from then on. `address`:
   * where the site is, when it was not asked before. Null when nothing was said:
   * that may be for a moment only, so what was said before stays.
   */
  async hear(space: string, address?: string): Promise<Heard | null> {
    const at = this.get(space)?.says?.at;
    const heard = address ? await this.listen.from(address) : at ? await this.listen.at(at) : null;
    const now = this.get(space);
    if (now && heard && 'says' in heard && JSON.stringify(heard.says) !== JSON.stringify(now.says ?? null)) this.store.set('space', space, { says: heard.says });
    return heard;
  }

  /** From now on only what is set here counts. */
  forget(space: string): void {
    if (this.get(space)?.says) this.store.set('space', space, { says: null });
  }

  /** An empty one takes it away. */
  setHook(space: string, address: string): boolean {
    const url = address ? URL.parse(address) : null;
    if (address && (!url || !/^https?:$/u.test(url.protocol) || address.length > 2000)) return false;
    this.put(space, { hook: url?.href ?? null });
    return true;
  }

  /** The one before goes on until the site has this one, so nothing breaks in between, nor when two make one at once. */
  newKey(space: string): string {
    const key = secret('site_');
    this.put(space, { key, ring: JSON.stringify([{ key, used: false, until: null }, ...this.ring(space)].slice(0, KEPT)) });
    return key;
  }

  /** Every one made here stops at once. */
  dropKey(space: string): void {
    this.put(space, { key: null, ring: null });
  }

  /** Where pages and pieces of them are shown from, for the policy of the app's own page. */
  origins(): string[] {
    const { preview, draft, site } = this.config;
    const all = [preview, draft, site?.post, ...this.store.list('space').flatMap((space) => { const { address, pages, draft: page } = placesOf(space); return [address, pages, page]; })];
    return [...new Set(all.flatMap((address) => { const url = address ? URL.parse(address.replaceAll(/[{}]/gu, '')) : null; return url ? [url.origin] : []; }))];
  }

  /** Where pictures for shared links come from, for the same policy: one on the owner's own network has no https. */
  cards(): string[] {
    return [...new Set(this.store.list('space').flatMap(({ card }) => { const url = card ? URL.parse(card.replaceAll(/[{}]/gu, '')) : null; return url ? [url.origin] : []; }))];
  }
}
