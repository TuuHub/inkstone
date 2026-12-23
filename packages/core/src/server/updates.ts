// Which version runs here, and whether a newer one is out. The project's
// releases on GitHub are asked when somebody looks, once a day at most, and hear
// nothing of this library. No answer is as good as none: nothing is said then.

import about from '../../../../package.json' with { type: 'json' };
import { HOME, isNewer, isReleased, type Version } from '../shared/version.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

interface Release { version: string; url: string }

/** The address of the latest leads on to its page, or to an empty list. Those on trial are never the latest. */
export async function latest(): Promise<Release | null> {
  const { ok, status, url } = await fetch(`${HOME}/releases/latest`, { method: 'HEAD', headers: { 'User-Agent': 'Inkstone' }, signal: AbortSignal.timeout(5000) });
  if (!ok) throw new Error(`GitHub answered ${status}`);
  const version = /^https:\/\/github\.com\/[^?#]*\/releases\/tag\/v?(\d+\.\d+\.\d+)$/u.exec(url)?.[1];
  return version ? { version, url } : null;
}

export class Updates {
  /** A build that is no release has nothing to be compared with. */
  now = about.version;
  private failedAt = 0;
  private asking: Promise<void> | null = null;

  constructor(private db: Database, private config: Pick<Config, 'updates' | 'demo'>, private ask = latest) {}

  private get known() { return this.db.query<Release & { at: number }, []>('SELECT version, url, at FROM newest').get(); }
  private get isFresh() { return Date.now() - (this.known?.at ?? 0) < DAY; }

  private async find(): Promise<void> {
    try {
      const { version, url } = await this.ask() ?? { version: '', url: '' };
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
    return { now: this.now, newer: known && isNewer(known.version, this.now) ? { version: known.version, url: known.url } : null, asked: this.isFresh };
  }
}
