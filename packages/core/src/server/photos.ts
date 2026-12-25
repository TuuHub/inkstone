// Pictures from Unsplash. Its rules shape this: the key stays on the server,
// pictures are shown from Unsplash's own addresses with everything it put in
// them, the photographer is named, and it is told when a picture is used.

import type { Photo, PhotoKey, PhotosAnswer } from '../shared/outside.ts';
import { atWidth } from '../shared/pictures.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import type { Lock } from './lock.ts';

// Shared public client ID. Base64 only changes its representation.
const DEFAULT_ACCESS_KEY_BASE64 = 'ODY3MmFmMTEzYjBhODU3M2VkYWUzYWEzNzEzODg2MjY1ZDliYjc0MWQ3MDdmNmMwMWE0ODZjZGU4YzI3ODk4MA==';
const DEFAULT_ACCESS_KEY = atob(DEFAULT_ACCESS_KEY_BASE64);

const PER_PAGE = 24;
const TIMEOUT = 8_000;
/** Searches are counted by the hour, and the same words find the same pictures. */
const FRESH_MS = 60 * 60_000;
const MOST_KEPT = 200;
/** How long after a search a picture may be chosen from it. */
const DAY_MS = 24 * 60 * 60_000;
const WIDTH = 2000;
const FROM = 'utm_source=inkstone&utm_medium=referral';

interface UnsplashPhoto {
  width: number;
  height: number;
  color: string | null;
  alt_description: string | null;
  description: string | null;
  urls: { raw: string };
  links: { download_location: string };
  user: { name: string; links: { html: string } };
}

/** A picture by its address, however it was sized. */
const nameOf = (src: string) => URL.parse(src)?.pathname ?? src;

interface Found { photo: Photo; used: string }

export class Photos {
  private kept = new Map<string, { at: number; answer: PhotosAnswer }>();
  /** What was found here: the picture, and what to call when it is used. Those of Unsplash are in the library too, as this may be made anew before one is chosen. */
  private found = new Map<string, Found>();

  constructor(private config: Pick<Config, 'unsplash' | 'ready'>, private db?: Database, private lock?: Lock) {}

  /** The one entered in the app. */
  private get entered(): string {
    const kept = this.lock && this.db?.query<{ key: string }, []>("SELECT key FROM locked_keys WHERE name = 'unsplash'").get();
    return (kept && this.lock!.open(kept.key)) ?? '';
  }

  private get fallback(): string {
    const { address, key, ask } = this.config.unsplash;
    if (key) return key;
    return !ask && !this.config.ready && address === 'https://api.unsplash.com' ? DEFAULT_ACCESS_KEY : '';
  }

  private get canAsk(): boolean { return Boolean(this.config.unsplash.ask || this.fallback || this.entered); }

  get ready(): boolean { return this.canAsk || Boolean(this.config.ready); }

  /** Where the key is from. What it is, nobody is told. */
  get key(): PhotoKey { return { from: this.entered ? 'app' : this.config.unsplash.key ? 'server' : this.fallback ? 'default' : null, enters: Boolean(this.lock) }; }

  /** Takes a key, or with none lets go of the one there was. Says so when Unsplash does not know it. */
  async setKey(key: string): Promise<boolean> {
    // One that cannot be tried right now is kept all the same.
    const tried = key && await this.fetch(`${this.config.unsplash.address}/photos?per_page=1`, key).catch(() => null);
    if (tried) void tried.body?.cancel();
    if (tried && tried.status === 401) return false;
    if (key) this.db!.query("INSERT OR REPLACE INTO locked_keys (name, key) VALUES ('unsplash', ?)").run(this.lock!.seal(key));
    else this.db!.query("DELETE FROM locked_keys WHERE name = 'unsplash'").run();
    return true;
  }

  private ask(address: string): Promise<Response> {
    const { ask } = this.config.unsplash;
    return ask ? ask(address) : this.fetch(address, this.entered || this.fallback);
  }

  private fetch = (address: string, key: string) => fetch(address, {
    headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
    signal: AbortSignal.timeout(TIMEOUT),
  });

