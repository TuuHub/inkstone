// The sites that posts go out to. Where a post ends up is part of its space,
// which every browser has. What is kept here stays here: the address that is
// called when something changes, and the key that this server and the site know
// each other by. The first site may have both from the environment instead.

import { timingSafeEqual } from 'node:crypto';

import { MAIN, type Space } from '../shared/model.ts';
import { secret } from './auth.ts';
import type { Config } from './config.ts';
import type { Outlet } from './outlets.ts';
import type { Form } from './pages.ts';
import type { Store } from './store.ts';

/** What the owner is shown: enough to tell one from another. */
export interface SiteLinks { space: string; hook: string | null; key: boolean; /** Set here, so it can be taken away here. */ own: { hook: boolean; key: boolean }; /** The repository its pages go to. */ outlet: (Omit<Form, 'generator'> & { generator: string; address: string; branch: string }) | null }

interface Row { space: string; hook: string | null; key: string | null; outlet: string | null }

const same = (a: string, b: string) => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

/** A deploy hook is a secret in itself, so only its two ends are said. */
const hint = (hook: string) => {
  const { host, pathname, search } = new URL(hook);
  const rest = `${pathname}${search}`;
  return rest.length > 12 ? `${host}/…${rest.slice(-4)}` : host;
};

export class Sites {
  constructor(private store: Store, private config: Config) {}

  private row(space: string): Row | null {
    return this.store.db.query<Row, [string]>('SELECT * FROM sites WHERE space = ?').get(space);
  }

  private put(space: string, set: Partial<Omit<Row, 'space'>>): void {
    const { hook, key, outlet } = { hook: null, key: null, outlet: null, ...this.row(space), ...set };
    this.store.db.query('INSERT INTO sites (space, hook, key, outlet) VALUES (?, ?, ?, ?) ON CONFLICT (space) DO UPDATE SET hook = excluded.hook, key = excluded.key, outlet = excluded.outlet').run(space, hook, key, outlet);
  }

  /** The space of a site, or null when it is something else. */
  get(id: string): Space | null {
    const space = this.store.get('space', id);
    return space?.kind === 'site' ? space : null;
  }

  hook(space: string): string | null {
    return this.row(space)?.hook ?? (space === MAIN ? this.config.hook : null);
  }

  key(space: string = MAIN): string | null {
    return this.row(space)?.key ?? (space === MAIN ? this.config.siteToken : null);
  }

  outlet(space: string): Outlet | null {
    const kept = this.row(space)?.outlet;
    return kept ? JSON.parse(kept) as Outlet : null;
  }

  setOutlet(space: string, outlet: Outlet | null): void {
    this.put(space, { outlet: outlet && JSON.stringify(outlet) });
  }

  /** The site's own page for a post that is not out yet. */
  draft(space: string): string | null {
    return this.get(space)?.draft || (space === MAIN ? this.config.draft : null);
  }

  /** Which site is asking. */
  whose(key: string): string | null {
    const all = this.store.list('space').filter(({ kind }) => kind === 'site');
    return all.find(({ id }) => { const known = this.key(id); return known !== null && same(key, known); })?.id ?? null;
  }

  links(space: string): SiteLinks {
    const row = this.row(space);
    const hook = this.hook(space);
    const outlet = this.outlet(space);
    return { space, hook: hook && hint(hook), key: this.key(space) !== null, own: { hook: Boolean(row?.hook), key: Boolean(row?.key) }, outlet: outlet && { address: outlet.web, branch: outlet.branch, generator: outlet.generator, place: outlet.place, front: outlet.front } };
  }

  all(): SiteLinks[] {
    return this.store.list('space').filter(({ kind }) => kind === 'site').map(({ id }) => this.links(id));
  }

  /** An empty one takes it away. */
  setHook(space: string, address: string): boolean {
    const url = address ? URL.parse(address) : null;
    if (address && (!url || !/^https?:$/u.test(url.protocol) || address.length > 2000)) return false;
    this.put(space, { hook: url?.href ?? null });
    return true;
  }

  /** The one before opens nothing from here on. */
  newKey(space: string): string {
    const key = secret('site_');
    this.put(space, { key });
    return key;
  }

  dropKey(space: string): void {
    this.put(space, { key: null });
  }

  /** Where pages and pieces of them are shown from, for the policy of the app's own page. */
  origins(): string[] {
    const { preview, draft, site } = this.config;
    const all = [preview, draft, site?.post, ...this.store.list('space').flatMap((space) => [space.address, space.draft])];
    return [...new Set(all.flatMap((address) => { const url = address ? URL.parse(address.replaceAll(/[{}]/gu, '')) : null; return url ? [url.origin] : []; }))];
  }

  /** Where pictures for shared links come from, for the same policy: one on the owner's own network has no https. */
  cards(): string[] {
    return [...new Set(this.store.list('space').flatMap(({ card }) => { const url = card ? URL.parse(card.replaceAll(/[{}]/gu, '')) : null; return url ? [url.origin] : []; }))];
  }
}
