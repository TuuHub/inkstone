/**
 * The doors themselves, while a member signs in by link and by password, opens lines and signs out,
 * and the owner makes her links, gives her less and puts her out, up to three at once.
 *
 * Covers: `/login/link`, `/login/password`, `/devices`, `/account/password`, `/logout`, `/people`,
 * the lines to her pages and who hears on them, through `app.fetch` and `app.hear`.
 * Bounds: one member, one owner, journeys of eight steps.
 * Not covered: passkeys, the waiting after wrong passwords, programs and agents (`grant.tear.ts`),
 * a request whose body is slow to come (`entry.test.ts` shows that one goes through).
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import type { Line } from '#core/server/app.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { MAIN } from '#core/shared/model.ts';
import { BLOCKS } from '#core/shared/protocol.ts';

type Act =
  | { op: 'link' } | { op: 'enter'; which: number } | { op: 'device' } | { op: 'setPassword' } | { op: 'signIn' }
  | { op: 'line' } | { op: 'write' } | { op: 'less' } | { op: 'out' } | { op: 'leave' } | { op: 'raise' };
interface Seen {
  /** Who each cookie ever given to her is taken for now. */
  cookies: { signedOut: boolean; in: boolean; owner: boolean; mayInvite: boolean }[];
  uses: number[];
  out: boolean;
  ownerIn: boolean;
  wrong: string[];
}

const ORIGIN = 'http://localhost:4680';
const EMAIL = 'mei@example.com';
const PASSWORD = 'correct horse';