  private read = ({ width, height, color, alt_description: seen, description, urls, links, user }: UnsplashPhoto): Photo => {
    const w = Math.min(WIDTH, width);
    const photo: Photo = {
      src: atWidth(urls.raw, WIDTH),
      w,
      h: Math.round((height * w) / width),
      color: /^#[0-9a-f]{6}$/iu.test(color ?? '') ? color! : '#8884',
      alt: (seen ?? description ?? '').trim(),
      by: { name: user.name.trim(), url: `${user.links.html}?${FROM}` },
    };
    this.found.set(nameOf(photo.src), { photo, used: links.download_location });
    return photo;
  };

  /** Pictures for some words, or what Unsplash itself is showing when there are none. */
  async search(words: string, page = 1): Promise<PhotosAnswer> {
    if (!this.config.ready) return this.askFor(words, page);
    // Without words, and when nobody can be asked, there is what lies ready.
    const found = words.trim() && this.canAsk ? await this.askFor(words, page) : null;
    return found?.ok ? found : this.lyingReady(page > 1 ? null : words);
  }

  private lyingReady(words: string | null): PhotosAnswer {
    const wanted = words?.toLowerCase().split(/\s+/u).filter(Boolean);
    const found = wanted ? this.config.ready!.photos.filter((photo) => wanted.every((word) => photo.words.includes(word))) : [];
    return { ok: true, photos: found.map(({ words: _, ...photo }) => { this.found.set(nameOf(photo.src), { photo, used: '' }); return photo; }), more: false };
  }

  private async askFor(words: string, page: number): Promise<PhotosAnswer> {
    if (!this.canAsk) return { ok: false, reason: 'key' };
    const { address } = this.config.unsplash;
    const query = words.trim().toLowerCase().slice(0, 100);
    const key = `${query}/${page}`;
    const known = this.kept.get(key);
    if (known && Date.now() - known.at < FRESH_MS) return known.answer;
    try {
      const paging = `per_page=${PER_PAGE}&page=${page}`;
      const response = await this.ask(query ? `${address}/search/photos?${paging}&query=${encodeURIComponent(query)}` : `${address}/photos?${paging}`);
      if (response.status === 401) return { ok: false, reason: 'key' };
      // What it says once the hour's requests are used up.
      if (response.status === 403 || response.status === 429) return { ok: false, reason: 'limit' };
      if (!response.ok) return { ok: false, reason: 'unavailable' };
      const data = (await response.json()) as UnsplashPhoto[] | { results: UnsplashPhoto[]; total_pages: number };
      const list = Array.isArray(data) ? data : data.results;
      const answer = { ok: true as const, photos: list.map(this.read), more: Array.isArray(data) ? list.length === PER_PAGE : page < data.total_pages };
      this.keep(answer.photos);
      this.kept.set(key, { at: Date.now(), answer });
      if (this.kept.size > MOST_KEPT) this.kept.delete(this.kept.keys().next().value!);
      return answer;
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  private keep(photos: Photo[]): void {
    const { db } = this;
    db?.transaction(() => {
      db.query('DELETE FROM photos_found WHERE expires_at <= ?').run(Date.now());
      for (const { src } of photos) {
        const name = nameOf(src);
        const { photo, used } = this.found.get(name)!;
        db.query('INSERT OR REPLACE INTO photos_found (name, photo, used, expires_at) VALUES (?, ?, ?, ?)').run(name, JSON.stringify(photo), used, Date.now() + DAY_MS);
      }
    })();
  }

  private foundAs(src: string): Found | null {
    const name = nameOf(src);
    const here = this.found.get(name);
    if (here) return here;
    const row = this.db?.query<{ photo: string; used: string }, [string, number]>('SELECT photo, used FROM photos_found WHERE name = ? AND expires_at > ?').get(name, Date.now());
    return row ? { photo: JSON.parse(row.photo) as Photo, used: row.used } : null;
  }

  /** A picture found here, by its address. */
  about(src: string): Photo | null {
    return this.foundAs(src)?.photo ?? null;
  }

  /** Tells Unsplash that a picture found here is now in a post. */
  use(src: string): void {
    const found = this.foundAs(src);
    if (found?.used && this.canAsk) void this.ask(found.used).then((response) => response.body?.cancel(), () => undefined);
  }

  /** The same for every picture that `after` has and `before` had not. */
  useNew(before: string, after: string): void {
    const names = (text: string) => new Set([...text.matchAll(/https:\/\/images\.unsplash\.com\/[^\s?")]+/gu)].map(([address]) => address));
    const had = names(before);
    for (const address of names(after)) if (!had.has(address)) this.use(address);
  }
}
