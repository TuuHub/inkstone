// Which version runs here, and whether a newer one is out. The project's
// releases on GitHub are asked when somebody looks, once an hour at most, and
// hear nothing of this library. No answer is as good as none: nothing is said then.

import about from '../../../../package.json' with { type: 'json' };
import { HOME, isNewer, isReleased, isTrial, type Version } from '../shared/version.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';

const HOUR = 3_600_000;

interface Release { version: string; url: string }

async function get(path: string, method: 'HEAD' | 'GET'): Promise<Response> {
  const answer = await fetch(`${HOME}/${path}`, { method, headers: { 'User-Agent': 'Inkstone' }, signal: AbortSignal.timeout(5000) });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  return answer;
}

/** The address of the latest leads on to its page, or to an empty list. Those on trial are never the latest. */
async function finished(): Promise<Release | null> {
  const { url } = await get('releases/latest', 'HEAD');
  const version = /^https:\/\/github\.com\/[^?#]*\/releases\/tag\/v?(\d+\.\d+\.\d+)$/u.exec(url)?.[1];
  return version ? { version, url } : null;
}

/** The feed has the last ten, those on trial too. What their notes link to is escaped in there, and not taken for one. */
async function last(): Promise<Release | null> {
  const feed = await (await get('releases.atom', 'GET')).text();
  return [...feed.matchAll(/<link [^>]*href="(https:\/\/github\.com\/[^"?#]*\/releases\/tag\/v?(\d+\.\d+\.\d+(?:-[\w.-]+)?))"/gu)]
    .map(([, url, version]): Release => ({ version: version!, url: url! }))
    .reduce<Release | null>((best, one) => (!best || isNewer(one.version, best.version) ? one : best), null);
}

/** Whoever runs one on trial hears of the next one on trial, until there is a finished one after it. Nobody else does. */
export async function latest(now: string): Promise<Release | null> {
  const done = await finished();
  return !isTrial(now) || (done && isNewer(done.version, now)) ? done : await last();
}

export class Updates {
  /** A build that is no release has nothing to be compared with. */
  now = about.version;
  private failedAt = 0;
  private asking: Promise<void> | null = null;

  constructor(private db: Database, private config: Pick<Config, 'updates' | 'demo'>, private ask = latest) {}

  private get known() { return this.db.query<Release & { at: number }, []>('SELECT version, url, at FROM newest').get(); }
  private get isFresh() { return Date.now() - (this.known?.at ?? 0) < HOUR; }

  private async find(): Promise<void> {
    try {
      const { version, url } = await this.ask(this.now) ?? { version: '', url: '' };
      this.db.query('DELETE FROM newest').run();
      this.db.query('INSERT INTO newest (version, url, at) VALUES (?, ?, ?)').run(version, url, Date.now());
    } catch {
      this.failedAt = Date.now();
    }
  }

  async look(): Promise<Version | null> {
    if (this.config.demo || !isReleased(this.now)) return null;
    if (!this.config.updates) return { now: this.now, newer: null, asked: false };
    if (!this.isFresh && Date.now() - this.failedAt > HOUR) await (this.asking ??= this.find().finally(() => { this.asking = null; }));
    const { known } = this;
    // One on trial may still be known from before a finished one came to run here.
    const isMeant = known && isNewer(known.version, this.now) && (isTrial(this.now) || !isTrial(known.version));
    return { now: this.now, newer: isMeant ? { version: known.version, url: known.url } : null, asked: this.isFresh };
  }
}
