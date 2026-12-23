// Copies in a drive, with the real restic and rclone and a drive that is not
// real. Without the two programs there is nothing to try.

import { expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Drive, keyFrom, makeKey, troubleIn, type DriveInput } from '../src/server/drive.ts';
import { Live } from '../src/server/live.ts';
import { readConfig } from '../src/server/machine.ts';
import { WebDav } from './webdav.ts';

setDefaultTimeout(90_000);
const real = test.skipIf(!Drive.able());
type Any = Record<string, any>;

/** A server of its own, with somebody signed in. */
class House {
  readonly folder = mkdtempSync(join(tmpdir(), 'inkstone-drive-'));
  live: Live;
  cookie = '';
  readonly origin: string;
  constructor(port: number) {
    this.origin = `http://localhost:${port}`;
    this.live = new Live(() => readConfig({ PORT: String(port), ORIGIN: this.origin }, this.folder), this.folder, { port, dist: this.folder });
  }
  async enter(): Promise<this> {
    const answer = await fetch(`${this.origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: this.live.app.auth.makeLink().split('#')[1] }), headers: { origin: this.origin } });
    this.cookie = answer.headers.get('set-cookie')!.split(';')[0]!;
    return this;
  }
  async ask(method: string, path: string, body?: Any): Promise<{ status: number; data: Any }> {
    const answer = await fetch(`${this.origin}/api/${path}`, { method, body: body && JSON.stringify(body), headers: { origin: this.origin, cookie: this.cookie } });
    return { status: answer.status, data: await answer.json().catch(() => ({})) as Any };
  }
  /** Until nothing is under way there. */
  async rest(): Promise<Any> {
    for (;;) {
      const { status, data } = await this.ask('GET', 'backups').catch(() => ({ status: 0, data: {} as Any }));
      if (status === 401) throw new Error('Sent away');
      if (status === 200 && !data.drive.busy) return data.drive;
      await Bun.sleep(50);
    }
  }
  copy = async () => { await this.ask('POST', 'drive/copies'); return this.rest(); };
  write(id: string, title: string): void { const { store } = this.live.app; if (store.get('post', id)) store.set('post', id, { title }); else store.add('post', id, { title }); }
  title = (id: string) => (this.live.app.store.get('post', id) as Any | undefined)?.title;
  async picture(bytes: Uint8Array): Promise<string> {
    const kept = await this.live.app.files.keep(new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'image/png' } }));
    if ('error' in kept) throw new Error(kept.error);
    return kept.url.split('/').at(-1)!;
  }
  end(): void { this.live.close(); rmSync(this.folder, { recursive: true, force: true }); }
}
const at = (drive: WebDav, more: Any = {}): DriveInput => ({ kind: 'webdav', address: drive.address, user: 'one', password: 'right', ...more });
const noise = (n: number) => crypto.getRandomValues(new Uint8Array(65_536)).reduce((all, byte, i) => { for (let j = i; j < n; j += 65_536) all[j] = byte ^ (j >> 16); return all; }, new Uint8Array(n));

test('a recovery key can be typed as it is read', () => {
  const key = makeKey();
  expect(key).toMatch(/^(?:[0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/u);
  expect(keyFrom(` ${key.toLowerCase().replaceAll('-', ' ')} `)).toBe(key);
  expect(keyFrom(key.replaceAll('0', 'o').replaceAll('1', 'l'))).toBe(key);
  for (const wrong of ['', 'ABCD', `${key}A`, key.replace(/.$/u, '!')]) expect(keyFrom(wrong)).toBeNull();
});

test('what a drive says is told apart', () => {
  expect(troubleIn('Put failed: 507 Insufficient Storage')).toBe('full');
  expect(troubleIn('upload failed: path/insufficient_space/...')).toBe('full');
  expect(troubleIn("googleapi: Error 403: The user's Drive storage quota has been exceeded., storageQuotaExceeded")).toBe('full');
  expect(troubleIn('couldn\'t fetch token: invalid_grant: maybe token expired?')).toBe('denied');
  expect(troubleIn('googleapi: Error 403: User Rate Limit Exceeded')).toBeNull();
  expect(troubleIn('dial tcp: lookup api.dropboxapi.com: no such host')).toBe('unreachable');
  expect(troubleIn('using parent snapshot 1a2b3c')).toBeNull();
});

real('everything comes back, on a server that never saw it', async () => {
  const drive = new WebDav();
  const one = await new House(4871).enter();
  const speech = 'a-key-that-costs-money';
  one.live.app.store.db.query('INSERT INTO speech_keys (maker, key) VALUES (?, ?)').run('someone', speech);
  one.write('a', 'As it was');
  const first = await one.picture(noise(3_000_000));

  const { data: made } = await one.ask('PUT', 'drive', at(drive));
  expect(keyFrom(made.key)).toBe(made.key);
  expect(made.drive).toMatchObject({ drive: { kind: 'webdav', folder: 'Inkstone' }, last: null, copies: [], keySafe: false });
  expect((await one.ask('POST', 'drive/key/safe')).data.drive.keySafe).toBe(true);
  expect(await one.copy()).toMatchObject({ trouble: null, copies: [{ id: expect.any(String) }] });
  const whole = drive.sent;
  expect(whole).toBeGreaterThan(3_000_000);

  one.write('a', 'As it is');
  const second = await one.picture(noise(1000));
  const { copies } = await one.copy();
  expect(copies).toHaveLength(2);
  // Only what is new.
  expect(drive.sent - whole).toBeLessThan(whole / 4);

  // Nothing in there can be read, and nothing in here says more than it should.
  const there = Buffer.concat([...drive.files.values()]).toString('latin1');
  for (const secret of ['As it', speech, made.key, 'SQLite']) expect(there).not.toContain(secret);
  expect(JSON.stringify((await one.ask('GET', 'backups')).data)).not.toMatch(new RegExp(`${made.key}|right|${speech}`, 'u'));

  const two = await new House(4872).enter();
  expect(await two.ask('PUT', 'drive', at(drive))).toEqual({ status: 400, data: { trouble: 'found', field: 'key' } });
  expect(await two.ask('PUT', 'drive', at(drive, { key: makeKey() }))).toEqual({ status: 400, data: { trouble: 'key', field: 'key' } });
  expect((await two.ask('PUT', 'drive', at(drive, { key: made.key.toLowerCase() }))).data).toMatchObject({ key: null, drive: { copies, keySafe: true } });

  expect((await two.ask('POST', `drive/copies/${copies[0].id}/restore`)).status).toBe(200);
  await two.rest();
  expect(two.title('a')).toBe('As it is');
  for (const [name, size] of [[first, 3_000_000], [second, 1000]] as const) expect((await (await fetch(`${two.origin}/media/${name}`)).bytes()).length).toBe(size);
  expect(two.live.app.store.db.query('SELECT * FROM speech_keys').all()).toEqual([]);
  // The way in, the drive and what was there before stay.
  expect((await two.ask('GET', 'backups')).data.drive.drive.kind).toBe('webdav');
  expect(existsSync(join(two.folder, 'backups/before.db'))).toBe(true);

  await two.ask('POST', `drive/copies/${copies[1].id}/restore`);
  await two.rest();
  expect(two.title('a')).toBe('As it was');
  // It goes on from there.
  two.write('b', 'New');
  expect((await two.copy()).copies).toHaveLength(3);
  expect(readdirSync(two.folder).sort()).toEqual(['backups', 'drive', 'inkstone.db', 'inkstone.db-shm', 'inkstone.db-wal', 'media']);

  one.end(); two.end(); drive.stop();
});

real('a line that goes dead, a drive that is full, a password that changed', async () => {
  const quiet = spyOn(console, 'error').mockImplementation(() => undefined);
  const drive = new WebDav();
  const house = await new House(4873).enter();
  house.write('a', 'First');
  await house.picture(noise(2_000_000));
  const { data: { key } } = await house.ask('PUT', 'drive', at(drive));
  const good = await house.copy();

  // It is killed in the middle, and leaves its lock behind.
  await house.picture(noise(40_000_000));
  await house.ask('POST', 'drive/copies');
  while (drive.used < 10_000_000) await Bun.sleep(5);
  for (const child of (house.live.backups.drive as Any).running) child.kill('SIGKILL');
  const broken = await house.rest();
  expect(broken).toMatchObject({ trouble: 'other', last: good.last });
  expect(broken.copies).toEqual(good.copies);
  // The next one is whole, and what got there is not sent twice.
  const sent = drive.sent;
  const after = await house.copy();
  expect(after).toMatchObject({ trouble: null, copies: { length: 2 } });
  expect(drive.sent - sent).toBeLessThan(41_000_000);

  drive.room = drive.used + 1_000_000;
  await house.picture(noise(30_000_000));
  const began = Date.now();
  const full = await house.copy();
  expect(full).toMatchObject({ trouble: 'full', last: after.last });
  expect(Date.now() - began).toBeLessThan(30_000);
  drive.room = Infinity;
  expect(await house.copy()).toMatchObject({ trouble: null, copies: { length: 3 } });

  drive.password = 'other';
  house.write('a', 'Second');
  expect(await house.copy()).toMatchObject({ trouble: 'denied', copies: { length: 3 } });
  // The same drive again needs no recovery key.
  expect((await house.ask('PUT', 'drive', at(drive, { password: 'other' }))).data).toMatchObject({ key: null, drive: { trouble: null, copies: { length: 3 } } });
  expect(await house.copy()).toMatchObject({ trouble: null, copies: { length: 4 } });
  // Nothing of it stands in the log.
  expect(JSON.stringify(quiet.mock.calls)).not.toMatch(new RegExp(`${key}|127\\.0\\.0\\.1|right`, 'u'));
  quiet.mockRestore();

  // A copy that got damaged there does not take the place of what is here.
  for (const [name, bytes] of drive.files) if (name.includes('/data/')) drive.files.set(name, bytes.map((byte, i) => (i % 1000 ? byte : byte ^ 255)));
  const silent = spyOn(console, 'error').mockImplementation(() => undefined);
  await house.ask('POST', `drive/copies/${after.copies[0].id}/restore`);
  expect((await house.rest()).trouble).not.toBeNull();
  expect(house.title('a')).toBe('Second');
  silent.mockRestore();
  house.end(); drive.stop();
});

real('a new recovery key takes the place of the old one', async () => {
  const drive = new WebDav();
  const house = await new House(4874).enter();
  const { data: { key: old } } = await house.ask('PUT', 'drive', at(drive));
  await house.copy();
  const { data: { key } } = await house.ask('POST', 'drive/key');
  expect(key).not.toBe(old);
  expect((await house.copy()).copies).toHaveLength(2);
  await house.ask('DELETE', 'drive');
  expect(existsSync(join(house.folder, 'drive'))).toBe(false);
  expect((await house.ask('PUT', 'drive', at(drive, { key: old }))).data.trouble).toBe('key');
  expect((await house.ask('PUT', 'drive', at(drive, { key }))).data.drive.copies).toHaveLength(2);
  // Another folder is another place.
  expect((await house.ask('PUT', 'drive', at(drive, { folder: 'Copies/Two', key }))).data).toEqual({ trouble: 'none', field: 'key' });
  expect((await house.ask('PUT', 'drive', at(drive, { folder: 'Copies/Two' }))).data.drive).toMatchObject({ copies: [], drive: { folder: 'Copies/Two' } });
  house.end(); drive.stop();
});

real('as many stay as were chosen, and a copy goes out when it is time', async () => {
  const drive = new WebDav();
  const house = await new House(4875).enter();
  await house.ask('PUT', 'drive', at(drive));
  const away = house.live.backups.drive!;
  const on = async (day: number, every: 'day' | 'week' | 'off' = 'day', keep: number | null = null) => { away.keepTime(new Date(Date.UTC(2026, 0, day, 3)), every, keep); return (await house.rest()).last; };
  expect(await on(1, 'off')).toBeNull();
  expect(await on(1)).toStartWith('2026-01-01');
  expect(await on(1)).toStartWith('2026-01-01');
  expect(await on(2, 'week')).toStartWith('2026-01-01');
  expect(await on(2)).toStartWith('2026-01-02');
  // All of them were made today, whatever they were told, so one day is one copy.
  expect((await house.rest()).copies).toHaveLength(2);
  await on(20, 'day', 1);
  expect((await house.rest()).copies).toHaveLength(1);
  house.end(); drive.stop();
});

real('only the owner, and never where pictures are for everybody', async () => {
  const house = await new House(4876).enter();
  const { app } = house.live;
  app.store.db.query('INSERT INTO buckets (id, address, region, prefix, key, secret, public, used) VALUES (?, ?, ?, ?, ?, ?, ?, 0)').run('b', 'https://pictures.s3.example.com', 'auto', '', 'k', 's', '');
  const bucket = { kind: 's3', endpoint: 'https://s3.example.com', bucket: 'pictures', access: 'k', secret: 's' };
  expect((await house.ask('PUT', 'drive', bucket)).data).toEqual({ trouble: 'media', field: 'bucket' });
  for (const wrong of [{ kind: 'ftp' }, { kind: 'webdav', address: 'file:///etc' }, { ...bucket, bucket: 'other', folder: '../up' }, { kind: 'dropbox', came: 'http://localhost:53682/?code=1&state=2' }, { kind: 'google' }]) expect((await house.ask('PUT', 'drive', wrong)).status).toBe(400);
  expect((await house.ask('POST', 'drive/sign-in', { kind: 'google' })).data.field).toBe('client');
  house.cookie = '';
  for (const [method, path] of [['PUT', 'drive'], ['POST', 'drive/key'], ['POST', 'drive/copies/a/restore']] as const) expect((await house.ask(method, path, {})).status).toBe(401);
  house.end();
});

real('somebody who signed in once can try again, and hears soon when nothing answers', async () => {
  const house = new House(4878);
  // Lets them in, and knows of no files.
  const door = Bun.serve({ port: 0, fetch: () => Response.json({ access_token: 'a', refresh_token: 'r', token_type: 'bearer', expires_in: 14_400 }) });
  const { HTTPS_PROXY: _, https_proxy: __, ...env } = process.env;
  const drive = new Drive(house.live.app.store.db, house.folder, () => undefined, { ...env, RCLONE_DROPBOX_TOKEN_URL: door.url.href, HTTPS_PROXY: 'http://127.0.0.1:9' });
  // Something else has the port just then.
  try {
    const other = Bun.serve({ hostname: '127.0.0.1', port: 53_682, fetch: () => new Response() });
    setTimeout(() => void other.stop(true), 600);
  } catch { /* Something else really has. */ }
  const address = new URL((await drive.signIn({ kind: 'dropbox' }))!);
  expect(address.origin + address.pathname).toBe('https://www.dropbox.com/oauth2/authorize');
  const came = `http://localhost:53682/?code=c&state=${address.searchParams.get('state')}`;
  for (let i = 0; i < 2; i += 1) expect(await drive.connect({ kind: 'dropbox', came }).catch(({ trouble }) => trouble)).toBe('unreachable');
  expect(drive.state().drive).toBeNull();
  drive.close(); void door.stop(true); house.end();
});

real('a copy beside it can be gone back to as well', async () => {
  const house = await new House(4877).enter();
  house.write('a', 'Before');
  rmSync(join(house.folder, 'backups'), { recursive: true });
  house.live.backups.run();
  house.write('a', 'After');
  house.live.app.store.db.query('INSERT INTO speech_keys (maker, key) VALUES (?, ?)').run('someone', 'k');
  const [{ name }] = (await house.ask('GET', 'backups')).data.copies;
  expect((await house.ask('POST', `backups/${name}/restore`)).status).toBe(200);
  await Bun.sleep(600);
  expect((await house.ask('GET', 'backups')).status).toBe(200);
  expect(house.title('a')).toBe('Before');
  expect(house.live.app.store.db.query('SELECT key FROM speech_keys').all()).toEqual([{ key: 'k' }]);
  // Something that is no library changes nothing.
  writeFileSync(join(house.folder, 'backups', name), readFileSync(join(house.folder, 'backups', name)).subarray(0, 5000));
  const quiet = spyOn(console, 'error').mockImplementation(() => undefined);
  await house.ask('POST', `backups/${name}/restore`);
  await Bun.sleep(600);
  quiet.mockRestore();
  expect(house.title('a')).toBe('Before');
  house.end();
});
