// The door in front of every preview. Traefik asks it about each request (`/guard`), and whoever
// has not signed in is sent here. That opens all of them, but each is only given a pass of its own:
// what runs in a preview is not on main yet, and never gets to see who somebody is.

import { rename } from 'node:fs/promises';
import { join } from 'node:path';

import { hashToken, passkeys, sessionCookie } from '@bunizao/sign-in';

import { Workflows } from './checks.ts';
import { Members, SESSION_DAYS, type Member } from './members.ts';
import { askOwner, ownerBack } from './owner.ts';
import { drawJoin, drawList, drawNone, drawPeople, drawSignIn, wordsFor, type Words } from './page.ts';
import { readPass, writePass } from './pass.ts';
import { addressOf, ASKED, placeAt, STATE, type Asked, type Settings, type Shown } from './settings.ts';

/** In a preview. It is taken out of what the preview is sent. */
const PASS = '__Host-door';
/** The way in with a pass in the address, which no preview has a page at. */
const ENTER = '/-door';
const ENTER_MS = 60_000;
const DAY = 24 * 60 * 60_000;
const PASS_DAYS = 30;
/** What brings a key of its own, or is asked for by a frame that has no cookies: nothing in it is anybody's. */
const OPEN = /^\/(?:(?:assets|face|media|widget|v1|\.well-known)\/|mcp\/?$|oauth\/(?:register|token)$)/u;
const NAME = 40;
/** So long the owner has at their own site, in days: a quarter of an hour. */
const AWAY_DAYS = 1 / 96;
/** GitHub is asked for what it did not say by itself. */
const ASK_GITHUB_MS = 10 * 60_000;
const LARGEST = 512 * 1024;
/** Whoever waits for one that is asleep comes back every few seconds. It is written down less often. */
const ASKED_MS = 5000;

