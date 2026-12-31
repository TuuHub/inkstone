// Which version runs here, whether a newer one is out, and asking for it to be
// brought here. That is done by somebody outside: what runs here has no hold on
// the machine under it, and whoever broke in could do no more than ask. The project's
// releases on GitHub are asked when somebody looks, once an hour at most, and
// hear nothing of this library. No answer is as good as none: nothing is said then.

import about from '../../../../package.json' with { type: 'json' };
import { HOME, isNewer, isReleased, isTrial, type Version } from '../shared/version.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';

const HOUR = 3_600_000;
/** After this long nobody is at it any more. A large image takes its time on a slow line. */
const LONGEST = 20 * 60_000;

interface Release { version: string; url: string }

/** The file by which an update is asked for. Whoever brings the version touches `<file>.done` once they are through, however that went. */
export interface Note {
  write(path: string, said: string): void;
  /** When it was put there, or null. */
  at(path: string): number | null;
}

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
async function feed(): Promise<Release[]> {
  const said = await (await get('releases.atom', 'GET')).text();
  return [...said.matchAll(/<link [^>]*href="(https:\/\/github\.com\/[^"?#]*\/releases\/tag\/v?(\d+\.\d+\.\d+(?:-[\w.-]+)?))"/gu)]
    .map(([, url, version]): Release => ({ version: version!, url: url! }));
}

const newest = (releases: Release[]): Release | null => releases.reduce<Release | null>((best, one) => (!best || isNewer(one.version, best.version) ? one : best), null);

/** Whether 1, or 1.2, means this one, as `fitting` in cloudflare/get.js has it. */
const within = (version: string, line: string) => version === line || version.startsWith(`${line}.`);

/** Whoever runs one on trial hears of the next one on trial, until there is a finished one after it. Nobody else does. */
export async function latest(now: string, line?: string): Promise<Release | null> {
  const done = await finished();
  if (!line) return !isTrial(now) || (done && isNewer(done.version, now)) ? done : newest(await feed());
  // Only what building anew would bring: the newest of that line, a finished one before any on trial.
  if (done && within(done.version, line)) return done;
  const fit = (await feed()).filter(({ version }) => within(version, line));
  return newest(fit.filter(({ version }) => !isTrial(version))) ?? newest(fit);
}

const isLate = (at: number | null): boolean => at === null || Date.now() - at > LONGEST;

export class Updates {
  /** A build that is no release has nothing to be compared with. */
  now = about.version;
  private failedAt = 0;
  private asking: Promise<void> | null = null;
  private bringing: Promise<boolean> | null = null;

  constructor(private db: Database, private config: Pick<Config, 'updates' | 'demo' | 'line'> & Partial<Pick<Config, 'updater'>>, private ask = latest, private note?: Note) {}

  private get known() { return this.db.query<Release & { at: number }, []>('SELECT version, url, at FROM newest').get(); }
  private get isFresh() { return Date.now() - (this.known?.at ?? 0) < HOUR; }

  private async find(): Promise<void> {
    try {
      const { version, url } = await this.ask(this.now, this.config.line) ?? { version: '', url: '' };
      this.db.query('DELETE FROM newest').run();
      this.db.query('INSERT INTO newest (version, url, at) VALUES (?, ?, ?)').run(version, url, Date.now());
    } catch {
      this.failedAt = Date.now();
    }
  }

  private get stands(): Version['update'] {
    const { updater } = this.config;
    if (!updater) return null;
    if ('file' in updater) {
      if (!this.note) return null;
      const asked = this.note.at(updater.file);
      return isLate(asked) || (this.note.at(`${updater.file}.done`) ?? 0) >= asked! ? 'ready' : 'under way';
    }
    const wanted = JSON.parse(this.db.query<{ wanted: string | null }, []>('SELECT wanted FROM about').get()?.wanted ?? 'null') as { from: string; at: number } | null;
    return wanted?.from === this.now && !isLate(wanted.at) ? 'under way' : 'ready';
  }

  /** Asks for the newer one to be brought here. False: there is none, or nobody to ask. */
  bring(): Promise<boolean> {
    return this.bringing ??= this.request().finally(() => { this.bringing = null; });
  }

  private async request(): Promise<boolean> {
    const { updater } = this.config;
    const { newer, update } = await this.look() ?? {};
    if (!newer || !update || !updater) return false;
    if (update === 'under way') return true;
    if ('file' in updater) {
      this.note!.write(updater.file, `${newer.version}\n`);
      return true;
    }
    const answer = await fetch(updater.address, { method: 'POST', headers: { 'User-Agent': 'Inkstone', ...(updater.token && { Authorization: `Bearer ${updater.token}` }) }, signal: AbortSignal.timeout(15_000) });
    if (!answer.ok) throw new Error(`UPDATE_HOOK answered ${answer.status}`);
    this.db.query('UPDATE about SET wanted = ?').run(JSON.stringify({ from: this.now, at: Date.now() }));
    return true;
  }

  async look(): Promise<Version | null> {
    if (this.config.demo || !isReleased(this.now)) return null;
    if (!this.config.updates) return { now: this.now, newer: null, asked: false, update: null };
    if (!this.isFresh && Date.now() - this.failedAt > HOUR) await (this.asking ??= this.find().finally(() => { this.asking = null; }));
    const { known } = this;
    // One on trial may still be known from before a finished one came to run here.
    const { line } = this.config;
    const isMeant = known && isNewer(known.version, this.now) && (!line || within(known.version, line)) && (isTrial(this.now) || !isTrial(known.version));
    return { now: this.now, newer: isMeant ? { version: known.version, url: known.url } : null, asked: this.isFresh, update: this.stands };
  }
}
