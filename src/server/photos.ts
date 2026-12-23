// Pictures from Unsplash. Its rules shape this: a key stays on the server,
// pictures are shown from Unsplash's own addresses with everything it put in
// them, the photographer is named, and it is told when a picture is used.

import type { Photo, PhotosAnswer } from '../shared/outside.ts';
import { atWidth } from '../shared/pictures.ts';
import type { Config } from './config.ts';

const PER_PAGE = 24;
const TIMEOUT = 8_000;
/** Searches are counted by the hour, and the same words find the same pictures. */
const FRESH_MS = 60 * 60_000;
const MOST_KEPT = 200;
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

export class Photos {
  private kept = new Map<string, { at: number; answer: PhotosAnswer }>();
  /** What was found here: the picture, and what to call when it is used. */
  private found = new Map<string, { photo: Photo; used: string }>();

  constructor(private config: Pick<Config, 'unsplash' | 'ready'>) {}

  get ready(): boolean { return this.config.unsplash !== null || Boolean(this.config.ready); }

  private ask(address: string): Promise<Response> {
    const { key, ask } = this.config.unsplash!;
    if (ask) return ask(address);
    return fetch(address, {
      headers: { ...(key ? { Authorization: `Client-ID ${key}` } : {}), 'Accept-Version': 'v1' },
      signal: AbortSignal.timeout(TIMEOUT),
    });
  }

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
    const found = words.trim() && this.config.unsplash ? await this.askFor(words, page) : null;
    return found?.ok ? found : this.lyingReady(page > 1 ? null : words);
  }

  private lyingReady(words: string | null): PhotosAnswer {
    const wanted = words?.toLowerCase().split(/\s+/u).filter(Boolean);
    const found = wanted ? this.config.ready!.photos.filter((photo) => wanted.every((word) => photo.words.includes(word))) : [];
    return { ok: true, photos: found.map(({ words: _, ...photo }) => { this.found.set(nameOf(photo.src), { photo, used: '' }); return photo; }), more: false };
  }

  private async askFor(words: string, page: number): Promise<PhotosAnswer> {
    if (!this.config.unsplash) return { ok: false, reason: 'key' };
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
      const answer: PhotosAnswer = { ok: true, photos: list.map(this.read), more: Array.isArray(data) ? list.length === PER_PAGE : page < data.total_pages };
      this.kept.set(key, { at: Date.now(), answer });
      if (this.kept.size > MOST_KEPT) this.kept.delete(this.kept.keys().next().value!);
      return answer;
    } catch {
      return { ok: false, reason: 'unavailable' };
    }
  }

  /** A picture found here, by its address. */
  about(src: string): Photo | null {
    return this.found.get(nameOf(src))?.photo ?? null;
  }

  /** Tells Unsplash that a picture found here is now in a post. */
  use(src: string): void {
    const found = this.found.get(nameOf(src));
    if (found?.used && this.config.unsplash) void this.ask(found.used).then((response) => response.body?.cancel(), () => undefined);
  }

  /** The same for every picture that `after` has and `before` had not. */
  useNew(before: string, after: string): void {
    const names = (text: string) => new Set([...text.matchAll(/https:\/\/images\.unsplash\.com\/[^\s?")]+/gu)].map(([address]) => address));
    const had = names(before);
    for (const address of names(after)) if (!had.has(address)) this.use(address);
  }
}