const KEPT_OUT = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200, more: Record<string, string> = {}) => Response.json(body, { status, headers: { ...KEPT_OUT, ...more } });
const page = (html: string, status = 200) => new Response(html, {
  status,
  headers: { ...KEPT_OUT, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' https://avatars.githubusercontent.com; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
});
function to(address: string, cookies: string[] = []): Response {
  const headers = new Headers({ ...KEPT_OUT, Location: address });
  for (const one of cookies) headers.append('Set-Cookie', one);
  return new Response(null, { status: 302, headers });
}

/** A path in the same place, and nothing that leads elsewhere. */
export const inside = (path: string | null): string => (path && /^\/(?![/\\])[^\s\\]*$/u.test(path) ? path : '/');

export function openDoor(set: Settings, folder: string, shown: () => Promise<Shown[]>, { now = Date.now, hook = '' }: { now?: () => number; /** What GitHub signs with. */ hook?: string } = {}) {
  const members = new Members(join(folder, 'door.db'), now);
  const secure = set.door.startsWith('https:');
  const checks = new Workflows(members.db, now);
  const named = (name: string) => (secure ? `__Host-${name}` : name);
  const session = sessionCookie({ name: named('session'), days: SESSION_DAYS, secure });
  const away = sessionCookie({ name: named('away'), days: AWAY_DAYS, secure });
  /** How this browser came in last, so that nobody is asked twice which way is theirs. */
  const way = {
    set: (which: 'owner' | 'passkey' | '') => `${named('way')}=${which}; Path=/; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Lax; Max-Age=${which ? 365 * 24 * 60 * 60 : 0}`,
    read: ({ headers }: Request) => new RegExp(`(?:^|;\\s*)${named('way')}=(owner|passkey)(?:;|$)`, 'u').exec(headers.get('cookie') ?? '')?.[1] ?? null,
  };
  const pass = sessionCookie({ name: PASS, days: PASS_DAYS });
  const keys = passkeys({ origin: set.door, userVerification: 'preferred', challenges: members.challenges, onRefused: (error) => console.warn('A passkey was refused:', error) });

  const hashOf = (request: Request): string | null => { const token = session.read(request.headers); return token && hashToken(token); };
  const memberOf = (request: Request): Member | null => { const hash = hashOf(request); return hash ? members.session(hash) : null; };

  const listed = async () => (await shown()).map((one) => ({ ...one, checks: checks.of(one.head) }));

  /** What somebody who asks for something in a preview gets instead of it, or null when they have a pass. */
  function stopped({ pr, place }: Shown, asked: URL, headers: Headers, looks: boolean): Response | null {
    if (asked.pathname === ENTER) {
      const given = readPass(members.secret, 'enter', asked.searchParams.get('pass'), pr, now());
      const back = inside(asked.searchParams.get('to'));
      if (!given || !members.session(given.session)) return to(`${set.door}/open?pr=${pr}&to=${encodeURIComponent(back)}`);
      // Whole, since Traefik would otherwise take it for a place at the door.
      return to(addressOf(set, place) + back, [pass.set(writePass(members.secret, 'pass', { ...given, until: now() + PASS_DAYS * DAY }))]);
    }
    const has = readPass(members.secret, 'pass', pass.read(headers), pr, now());
    if (has && members.session(has.session)) return null;
    return looks ? to(`${set.door}/open?pr=${pr}&to=${encodeURIComponent(asked.pathname + asked.search)}`) : json({ error: 'door' }, 401);
  }
  const isPage = (method: string | null, headers: Headers) => method === 'GET' && (headers.get('accept') ?? '').includes('text/html');

  /** Whether a request may go on to a preview, as Traefik asks for each. */
  async function guard({ headers }: Request): Promise<Response> {
    const place = placeAt(set, headers.get('x-forwarded-host') ?? '');
    const one = place && (await shown()).find((each) => each.place === place);
    if (!one) return new Response(null, { status: 404 });
    const asked = new URL(headers.get('x-forwarded-uri') ?? '/', addressOf(set, one.place));
    const no = OPEN.test(asked.pathname) ? null : stopped(one, asked, headers, isPage(headers.get('x-forwarded-method'), headers));
    if (no) return no;
    const rest = (headers.get('cookie') ?? '').split(/;\s*/u).filter((each) => each && !each.startsWith(`${PASS}=`)).join('; ');
    // Traefik puts this in the place of what came, or leaves none.
    return new Response(null, { headers: rest ? { Cookie: rest } : {} });
  }

  const came: Asked = {};
  /** In the place of a preview that is not running. Only a page that somebody opens wakes one: a tab that lies open somewhere asks for ever. */
  async function instead(request: Request, place: string, words: Words): Promise<Response> {
    const one = (await listed()).find((each) => each.place === place) ?? null;
    const { pathname, search } = new URL(request.url);
    if (one?.asleep) {
      const looks = isPage(request.method, request.headers);
      const no = stopped(one, new URL(pathname + search, addressOf(set, place)), request.headers, looks);
      if (no) return no;
      if (!looks) return json({ error: 'asleep' }, 503);
      if (now() - (came[place] ?? 0) >= ASKED_MS) {
        came[place] = now();
        const file = join(folder, ASKED);
        await Bun.write(`${file}.new`, JSON.stringify(came));
        await rename(`${file}.new`, file);
      }
    }
    return page(drawNone(words, one, set), 503);
  }

  function signIn(request: Request, person: string): Response {
    const answer = json({ ok: true }, 200, { 'Set-Cookie': session.set(members.startSession(person, request.headers.get('user-agent'))) });
    answer.headers.append('Set-Cookie', way.set('passkey'));
    return answer;
  }
  const no = (error: string, status = 400) => json({ error }, status);

  function signedOut(): Response {
    const answer = json({ ok: true }, 200, { 'Set-Cookie': session.clear() });
    // Otherwise the owner would be in again at once.
    answer.headers.append('Set-Cookie', way.set(''));
    return answer;
  }

  async function act(what: string, request: Request): Promise<Response> {
    if (request.headers.get('origin') !== set.door) return no('origin', 403);
    const said = await request.json().catch(() => null) as Record<string, unknown> | null ?? {};
    const text = (name: string) => (typeof said[name] === 'string' ? said[name] : '');
    const called = () => text('name').replace(/\s+/gu, ' ').trim().slice(0, NAME);
    const taken = (name: string) => members.list().some((one) => one.name === name);
    if (what === 'ask') return json(await keys.askToUse());
    if (what === 'in') {
      const used = await keys.use(said.answer, (id) => members.passkey(id));
      if (used === 'unknown' || used === 'refused') return no(used, 401);
      members.used(used.passkey.id, used.counter);
      return signIn(request, used.passkey.person);
    }
    if (what === 'join' || what === 'join-ask') {
      const link = members.linkFor(text('code'));
      if (!link) return no('link', 404);
      const name = link.person?.name ?? called();
      if (!name) return no('name');
      if (!link.person && taken(name)) return no('taken');
      if (what === 'join-ask') return json(await keys.askToMake({ user: { id: link.person?.id ?? crypto.randomUUID(), name }, site: 'Inkstone previews', have: link.person ? members.passkeysOf(link.person.id) : [] }));
      const made = await keys.make(said.answer);
      const member = made === 'refused' ? null : members.join(text('code'), name, made);
      return member ? signIn(request, member.id) : no('refused', 401);
    }
    if (what === 'link') { const link = members.linkFor(text('code')); return link ? json({ name: link.name, known: link.person !== null, from: members.list().find(({ owner }) => owner)?.name ?? '' }) : no('link', 404); }

    const me = memberOf(request);
    if (!me) return no('in', 401);
    if (what === 'out') { members.endSession(hashOf(request)!); return signedOut(); }
    // Another device of one's own. The owner has their own site for that.
    if (what === 'device') return me.owner ? no('owner') : json({ link: `${set.door}/join#${members.makeLink({ person: me.id })}` });
    if (!me.owner) return no('owner', 403);
    if (what === 'invite') {
      const name = called();
      return !name ? no('name') : taken(name) ? no('taken') : json({ link: `${set.door}/join#${members.makeLink({ name })}` });
    }
    if (what === 'remove') return members.remove(text('id')) ? json({ ok: true }) : no('person', 404);
    if (what === 'revoke') return members.takeBack(text('id')) ? json({ ok: true }) : no('person', 404);
    return no('what', 404);
  }

  /** The owner is back from their own site. */
  async function back(request: Request, said: URLSearchParams, words: Words): Promise<Response> {
    let came: Awaited<ReturnType<typeof ownerBack>> = null;
    try { came = await ownerBack(set, away.read(request.headers), said, now()); } catch (error) { console.error('The owner could not be let in:', error); }
    if (!came) {
      const answer = page(drawSignIn(words, set, null, '/', words.errors.refused), 401);
      for (const one of [away.clear(), way.set('')]) answer.headers.append('Set-Cookie', one);
      return answer;
    }
    return to(came.to, [session.set(members.startSession(members.letOwnerIn(came.name), request.headers.get('user-agent'))), way.set('owner'), away.clear()]);
  }

  const files: Record<string, string> = { '/client.js': 'text/javascript', '/style.css': 'text/css', '/icon.svg': 'image/svg+xml', '/inter-latin-wght-normal.woff2': 'font/woff2' };

  async function fetch(request: Request): Promise<Response> {
    const { pathname, searchParams, host } = new URL(request.url);
    if (pathname === '/guard') return await guard(request);
    const words: Words = wordsFor(request.headers.get('accept-language'));
    const type = files[pathname];
    if (type) return new Response(Bun.file(join(import.meta.dir, 'page', pathname)), { headers: { 'Content-Type': type, 'Cache-Control': type.startsWith('font/') ? 'public, max-age=31536000' : 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
    // A preview that is not running has no other place to go.
    const place = placeAt(set, request.headers.get('host') ?? host);
    if (place !== null) return await instead(request, place, words);
    if (request.method === 'POST' && pathname === '/hook') return checks.hear(hook, request.headers.get('x-hub-signature-256'), await request.text()) ? json({ ok: true }) : no('signature', 401);
    if (request.method === 'POST' && pathname.startsWith('/api/')) return await act(pathname.slice('/api/'.length), request);
    if (request.method !== 'GET' && request.method !== 'HEAD') return no('method', 405);
    if (pathname === '/health') return new Response('ok');
    // For the workflow, which says in the pull request when it is there.
    const status = /^\/status\/(\d{1,9})$/u.exec(pathname);
    if (status) { const one = (await shown()).find((each) => each.pr === Number(status[1])); return json({ commit: one?.commit ?? null, state: one?.state ?? null, address: one ? addressOf(set, one.place) : null }); }
    if (pathname === '/join') return page(drawJoin(words));
    if (pathname === '/owner') { const { address, gone } = askOwner(set, inside(searchParams.get('to')), now()); return to(address, [away.set(gone)]); }
    if (pathname === '/owner/back') return await back(request, searchParams, words);
    if (pathname !== '/' && pathname !== '/people' && pathname !== '/open') return new Response(null, { status: 404 });
    const me = memberOf(request);
    if (!me) {
      const here = pathname + new URL(request.url).search;
      return way.read(request) === 'owner' ? to(`/owner?to=${encodeURIComponent(here)}`) : page(drawSignIn(words, set, way.read(request), here));
    }
    if (pathname === '/') return page(drawList(words, me, await listed(), set, now()));
    if (pathname === '/people') return page(drawPeople(words, me, members.list(), me.owner ? members.invited() : [], set, now()));
    const wanted = (await shown()).find((one) => one.pr === Number(searchParams.get('pr')));
    if (!wanted) return to('/');
    const enter = writePass(members.secret, 'enter', { pr: wanted.pr, session: hashOf(request)!, until: now() + ENTER_MS });
    return to(`${addressOf(set, wanted.place)}${ENTER}?pass=${enter}&to=${encodeURIComponent(inside(searchParams.get('to')))}`);
  }

  /** What GitHub said while this was not there. */
  async function catchUp(): Promise<void> {
    try { await checks.ask(set.repo, (await shown()).map(({ head }) => head)); } catch (error) { console.warn(String(error)); }
  }

  return { fetch, members, checks, catchUp };
}

if (import.meta.main) {
  const { settings } = await import('./settings.ts');
  const folder = process.env.DATA_DIR ?? 'data/previews';
  const state = Bun.file(join(process.env.STATE_DIR ?? folder, STATE));
  const { fetch, catchUp } = openDoor(settings(), folder, async () => await state.json().catch(() => []) as Shown[], { hook: process.env.HOOK_SECRET });
  void catchUp();
  setInterval(() => void catchUp(), ASK_GITHUB_MS);
  const server = Bun.serve({ port: Number(process.env.PORT ?? 4690), idleTimeout: 30, maxRequestBodySize: LARGEST, fetch });
  console.log(`The door is on port ${server.port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.stop(true); process.exit(0); });
}