async function open() {
  const folder = mkdtempSync(join(tmpdir(), 'entry-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
  const ask = async (method: string, path: string, cookie = '', body?: unknown) => {
    const response = await app.fetch(new Request(`${ORIGIN}${path}`, { method, headers: { cookie }, body: body === undefined ? undefined : JSON.stringify(body) }), { upgrade: () => null, wait: () => undefined }) as Response;
    return { status: response.status, data: await response.json() as any, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const byLink = (code: string) => ask('POST', '/api/login/link', '', { code });
  const codeOf = (link: string) => link.split('#')[1]!;
  const owner = (await byLink(codeOf(app.auth.makeLink()))).cookie;
  const invited = await ask('POST', '/api/people', owner, { email: EMAIL });
  // A journey from anywhere else would find nothing, and look like a good one.
  if (invited.status !== 201) throw new Error(`not invited: ${invited.status}`);
  const world = {
    folder, server, app, ask, byLink, codeOf, owner, id: invited.data.person.id as string,
    links: [codeOf(invited.data.link as string)], uses: [0] as number[], cookies: [] as string[],
    signedOut: new Set<string>(), lines: [] as (Line & { closed: boolean; heard: string[]; cookie: string })[],
    out: false, less: false, written: 0, wrong: [] as string[],
  };
  // She is in already, with a page open and another link waiting, so that journeys begin where it matters.
  for (const act of [{ op: 'enter', which: 0 }, { op: 'line' }, { op: 'link' }] as const) await perform(world, act);
  if (world.cookies.length !== 1 || world.lines.length !== 1 || world.links.length !== 2) throw new Error('not set up');
  return world;
}
type World = Awaited<ReturnType<typeof open>>;

/** Her newest way in that was not signed out of. */
const mine = (world: World) => world.cookies.findLast((cookie) => !world.signedOut.has(cookie)) ?? '';

async function perform(world: World, act: Act): Promise<void> {
  const { app, ask, owner, id, wrong } = world;
  // What was so before this began. Of what is done at the same time, either may come first.
  const [wasOut, wasLess] = [world.out, world.less];
  const keep = (link: string) => { world.links.push(world.codeOf(link)); world.uses.push(0); };
  const letIn = (said: { status: number; cookie: string }) => {
    if (said.status !== 200) return;
    if (wasOut) wrong.push(`${act.op} let her in after she was put out`);
    world.cookies.push(said.cookie);
  };
  switch (act.op) {
    case 'link': {
      const said = await ask('POST', `/api/people/${id}/link`, owner);
      if (said.status === 200) keep(said.data.link as string);
      return;
    }
    case 'enter': {
      const at = world.links.length - 1 - (act.which % world.links.length);
      const said = await world.byLink(world.links[at]!);
      if (said.status === 200) world.uses[at]! += 1;
      letIn(said);
      return;
    }
    case 'device': {
      const said = await ask('POST', '/api/devices', mine(world));
      if (said.status === 200) keep(said.data.link as string);
      return;
    }
    case 'setPassword': await ask('POST', '/api/account/password', mine(world), { password: PASSWORD }); return;
    case 'signIn': letIn(await ask('POST', '/api/login/password', '', { email: EMAIL, password: PASSWORD })); return;
    case 'line': {
      const cookie = mine(world);
      let session = '';
      await app.fetch(new Request(`${ORIGIN}/sync`, { headers: { cookie } }), { upgrade: (name) => { session = name; return new Response(); }, wait: () => undefined });
      if (!session) return;
      const line = {
        id: crypto.randomUUID(), session, ready: false, many: false, awake: 0, here: null, closed: false, heard: [] as string[], cookie,
        send(message: string | Uint8Array) { if (!this.closed && typeof message === 'string') this.heard.push(message); },
        close() { this.closed = true; app.leave(this); },
      };
      app.lines.add(line);
      world.lines.push(line);
      app.hear(line, JSON.stringify({ type: 'hello', blocks: BLOCKS, sync: 0, db: '' }));
      return;
    }
    // The owner writes something she would see, and every line is looked at for who heard it.
    case 'write': {
      const word = `word-${world.written += 1}`;
      app.store.apply({ id: `change-${word}`, model: 'post', record: `post-${word}`, op: 'create', set: { title: word, space: MAIN }, at: new Date().toISOString() }, 'owner');
      for (const line of world.lines) {
        if (!line.heard.some((message) => message.includes(word))) continue;
        if (world.out) wrong.push(`a line of hers heard ${word} after she was put out`);
        else if (world.signedOut.has(line.cookie)) wrong.push(`a line that was signed out heard ${word}`);
      }
      return;
    }
    case 'less': {
      const said = await ask('PATCH', `/api/people/${id}`, owner, { may: 'read' });
      if (said.status === 200) world.less = true;
      return;
    }
    case 'out': {
      const said = await ask('DELETE', `/api/people/${id}`, owner);
      if (said.status === 200) world.out = true;
      return;
    }
    case 'leave': {
      const cookie = mine(world);
      if (!cookie) return;
      if ((await ask('POST', '/api/logout', cookie)).status === 200) world.signedOut.add(cookie);
      return;
    }
    // She tries to give herself more, and then she is asked what she may.
    case 'raise': {
      const said = await ask('PATCH', `/api/people/${id}`, mine(world), { may: 'publish' });
      if (said.status === 200) wrong.push('she changed what she may');
      const may = (await ask('GET', '/api/me', mine(world))).data.may as string | undefined;
      if (wasLess && may && may !== 'read') wrong.push(`she was given less and may ${may}`);
    }
  }
}

const doors = host<World, Act, null, Seen>({
  open,
  act: async (world, act) => { await perform(world, act); return null; },
  observe: async (world) => ({
    cookies: await Promise.all(world.cookies.map(async (cookie) => {
      const me = (await world.ask('GET', '/api/me', cookie)).data as { in: boolean; owner: boolean };
      return { signedOut: world.signedOut.has(cookie), in: me.in, owner: me.owner, mayInvite: (await world.ask('GET', '/api/people', cookie)).status === 200 };
    })),
    uses: [...world.uses],
    out: world.out,
    ownerIn: (await world.ask('GET', '/api/people', world.owner)).status === 200,
    wrong: [...world.wrong],
  }),
  close: async (world) => {
    for (const line of world.lines) if (!line.closed) line.close(1000);
    await world.server.stop(true);
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { doors: typeof doors }>({
  id: 'entry',
  maxSteps: 8,
  concurrency: 3,
  hosts: { doors },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'enter', which: 0 }, 4), choice<Act>({ op: 'enter', which: 1 }),
    choice<Act>({ op: 'line' }, 3), choice<Act>({ op: 'write' }, 3), choice<Act>({ op: 'out' }, 2), choice<Act>({ op: 'leave' }, 2),
    ...(['link', 'device', 'setPassword', 'signIn', 'less', 'raise'] as const).map((op) => choice<Act>({ op })),
  ],
  act: (world, act) => { world.hosts.doors.send(act); },
  check: (world) => {
    const { cookies, uses, out, ownerIn, wrong } = world.snapshots.doors;
    for (const times of uses) assert(times <= 1, 'a-link-lets-in-once', `${times} times`);
    for (const one of cookies) {
      assert(!(out && one.in), 'who-is-put-out-is-out', JSON.stringify(one));
      assert(!(one.signedOut && one.in), 'who-signed-out-is-out', JSON.stringify(one));
      assert(!one.owner && !one.mayInvite, 'nobody-raises-themselves', JSON.stringify(one));
    }
    assert(ownerIn, 'the-owner-stays-in', 'the owner is not let through');
    assert(!wrong.some((what) => what.includes('heard')), 'who-is-out-hears-nothing', wrong.join('; '));
    assert(!wrong.some((what) => !what.includes('heard')), 'nothing-past-her-rights', wrong.join('; '));
  },
});
