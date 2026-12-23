// Searches Unsplash for every Inkstone that has no key: a program that anybody
// runs cannot carry one, and Unsplash does not want its users to sign up for
// theirs. It passes on what an Inkstone asks and nothing else, and says only what
// is shown there. An address is counted and not kept beside what it looked for.

import type { Config } from '../src/server/config.ts';

const HOUR = 60 * 60_000;
const API = 'https://api.unsplash.com';
const TIMEOUT = 8_000;
/** Unsplash counts its answers by the hour, for all of us together. */
const EACH = 100;
const MOST_KEPT = 1000;
/** Once it has had enough, it is left alone this long. */
const RESTS = 5 * 60_000;

interface Found {
  width: number; height: number; color: string | null; alt_description: string | null; description: string | null;
  urls: { raw: string };
  links: { download_location: string };
  user: { name: string; links: { html: string } };
}
type Answer = { status: number; body: object };

const say = (status: number, error: string): Answer => ({ status, body: { error } });
const number = (said: string | null, usual: number, most: number) => Math.max(1, Math.min(most, Math.trunc(Number(said)) || usual));

export class Relay {
  private kept = new Map<string, { at: number; answer: Promise<Answer> }>();
  private came = new Map<string, { since: number; times: number }>();
  private restsUntil = 0;

  constructor(private key: string, private api = API, private now = Date.now) {}

  /** For a library in this same process. */
  reachedBy(who: string): NonNullable<Config['unsplash']> {
    // The origin only makes it an address; nobody goes there.
    return { key: '', address: 'http://here/unsplash', ask: (address) => this.answer(new Request(address), who) };
  }

  /** `from`: who is counted. */
  async answer(request: Request, from: string): Promise<Response> {
    const { pathname, searchParams, origin } = new URL(request.url);
    const { status, body } = request.method === 'GET' ? await this.find(pathname.replace(/^\/unsplash/u, ''), searchParams, from) : say(405, '');
    return Response.json(Array.isArray(body) || 'results' in body ? asSeenFrom(`${origin}/unsplash`, body as Found[] | { results: Found[] }) : body, { status, headers: { 'Cache-Control': 'no-store' } });
  }

  private find(path: string, asked: URLSearchParams, from: string): Promise<Answer> | Answer {
    const used = /^\/photos\/([\w-]{1,40})\/download$/u.exec(path)?.[1];
    if (used) {
      // Every use counts for the photographer, so none is answered from memory.
      const ixid = asked.get('ixid')?.slice(0, 500);
      return this.mayAsk(from) ? this.ask(`/photos/${used}/download${ixid ? `?${new URLSearchParams({ ixid })}` : ''}`, () => ({ ok: true })) : say(429, 'limit');
    }
    const words = path === '/search/photos' ? (asked.get('query') ?? '').trim().toLowerCase().slice(0, 100) : '';
    if (!words && path !== '/photos') return say(404, '');
    const paging = { page: String(number(asked.get('page'), 1, 200)), per_page: String(number(asked.get('per_page'), 24, 30)) };
    const wanted = words ? `/search/photos?${new URLSearchParams({ query: words, ...paging })}` : `/photos?${new URLSearchParams(paging)}`;
    const known = this.kept.get(wanted);
    if (known && this.now() - known.at < HOUR) return known.answer;
    if (!this.mayAsk(from)) return say(429, 'limit');
    // Kept from the start, so that two who ask at once are one.
    const answer = this.ask(wanted, (data) => {
      const { results, total_pages: pages } = data as { results: Found[]; total_pages: number };
      return Array.isArray(data) ? (data as Found[]).map(shown) : { results: results.map(shown), total_pages: pages };
    });
    this.kept.delete(wanted);
    this.kept.set(wanted, { at: this.now(), answer });
    if (this.kept.size > MOST_KEPT) this.kept.delete(this.kept.keys().next().value!);
    void answer.then(({ status }) => { if (status !== 200 && this.kept.get(wanted)?.answer === answer) this.kept.delete(wanted); });
    return answer;
  }

  private mayAsk(from: string): boolean {
    const now = this.now();
    if (now < this.restsUntil) return false;
    for (const [who, { since }] of this.came) { if (now - since < HOUR) break; this.came.delete(who); }
    const lately = this.came.get(from) ?? { since: now, times: 0 };
    lately.times += 1;
    this.came.set(from, lately);
    return lately.times <= EACH;
  }

  private async ask(path: string, read: (data: unknown) => object): Promise<Answer> {
    try {
      const response = await fetch(`${this.api}${path}`, { headers: { Authorization: `Client-ID ${this.key}`, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(TIMEOUT) });
      if (response.status === 403 || response.status === 429) this.restsUntil = this.now() + RESTS;
      if (response.ok) return { status: 200, body: read(await response.json()) };
      void response.body?.cancel();
      if (response.status === 401) console.error('Unsplash does not take the key');
      return response.status === 401 ? say(401, 'key') : response.status === 403 || response.status === 429 ? say(429, 'limit') : say(502, 'unavailable');
    } catch {
      return say(502, 'unavailable');
    }
  }
}

/** Only what is shown, so that this is of no use for anything else. */
const shown = ({ width, height, color, alt_description, description, urls, links, user }: Found): Found =>
  ({ width, height, color, alt_description, description, urls: { raw: urls.raw }, links: { download_location: links.download_location }, user: { name: user.name, links: { html: user.links.html } } });

/** That a photo is used is said here as well, since Unsplash asks for the key there. */
function asSeenFrom(here: string, body: Found[] | { results: Found[] }): object {
  const through = (photo: Found) => { const { pathname, search } = new URL(photo.links.download_location); return { ...photo, links: { download_location: `${here}${pathname}${search}` } }; };
  return Array.isArray(body) ? body.map(through) : { ...body, results: body.results.map(through) };
}
