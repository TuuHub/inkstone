// The door in front of every preview. Traefik asks it about each request (`/guard`), and whoever
// has not signed in is sent here. One passkey opens all of them, but each is only given a pass of
// its own: what runs in a preview is not on main yet, and never gets to see who somebody is.

import { join } from 'node:path';

import { hashToken, passkeys, sessionCookie } from '@bunizao/sign-in';

import { Members, SESSION_DAYS, type Member } from './members.ts';
import { drawJoin, drawList, drawNone, drawSignIn, wordsFor, type Words } from './page.ts';
import { readPass, writePass } from './pass.ts';
import { addressOf, placeAt, STATE, type Settings, type Shown } from './settings.ts';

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

const KEPT_OUT = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const json = (body: unknown, status = 200, more: Record<string, string> = {}) => Response.json(body, { status, headers: { ...KEPT_OUT, ...more } });
const page = (html: string, status = 200) => new Response(html, {
  status,
  headers: { ...KEPT_OUT, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
});
const to = (address: string, more: Record<string, string> = {}) => new Response(null, { status: 302, headers: { ...KEPT_OUT, Location: address, ...more } });

/** A path in the same place, and nothing that leads elsewhere. */
export const inside = (path: string | null): string => (path && /^\/(?![/\\])[^\s\\]*$/u.test(path) ? path : '/');

export function openDoor(set: Settings, folder: string, shown: () => Promise<Shown[]>, now = Date.now) {
  const members = new Members(join(folder, 'door.db'), now);
  const secure = set.door.startsWith('https:');
  const session = sessionCookie({ name: secure ? '__Host-session' : 'session', days: SESSION_DAYS, secure });
  const pass = sessionCookie({ name: PASS, days: PASS_DAYS });
  const keys = passkeys({ origin: set.door, userVerification: 'preferred', challenges: members.challenges, onRefused: (error) => console.warn('A passkey was refused:', error) });

  const hashOf = (request: Request): string | null => { const token = session.read(request.headers); return token && hashToken(token); };
  const memberOf = (request: Request): Member | null => { const hash = hashOf(request); return hash ? members.session(hash) : null; };

  /** Whether a request may go on to a preview, as Traefik asks for each. */
  async function guard({ headers }: Request): Promise<Response> {
    const place = placeAt(set, headers.get('x-forwarded-host') ?? '');
    const pr = place && (await shown()).find((one) => one.place === place)?.pr;
    if (!place || !pr) return new Response(null, { status: 404 });
    const asked = new URL(headers.get('x-forwarded-uri') ?? '/', addressOf(set, place));
    const goes = () => {
      const rest = (headers.get('cookie') ?? '').split(/;\s*/u).filter((one) => one && !one.startsWith(`${PASS}=`)).join('; ');
      // Traefik puts this in the place of what came, or leaves none.
      return new Response(null, { headers: rest ? { Cookie: rest } : {} });
    };
    if (asked.pathname === ENTER) {
      const given = readPass(members.secret, 'enter', asked.searchParams.get('pass'), pr, now());
      const back = inside(asked.searchParams.get('to'));
      if (!given || !members.session(given.session)) return to(`${set.door}/open?pr=${pr}&to=${encodeURIComponent(back)}`);
      // Whole, since Traefik would otherwise take it for a place at the door.
      return to(addressOf(set, place) + back, { 'Set-Cookie': pass.set(writePass(members.secret, 'pass', { ...given, until: now() + PASS_DAYS * DAY })) });
    }
    const has = readPass(members.secret, 'pass', pass.read(headers), pr, now());
    if (has && members.session(has.session)) return goes();
    if (OPEN.test(asked.pathname)) return goes();
    const looks = headers.get('x-forwarded-method') === 'GET' && (headers.get('accept') ?? '').includes('text/html');
    return looks ? to(`${set.door}/open?pr=${pr}&to=${encodeURIComponent(asked.pathname + asked.search)}`) : json({ error: 'door' }, 401);
  }

  const signIn = (request: Request, person: string) => json({ ok: true }, 200, { 'Set-Cookie': session.set(members.startSession(person, request.headers.get('user-agent'))) });
  const no = (error: string, status = 400) => json({ error }, status);

  async function act(what: string, request: Request): Promise<Response> {
    if (request.headers.get('origin') !== set.door) return no('origin', 403);
    const said = await request.json().catch(() => null) as Record<string, unknown> | null ?? {};
    const text = (name: string) => (typeof said[name] === 'string' ? said[name] : '');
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
      const name = link.person?.name ?? text('name').replace(/\s+/gu, ' ').trim().slice(0, NAME);
      if (!name) return no('name');
      if (!link.person && members.list().some((one) => one.name === name)) return no('taken');
      if (what === 'join-ask') return json(await keys.askToMake({ user: { id: link.person?.id ?? crypto.randomUUID(), name }, site: 'Inkstone previews', have: link.person ? members.passkeysOf(link.person.id) : [] }));
      const made = await keys.make(said.answer);
      const member = made === 'refused' ? null : members.join(text('code'), name, made);
      return member ? signIn(request, member.id) : no('refused', 401);
    }
    if (what === 'link') { const link = members.linkFor(text('code')); return link ? json({ name: link.person?.name ?? null }) : no('link', 404); }

    const me = memberOf(request);
    if (!me) return no('in', 401);
    if (what === 'out') { members.endSession(hashOf(request)!); return json({ ok: true }, 200, { 'Set-Cookie': session.clear() }); }
    // Another device of one's own.
    if (what === 'device') return json({ link: `${set.door}/join#${members.makeLink(me.id)}` });
    if (!me.first) return no('first', 403);
    if (what === 'invite') return json({ link: `${set.door}/join#${members.makeLink()}` });
    if (what === 'remove') return text('id') !== me.id && members.remove(text('id')) ? json({ ok: true }) : no('person', 404);
    return no('what', 404);
  }

  const files: Record<string, string> = { '/client.js': 'text/javascript', '/style.css': 'text/css', '/icon.svg': 'image/svg+xml' };

  async function fetch(request: Request): Promise<Response> {
    const { pathname, searchParams, host } = new URL(request.url);
    if (pathname === '/guard') return await guard(request);
    const words: Words = wordsFor(request.headers.get('accept-language'));
    const type = files[pathname];
    if (type) return new Response(Bun.file(join(import.meta.dir, 'page', pathname)), { headers: { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
    // A preview that is not running has no other place to go.
    const place = placeAt(set, request.headers.get('host') ?? host);
    if (place !== null) return page(drawNone(words, (await shown()).find((one) => one.place === place) ?? null, set), 503);
    if (request.method === 'POST' && pathname.startsWith('/api/')) return await act(pathname.slice('/api/'.length), request);
    if (request.method !== 'GET' && request.method !== 'HEAD') return no('method', 405);
    if (pathname === '/health') return new Response('ok');
    // For the workflow, which says in the pull request when it is there.
    const status = /^\/status\/(\d{1,9})$/u.exec(pathname);
    if (status) { const one = (await shown()).find((each) => each.pr === Number(status[1])); return json({ commit: one?.commit ?? null, state: one?.state ?? null, address: one ? addressOf(set, one.place) : null }); }
    if (pathname === '/join') return page(drawJoin(words));
    if (pathname !== '/' && pathname !== '/open') return new Response(null, { status: 404 });
    const me = memberOf(request);
    if (!me) return page(drawSignIn(words));
    if (pathname === '/') return page(drawList(words, me, members.list(), await shown(), set, now()));
    const wanted = (await shown()).find((one) => one.pr === Number(searchParams.get('pr')));
    if (!wanted) return to('/');
    const enter = writePass(members.secret, 'enter', { pr: wanted.pr, session: hashOf(request)!, until: now() + ENTER_MS });
    return to(`${addressOf(set, wanted.place)}${ENTER}?pass=${enter}&to=${encodeURIComponent(inside(searchParams.get('to')))}`);
  }

  return { fetch, members };
}

if (import.meta.main) {
  const { settings } = await import('./settings.ts');
  const folder = process.env.DATA_DIR ?? 'data/previews';
  const state = Bun.file(join(process.env.STATE_DIR ?? folder, STATE));
  const { fetch } = openDoor(settings(), folder, async () => await state.json().catch(() => []) as Shown[]);
  const server = Bun.serve({ port: Number(process.env.PORT ?? 4690), idleTimeout: 30, maxRequestBodySize: 64 * 1024, fetch });
  console.log(`The door is on port ${server.port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.stop(true); process.exit(0); });
}
