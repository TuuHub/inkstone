/**
 * A program that asks to be let in, through `/oauth/…` and `/mcp` themselves: the owner says yes,
 * codes are exchanged rightly and wrongly, tokens renewed and taken back, the agent sent away, up
 * to three at once.
 *
 * Covers: a code once, for the app and the address it was made for and with its proof; what renews;
 * that an agent that was sent away is given nothing and what it holds opens nothing.
 * Bounds: one agent, at most two yeses, journeys of seven steps.
 * Not covered: the clock (`entry.test.ts` has the ten minutes and the two), apps that describe
 * themselves at an address, scripts under `/v1`.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';

type Lie = 'none' | 'proof' | 'app' | 'address';
type Act = { op: 'yes' } | { op: 'exchange'; lie: Lie } | { op: 'renew' } | { op: 'revoke' } | { op: 'away' };
interface Seen { given: Record<string, number>; goneOpen: number; revokedOpen: number; wrong: string[] }

const ORIGIN = 'http://localhost:4680';
const BACK = 'http://localhost:3333/back';
const VERIFIER = 'v'.repeat(50);

async function open() {
  const folder = mkdtempSync(join(tmpdir(), 'grant-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
  const ask = async (method: string, path: string, headers: Record<string, string>, body?: string) => {
    const response = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers, body }), { upgrade: () => null, wait: () => undefined }) as Response;
    return { status: response.status, data: await response.json() as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const form = (path: string, given: Record<string, string>) => ask('POST', path, {}, new URLSearchParams(given).toString());
  const link = app.auth.makeLink().split('#')[1];
  const cookie = (await ask('POST', '/api/login/link', {}, JSON.stringify({ code: link }))).cookie;
  const registered = async (name: string) => (await ask('POST', '/oauth/register', {}, JSON.stringify({ client_name: name, redirect_uris: [BACK] }))).data.client_id as string;
  const [client, other] = [await registered('Kettle'), await registered('Other')];
  if (!cookie || !client) throw new Error('not set up');
  return {
    folder, server, app, ask, form, cookie, client, other,
    codes: [] as string[], given: {} as Record<string, number>, access: [] as string[], refresh: [] as string[],
    // Which agent each code and token was made for, and which of those were sent away. One that is
    // allowed again after that is another.
    of: {} as Record<string, string>, gone: new Set<string>(), revoked: new Set<string>(), wrong: [] as string[],
  };
}
type World = Awaited<ReturnType<typeof open>>;

async function perform(world: World, act: Act): Promise<void> {
  const { ask, form, cookie, client, other, wrong } = world;
  // What was sent away before this began. Of what is done at the same time, either may come first.
  const before = new Set(world.gone);
  const keep = (said: { status: number; data: any }, of: string, how: string) => {
    if (said.status !== 200) return;
    if (before.has(of)) wrong.push(`${how} gave tokens to one that was sent away`);
    world.access.push(said.data.access_token as string);
    world.refresh.push(said.data.refresh_token as string);
    world.of[said.data.access_token as string] = of;
    world.of[said.data.refresh_token as string] = of;
  };
  switch (act.op) {
    case 'yes': {
      if (world.codes.length >= 2) return;
      const asked = { client_id: client, redirect_uri: BACK, response_type: 'code', code_challenge_method: 'S256', code_challenge: new Bun.CryptoHasher('sha256').update(VERIFIER).digest('base64url') };
      const said = await ask('POST', '/api/oauth/allow', { cookie }, JSON.stringify({ asked, name: 'Kettle', may: 'write', spaces: null }));
      const code = new URL(said.data.to as string).searchParams.get('code')!;
      world.codes.push(code);
      world.given[code] = 0;
      // One that was sent away while the yes was under way has no name here any more.
      world.of[code] = world.app.auth.agents().find(({ name }) => name === 'Kettle')?.id ?? '';
      return;
    }
    case 'exchange': {
      const code = world.codes.at(-1);
      if (!code) return;
      const said = await form('/oauth/token', {
        grant_type: 'authorization_code', code, client_id: act.lie === 'app' ? other : client,
        redirect_uri: act.lie === 'address' ? `${BACK}/elsewhere` : BACK, code_verifier: act.lie === 'proof' ? 'w'.repeat(50) : VERIFIER,
      });
      if (said.status === 200) {
        world.given[code]! += 1;
        if (act.lie !== 'none') wrong.push(`tokens for a wrong ${act.lie}`);
      }
      keep(said, world.of[code]!, 'a code');
      return;
    }
    case 'renew': {
      const refresh_token = world.refresh.at(-1);
      if (!refresh_token) return;
      const said = await form('/oauth/token', { grant_type: 'refresh_token', client_id: client, refresh_token });
      keep(said, world.of[refresh_token]!, 'renewing');
      return;
    }
    case 'revoke': {
      const token = world.access.at(-1);
      if (!token) return;
      await form('/oauth/revoke', { token });
      world.revoked.add(token);
      return;
    }
    case 'away': {
      const agent = world.app.auth.agents().find(({ name }) => name === 'Kettle');
      if (agent && (await ask('DELETE', `/api/agents/${agent.id}`, { cookie })).status === 200) world.gone.add(agent.id);
    }
  }
}

const works = async (world: World, key: string) => (await world.ask('POST', '/mcp', { authorization: `Bearer ${key}` }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }))).status === 200;

const counter = host<World, Act, null, Seen>({
  open,
  act: async (world, act) => { await perform(world, act); return null; },
  observe: async (world) => {
    const opens = await Promise.all(world.access.map(async (key) => ({ key, open: await works(world, key) })));
    return {
      given: { ...world.given },
      goneOpen: opens.filter(({ key, open: is }) => is && world.gone.has(world.of[key]!)).length,
      revokedOpen: opens.filter(({ key, open: is }) => is && world.revoked.has(key)).length,
      wrong: [...world.wrong],
    };
  },
  close: async (world) => {
    await world.server.stop(true);
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { counter: typeof counter }>({
  id: 'grant',
  maxSteps: 7,
  concurrency: 3,
  hosts: { counter },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'yes' }, 3), choice<Act>({ op: 'exchange', lie: 'none' }, 5),
    ...(['proof', 'app', 'address'] as const).map((lie) => choice<Act>({ op: 'exchange', lie })),
    choice<Act>({ op: 'renew' }, 2), choice<Act>({ op: 'revoke' }, 2), choice<Act>({ op: 'away' }, 2),
  ],
  act: (world, act) => { world.hosts.counter.send(act); },
  check: (world) => {
    const { given, goneOpen, revokedOpen, wrong } = world.snapshots.counter;
    for (const times of Object.values(given)) assert(times <= 1, 'a-code-is-good-once', `${times} times`);
    assert(!wrong.some((what) => what.startsWith('tokens')), 'only-the-one-that-asked', wrong.join('; '));
    assert(!wrong.some((what) => what.includes('sent away')), 'sent-away-is-given-nothing', wrong.join('; '));
    assert(goneOpen === 0, 'sent-away-opens-nothing', `${goneOpen}`);
    assert(revokedOpen === 0, 'taken-back-opens-nothing', `${revokedOpen}`);
  },
});
