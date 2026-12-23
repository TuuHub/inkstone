// A drive that is not there, for the demo: copies "in Dropbox" lie beside the
// visitor's library for as long as that does. Nobody signs in anywhere, and
// nothing leaves the server. Going back to one is real.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Database } from '../src/server/db.ts';
import { copyDatabase, makeKey, type Away, type DriveInput, type DriveKind, type DriveState } from '../src/server/drive.ts';
import { DriveRefusal } from '../src/server/refusal.ts';

const MOST = 2;
/** Long enough to be seen. */
const TAKES_MS = 1500;
/** Those that want an address or a key are left out: nobody should type one in here. */
const KINDS: DriveKind[] = ['dropbox', 'onedrive'];
const DAY_MS = 24 * 60 * 60_000;

export class PretendDrive implements Away {
  private busy: DriveState['busy'] = null;
  private timer?: Timer;

  constructor(private db: Database, private folder: string, private takeBack: (path: string) => void) {}

  private get kept(): { kind: DriveKind; keySafe: boolean } | null {
    const path = join(this.folder, 'drive.json');
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as { kind: DriveKind; keySafe: boolean } : null;
  }
  private write(kept: { kind: DriveKind; keySafe: boolean }): void { mkdirSync(this.folder, { recursive: true }); writeFileSync(join(this.folder, 'drive.json'), JSON.stringify(kept)); }
  /** Named by when they were made, the last one first. */
  private get copies() {
    const names = existsSync(this.folder) ? readdirSync(this.folder).filter((name) => /^\d+\.db$/u.test(name)) : [];
    return names.map((name) => Number.parseInt(name, 10)).sort((a, b) => b - a).map((at) => ({ id: String(at), at: new Date(at).toISOString() }));
  }

  state(): DriveState {
    const { kept, copies } = this;
    return { kinds: KINDS, drive: kept && { kind: kept.kind, folder: 'Inkstone', at: '' }, busy: this.busy, last: copies[0]?.at ?? null, trouble: null, copies: kept ? copies : [], keySafe: kept?.keySafe ?? true };
  }
  signIn = (): Promise<null> => Promise.resolve(null);
  connect({ kind }: DriveInput): Promise<string | null> {
    if (!KINDS.includes(kind as DriveKind)) throw new DriveRefusal('other', 'kind');
    const known = this.kept;
    this.write({ kind: kind as DriveKind, keySafe: known?.keySafe ?? false });
    return Promise.resolve(known ? null : makeKey());
  }
  leave(): void { this.close(); rmSync(this.folder, { recursive: true, force: true }); }
  newKey(): Promise<string> {
    if (!this.kept) throw new DriveRefusal('busy');
    this.write({ ...this.kept, keySafe: false });
    return Promise.resolve(makeKey());
  }
  keySafe(): void { if (this.kept) this.write({ ...this.kept, keySafe: true }); }

  private takes(what: 'copy' | 'restore', then: () => void): boolean {
    if (this.busy || !this.kept) return false;
    this.busy = { what, part: null };
    this.timer = setTimeout(() => { this.busy = null; try { then(); } catch (error) { console.error('drive', error); } }, TAKES_MS);
    return true;
  }
  copy = (): boolean => this.takes('copy', () => {
    copyDatabase(this.db, join(this.folder, `${Date.now()}.db`));
    for (const { id } of this.copies.slice(MOST)) rmSync(join(this.folder, `${id}.db`));
  });
  restore(id: string): boolean {
    if (!this.copies.some((copy) => copy.id === id)) return false;
    return this.takes('restore', () => { const path = join(this.folder, 'back.db'); copyFileSync(join(this.folder, `${id}.db`), path); this.takeBack(path); });
  }
  keepTime(now: Date, every: 'day' | 'week' | 'off'): void {
    const last = this.copies[0]?.at;
    if (every !== 'off' && (!last || now.getTime() - Date.parse(last) >= (every === 'week' ? 7 : 1) * DAY_MS)) this.copy();
  }
  close(): void { clearTimeout(this.timer); this.busy = null; }
}
