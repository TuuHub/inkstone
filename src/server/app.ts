// Everything the server answers, on one port: the app, its socket, the agents'
// door, the site's door and the built-in reader.

import { createHash } from 'node:crypto';
import * as Y from 'yjs';

import { SKILL, skillFor } from '../shared/blocks/guide.ts';
import { ID, isBody, langsOf, MAIN, NEW_SETTINGS, SETTINGS } from '../shared/model.ts';
import { BLOCKS, BODY, readBody, writeBody, type FromClient, type FromServer, type Presence } from '../shared/protocol.ts';
import { said } from '../shared/text/widget-code.ts';
import { Agents, instructions, ownBlocks } from './agents.ts';
import { answerQuestion, designBlock, designWidget } from './ask.ts';
import { Auth, hash, OWNER, type Leave, type Permission } from './auth.ts';
import { Shelf } from './blocks.ts';
import { Cards } from './cards.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import { Drafts } from './drafts.ts';
import { Events } from './events.ts';
import { Exports, zip } from './export.ts';
import { faceOf, fetchOut } from './face.ts';
import { asNamed, Files, type Ground } from './files.ts';
import { Guests } from './guests.ts';
import { moveIn } from './home.ts';
import { answerMcp, comesFromElsewhere } from './mcp.ts';
import { OAuth, type AskedFor } from './oauth.ts';
import { allModels, providerMark, searchModels } from './outside.ts';
import { Outlets, type OutletInput } from './outlets.ts';
import { Photos } from './photos.ts';
import { previewPiece } from './preview.ts';
import { FOLLOW, renderList, renderPost } from './reader.ts';
import { Releases, type Published } from './release.ts';
import { Remarks } from './remarks.ts';
import type { BucketInput } from './s3.ts';
import { Sites } from './sites.ts';
import { Songs } from './songs.ts';
import { Store } from './store.ts';
import { Texts } from './text.ts';
import { UnreadEdits } from './unread.ts';
import { Widgets, WidgetTrouble } from './widgets/index.ts';

/** One browser that is connected. */
export interface Line {
  readonly session: string;
  /** It said what it has, and hears of everything from then on. */
  ready: boolean;
  send(message: string | Uint8Array): void;
  close(code: number, reason?: string): void;
}

/** What only the server underneath can do with a request. */
export interface Hold<Taken> {
  /** Makes it a line for that session: an answer to give, nothing when it is taken care of, null when it cannot be done. */
  upgrade(session: string): Taken | null;
  /** Its answer may take as long as it likes. */
  wait(): void;
}

/** The app's own files. An address without one of its own gets the page. */
export interface Pages {
  index(): Promise<string>;
  file(path: string, request: Request, headers: Record<string, string>): Promise<Response>;
}

export type App = ReturnType<typeof createApp>;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const no = (status: number, error = '') => json({ error }, status);

/** A draft is shown in a frame, and says when it is there. */
const DRAFT_POLICY = (origin: string) => `${READER_POLICY(origin)}; script-src ${origin}/widgets.js 'sha256-${createHash('sha256').update(FOLLOW).digest('base64')}'; frame-ancestors 'self'`;
const READER_POLICY = (origin: string) => `default-src 'none'; img-src * data:; media-src *; frame-src https: ${origin}/widget/; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;
/** `site`: where the styles and letters of previews come from. They run no scripts. */
const appPolicy = (site: string, cards: string) => [
  "default-src 'self'", `img-src 'self' https: data: blob: ${cards}`, "media-src 'self' https: blob:", "connect-src 'self' ws: wss: https:",
  `style-src 'self' 'unsafe-inline' ${site}`, `font-src 'self' data: ${site}`, `frame-src 'self' https: blob: data: ${site}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

export function createApp(config: Config, { db, ground, pages, times, reach }: { db: Database; ground: Ground; pages: Pages; times?: { every: number; late: number }; /** How agents that wait at an address are told. */ reach?: ConstructorParameters<typeof Events>[4] }) {
  const store = new Store(db);
  const texts = new Texts(config.songSources);
  const sites = new Sites(store, config);
  const cards = new Cards(store, config);
  const songs = new Songs(db, config, sites);
  const shelf = new Shelf(store, texts, config, songs);
  const files = new Files(db, ground, config.bucket, config.origin);
  const outlets = new Outlets(store, sites, shelf, files, cards);
  const releases = new Releases(store, texts, shelf, config, sites, outlets, times);
  const drafts = new Drafts(db, store, releases, sites, config);
  const exports = new Exports(store, texts, config, files);
  const unread = new UnreadEdits(store);
  const widgets = new Widgets(db, files, pages, config.origin);
  shelf.heights = (name) => widgets.known(name);
  const guests = new Guests(db, store, texts, new URL(config.origin).protocol === 'https:');
  const auth = new Auth(db, config.origin);
  const oauth = new OAuth(db, auth, config.origin, () => store.settings.name);
  const guard = () => ({ 'Content-Security-Policy': appPolicy(sites.origins().join(' '), sites.cards().join(' ')), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  const lines = new Set<Line>();
  const tell = (message: string | Uint8Array, but?: unknown) => { for (const line of lines) if (line.ready && line !== but) line.send(message); };

  const send = (message: FromServer) => tell(JSON.stringify(message));
  const present = (presence: Presence) => send({ type: 'presence', presence });
  const photos = new Photos(config);

  // First, so that a page has heard of a comment before it hears that an agent has.
  store.onActions((actions) => send({ type: 'sync', actions }));
  const events = new Events(store, auth, config.origin, (states) => send({ type: 'agents', agents: states }), reach);
  const agents = new Agents(store, texts, releases, config, unread, present, photos, new Remarks(store, texts), drafts, exports, guests, sites, files, events, shelf, outlets, widgets);
  store.onBody(({ from, ...change }) => {
    // Whoever wrote it has it.
    tell(writeBody({ kind: BODY.update, ...change }), from);
  });

  // --- The socket ------------------------------------------------------------------

  /** A device that was signed out hears nothing more. */
  const hangUp = (session: string | null) => { for (const line of lines) if (line.session === session) line.close(4401, 'signed out'); };

  function hear(line: Line, message: string | Uint8Array): void {
    try {
      if (typeof message === 'string') hearRecord(line, JSON.parse(message) as FromClient);
      else hearBody(line, message);
    } catch (error) {
      console.error('socket', error);
      line.close(1003);
    }
  }

  function hearRecord(line: Line, message: FromClient): void {
    const answer = (reply: FromServer) => line.send(JSON.stringify(reply));
    if (message.type === 'hello') {
      if (!(message.blocks >= BLOCKS)) {
        answer({ type: 'old' });
        line.close(4426, 'old');
        return;
      }
      line.ready = true;
      // Before anything is said of what there is.
      const { run } = store;
      const last = store.last();
      const bodies = store.revisions();
      const has = Number(message.sync) || 0;
      const ours = message.db === store.id && has > 0;
      const strayed = ours && store.strayed({ run: message.run, sync: has, rev: Number(message.rev) || 0 });
      if (ours && !strayed) answer({ type: 'since', run, sync: last, actions: store.since(has), bodies });
      else answer({ type: 'all', db: store.id, run, sync: last, records: store.all(), bodies, ...(strayed ? { gone: store.gone() } : {}) });
      answer({ type: 'agents', agents: events.states() });
    } else if (message.type === 'ping') {
      answer({ type: 'pong' });
    } else if (message.type === 'tx') {
      let done: ReturnType<typeof store.apply>;
      try {
        done = store.apply(message.tx);
      } catch (error) {
        // A full disk is no reason to hang up: the page keeps it, and the rest may go through.
        console.error('Not put by:', message.tx.id, error);
        answer({ type: 'stuck', of: message.tx.id });
        return;
      }
      if ('refused' in done) answer({ type: 'refused', tx: message.tx.id, reason: done.refused });
      // One sent twice was told to everyone the first time.
      else answer({ type: 'sync', actions: [done] });
    }
  }

  function hearBody(line: Line, bytes: Uint8Array): void {
    const frame = readBody(bytes);
    if (!line.ready || !isBody(frame.body)) return;
    try {
      answerBody(line, frame);
    } catch (error) {
      console.error('Not put by:', frame.body, error);
      line.send(JSON.stringify({ type: 'stuck', of: frame.body } satisfies FromServer));
    }
  }

  function answerBody(line: Line, frame: ReturnType<typeof readBody>): void {
    if (frame.kind === BODY.ask) {
      const { rev, state } = store.body(frame.body);
      line.send(writeBody({
        kind: BODY.answer, body: frame.body, rev,
        data: frame.data.length ? Y.diffUpdate(state, frame.data) : state,
        vector: Y.encodeStateVectorFromUpdate(state),
      }));
    } else if (frame.kind === BODY.update) {
      const rev = store.write(frame.body, frame.data, 'owner', line);
      // Revision 0 when its post is gone: the page decides what becomes of it.
      line.send(writeBody({ kind: BODY.ack, body: frame.body, number: frame.number, rev: rev ?? 0 }));
    } else if (frame.kind === BODY.keep) {
      store.keepBoth(frame.body, frame.data);
      line.send(writeBody({ kind: BODY.keep, body: frame.body, by: frame.by }));
    }
  }

  // --- The owner's requests ------------------------------------------------------------

  async function api(request: Request, path: string[], url: URL): Promise<Response> {
    const { method } = request;
    if (method !== 'GET' && !auth.sameOrigin(request)) return no(403, 'origin');
    const read = async <T>() => (await request.json().catch(() => ({}))) as T;
    const [area, id, more] = path;

    if (area === 'me' && method === 'GET') {
      const owner = auth.isOwner(request);
      return json({
        owner, passkeys: auth.passkeys(), passwords: auth.passwords(), named: store.settings.name !== NEW_SETTINGS.name, name: store.settings.name, logo: store.settings.logo, logoInk: store.settings.logoInk,
        ...(owner ? {
          person: auth.person(OWNER),
          directives: config.directives,
          code: config.code,
          previews: Boolean(config.preview),
          asks: Boolean(config.ask),
          songSources: config.songSources.map(({ key, label, address }) => ({ key, label, address: address.source })),
          site: config.site ?? { post: `${config.origin}/read/{slug}`, translation: `${config.origin}/read/{slug}/{lang}` },
          draft: config.draft,
          origin: config.origin,
        } : {}),
      }, 200, owner ? { 'Set-Cookie': auth.renewed(request) } : {});
    }
    if (area === 'login' && method === 'POST') {
      if (id === 'link') {
        const { code } = await read<{ code?: string }>();
        const person = auth.useLink(String(code ?? ''));
        if (!person) return no(401, 'link');
        // The first one in most likely writes in the language they browse in.
        const { createdAt, updatedAt } = store.settings;
        const tongue = /^[a-z]{2,3}/u.exec(request.headers.get('accept-language')?.toLowerCase() ?? '')?.[0];
        if (createdAt === updatedAt && tongue) store.set('settings', SETTINGS, { languages: [tongue] }, 'owner');
        return json({ ok: true }, 200, { 'Set-Cookie': auth.startSession(request, person) });
      }
      if (id === 'options') return json(await auth.loginOptions());
      if (id === 'passkey') {
        const person = await auth.login(await read()).catch(() => null);
        return person ? json({ ok: true }, 200, { 'Set-Cookie': auth.startSession(request, person) }) : no(401, 'passkey');
      }
      if (id === 'password') {
        const { email, password } = await read<{ email?: string; password?: string }>();
        const known = await auth.knows(String(email ?? ''), String(password ?? ''));
        if (!known) return no(401, 'password');
        if ('wait' in known) return json({ error: 'wait', seconds: Math.ceil(known.wait / 1000) }, 429);
        return json({ ok: true }, 200, { 'Set-Cookie': auth.startSession(request, known.person) });
      }
      return no(404);
    }

    if (!auth.isOwner(request)) return no(401, 'login');

    switch (area) {
      // What the owner goes by, and at first what the site is called as well.
      case 'account': {
        if (id === 'password') {
          if (method === 'DELETE') { auth.dropPassword(OWNER); return json({ ok: true }); }
          const { password } = await read<{ password?: string }>();
          return method !== 'POST' ? no(405) : await auth.setPassword(OWNER, String(password ?? '')) ? json({ ok: true }) : no(400, 'password');
        }
        if (method !== 'POST') return no(405);
        const { site, name, email } = await read<{ site?: string; name?: string; email?: string }>();
        const first = !auth.person(OWNER);
        const wrong = auth.setPerson(OWNER, String(name ?? ''), String(email ?? ''));
        if (wrong) return no(400, wrong);
        const person = auth.person(OWNER)!;
        const called = typeof site === 'string' ? site.trim().slice(0, 80) : '';
        // Whoever sets it up is most likely who writes.
        const authors = first && !store.settings.authors.length ? { authors: [{ id: crypto.randomUUID(), name: person.name, url: '', avatar: '', bio: '' }] } : {};
        if (called || 'authors' in authors) store.set('settings', SETTINGS, { ...(called ? { name: called } : {}), ...authors }, 'owner');
        return json({ person });
      }
      case 'logout': {
        const here = auth.sessionOf(request);
        if (method !== 'POST') return no(405);
        const cookie = auth.leave(request);
        hangUp(here);
        return json({ ok: true }, 200, { 'Set-Cookie': cookie });
      }
      case 'devices':
        if (method === 'GET') return json({ devices: auth.sessions(request), passkeys: auth.passkeyList() });
        if (method === 'DELETE' && id) { auth.endSession(id); hangUp(id); return json({ ok: true }); }
        // A way in for a phone or another browser, handed over by the owner.
        return method === 'POST' ? json({ link: auth.makeLink() }) : no(405);
      case 'passkey':
        if (method === 'DELETE' && id) { auth.removePasskey(decodeURIComponent(id)); return json({ ok: true }); }
        if (method !== 'POST') return no(405);
        if (id === 'options') return json(await auth.registerOptions(store.settings.name, OWNER));
        return (await auth.register(await read(), request, OWNER).catch(() => false)) ? json({ ok: true }) : no(400, 'passkey');
      case 'oauth': {
        if (method !== 'POST') return no(405);
        const { asked = {}, name, may, spaces } = await read<{ asked?: AskedFor; name?: string; may?: Permission | null; spaces?: string[] | null }>();
        if (id === 'look') return json({ ...await oauth.look(asked), rooms: store.list('space').sort((a, b) => a.order - b.order).map(({ id: space, name: called, icon, kind }) => ({ id: space, name: called, icon, kind })) });
        const answered = await oauth.answer(asked, String(name ?? ''), may ?? null, spaces ?? null);
        events.review();
        return json(answered);
      }
      case 'agents': {
        if (method === 'GET') return json({ agents: auth.agents() });
        if (method === 'DELETE' && id) { auth.removeAgent(id); events.review(); return json({ ok: true }); }
        const { name, ...leave } = await read<{ name?: string } & Leave>();
        if (method === 'POST') {
          const made = auth.addAgent(String(name ?? ''), leave.may ?? 'write', leave.spaces ?? null);
          events.review();
          return made ? json(made, 201) : no(400, 'name');
        }
        if (method === 'PATCH' && id) {
          const done = auth.allowAgent(id, leave);
          events.review();
          return done ? json({ ok: true }) : no(400);
        }
        return no(405);
      }
      case 'sites': {
        if (!id) return method === 'GET' ? json({ sites: sites.all() }) : no(405);
        if (!sites.get(id)) return no(404);
        if (more === 'key') {
          if (method === 'POST') return json({ key: sites.newKey(id) }, 201);
          if (method !== 'DELETE') return no(405);
          sites.dropKey(id);
        } else if (more === 'outlet') {
          // All that is out, for a site that was just connected.
          if (method === 'POST') return json(await outlets.sendAll(id));
          if (method === 'PUT') {
            const refused = await outlets.connect(id, await read<OutletInput>());
            if (refused) return json(refused, 400);
          } else if (method === 'DELETE') outlets.leave(id);
          else return no(405);
        } else {
          if (method !== 'PATCH') return no(405);
          if (!sites.setHook(id, String((await read<{ hook?: string }>()).hook ?? '').trim())) return no(400, 'hook');
        }
        return json(sites.links(id));
      }
      case 'blocks':
        // To put where an agent keeps its skills.
        if (method === 'GET' && id === 'skill') return new Response(zip([{ path: `${SKILL}/SKILL.md`, bytes: skillFor(config.origin) }]), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${SKILL}.zip"` } });
        // How many posts are out with a look that is no longer theirs: of all blocks, or of one.
        if (method === 'GET') return json({ waiting: releases.waiting(url.searchParams.get('block') ?? undefined).length });
        if (method === 'POST' && id === 'design') {
          const { wish, file } = await read<{ wish?: string; file?: string }>();
          if (!String(wish ?? '').trim()) return no(400, 'wish');
          const made = await designBlock({ wish: String(wish), ...(file ? { file: String(file) } : {}) }, config).catch((error: unknown) => { console.error('design', error); return null; });
          return made ? json({ file: made }) : no(502, 'design');
        }
        return method === 'POST' && id === 'redraw' ? json({ redrawn: releases.redraw(url.searchParams.get('block') ?? undefined).length }) : no(405);
      case 'widgets': {
        if (method === 'POST') {
          const asked = await read<{ code?: string; title?: string; wish?: string; trouble?: string; around?: string }>();
          const wrong = (error: unknown) => { if (!(error instanceof WidgetTrouble)) throw error; return { note: error.note, line: error.line }; };
          if (id === 'design') {
            const made = await designWidget({ ...asked, wish: String(asked.wish ?? '') }, (code) => widgets.make(code, asked.title).catch((error: unknown) => {
              const { note, line } = wrong(error);
              return { wrong: `${line ? `Line ${line}: ` : ''}${typeof note === 'string' ? note : said(note)}` };
            }), config).catch((error: unknown) => { console.error('design', error); return null; });
            return made ? json(made, 201) : no(502, 'design');
          }
          return await widgets.make(String(asked.code ?? ''), String(asked.title ?? '')).then((made) => json(made, 201), (error: unknown) => json({ error: 'code', ...wrong(error) }, 422));
        }
        if (method === 'PUT') return widgets.measured(id ?? '', (await read<{ sizes?: number[] }>()).sizes) ? json({ ok: true }) : no(400, 'sizes');
        if (!id) return json({ waiting: widgets.waiting() });
        const code = await widgets.code(id);
        return code === null ? no(404) : json({ code });
      }
      case 'piece': {
        if (method !== 'POST') return no(405);
        const { node, lang } = await read<{ node?: object; lang?: string }>();
        const answer = await previewPiece(node ?? {}, String(lang ?? ''), texts, config, sites.key());
        return answer ? json(answer) : no(502, 'preview');
      }
      case 'ask': {
        if (method !== 'POST') return no(405);
        const asked = await read<{ question?: string; around?: string; problem?: string; lang?: string }>();
        const question = String(asked.question ?? '').trim();
        if (!question) return no(400, 'question');
        const parts = await answerQuestion({ ...asked, question }, instructions(store.settings) + ownBlocks(shelf.now), texts, config).catch((error: unknown) => { console.error('ask', error); return null; });
        return parts ? json({ parts }) : no(502, 'ask');
      }
      case 'export': {
        if (method !== 'GET') return no(405);
        const post = id ? store.get('post', id) : null;
        if (id && !post) return no(404);
        const file = (name: string, type: string) => ({ headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="export.${name.split('.').at(-1)}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store' } });
        // One text is one file. Anything more comes in a zip.
        if (post && langsOf(post).length === 1) return new Response(exports.markdown(post, post.lang), file(exports.name(post, post.lang), 'text/markdown; charset=utf-8'));
        const name = post ? exports.name(post, post.lang).replace(/\.md$/u, '') : `${store.settings.name.replace(/[\\/:*?"<>|]/gu, ' ').trim() || 'inkstone'} ${new Date().toISOString().slice(0, 10)}`;
        return new Response(zip(await exports.entries(post ? [post] : store.list('post'), url.searchParams.get('media') !== '0')), file(`${name}.zip`, 'application/zip'));
      }
      case 'songs':
        if (id === 'search') return json({ songs: await songs.search(url.searchParams.get('q') ?? '').catch(() => []) });
        if (!id || !/^\d{1,20}$/u.test(id)) return no(400, 'id');
        return json(await songs.find(id, url.searchParams.get('source')));
      case 'face':
        return json({ face: await faceOf(url.searchParams.get('url') ?? '') });
      case 'photos':
        if (method === 'POST') { photos.use(String((await read<{ src?: string }>()).src ?? '')); return json({ ok: true }); }
        return json(await photos.search(url.searchParams.get('q') ?? '', Math.max(1, Math.min(200, Math.trunc(Number(url.searchParams.get('page'))) || 1))));
      case 'models':
        return json({ models: await searchModels(url.searchParams.get('q') ?? '').catch(() => []) });
      case 'model': {
        const wanted = url.searchParams.get('id');
        return json({ model: (await allModels().catch(() => [])).find((entry) => entry.id === wanted) ?? null });
      }
      case 'mark': {
        const mark = await providerMark(id ?? '').catch(() => null);
        return mark
          ? new Response(mark, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=604800', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } })
          : no(404);
      }
      case 'media': {
        if (method !== 'POST') return no(405);
        let file: Request | Response = request;
        if (id === 'from') {
          const { url: address } = await read<{ url?: unknown }>();
          const found = await fetchOut(String(address ?? ''), AbortSignal.timeout(120_000), { Accept: 'image/*,audio/*,video/*' }).catch(() => null);
          if (!found?.response.ok) return no(404, 'address');
          file = asNamed(found.response, found.at);
        }
        const kept = await files.keep(file);
        return 'error' in kept ? no(kept.status, kept.error) : json({ url: new URL(kept.url, config.origin).href }, 201);
      }
      case 'storage': {
        if (method === 'GET') return json(files.storage());
        if (method === 'PUT') {
          const refused = await files.connect(await read<BucketInput>());
          return refused ? json(refused, 400) : json(files.storage());
        }
        if (method === 'DELETE') files.leave();
        else if (method === 'POST' && id === 'move') files.move();
        else return no(405);
        return json(files.storage());
      }
      case 'restate': {
        const body = decodeURIComponent(id ?? '');
        if (method !== 'POST' || !isBody(body)) return no(400);
        return store.restate(body, new Uint8Array(await request.arrayBuffer()), Number(url.searchParams.get('rev'))) ? json({ ok: true }) : no(409, 'moved');
      }
      case 'versions': {
        const body = decodeURIComponent(id ?? '');
        if (method === 'POST') return json({ changed: agents.restore(Number(id), 'owner') });
        if (/^\d+$/u.test(body)) {
          const version = store.version(Number(body));
          return version ? new Response(new Uint8Array(version.state), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } }) : no(404);
        }
        return isBody(body) ? json({ versions: store.versions(body) }) : no(400);
      }
      case 'posts': {
        if (method !== 'POST' || !id || !ID.test(id)) return no(404);
        if (more === 'publish') {
          const done = await releases.publish(id, 'owner');
          if (done && 'release' in done) unread.keep(id);
          return done ? json(done, 'issues' in done ? 422 : 200) : no(404);
        }
        if (more === 'draft') {
          const address = drafts.open(id, String((await read<{ lang?: string }>()).lang ?? store.get('post', id)?.lang ?? ''));
          return address ? json({ url: address }) : no(404);
        }
        if (more === 'share') {
          const { open, remarks } = await read<{ open?: boolean; remarks?: boolean }>();
          const shared = guests.share(id, open === true, typeof remarks === 'boolean' ? remarks : undefined, 'owner');
          return shared === undefined ? no(404) : json({ shared });
        }
        if (more === 'adopt') return json({ ok: await releases.adopt(id) });
        if (more === 'unpublish') return json(releases.unpublish(id, 'owner') ?? {});
        if (more === 'keep') { unread.keep(id); return json({ ok: true }); }
        if (more === 'take-back') { unread.takeBack(id); return json({ ok: true }); }
        if (more === 'without') {
          const doc = unread.without(id, String((await read<{ body?: string }>()).body ?? ''));
          return json({ doc: doc && texts.read(doc).toJSON() });
        }
        if (more === 'dismiss') { store.set('post', id, { asked: null }, 'owner'); return json({ ok: true }); }
        return no(404);
      }
      case 'releases':
        return method === 'POST' && id && more === 'retry' && releases.retry(id) ? json({ ok: true }) : no(404);
      default:
        return no(404);
    }
  }

  // --- A guest's requests: the one note they have a link to ------------------------------

  async function guestApi(request: Request, [key = '', area, id]: string[], url: URL): Promise<Response> {
    const { method } = request;
    if (method !== 'GET' && !auth.sameOrigin(request)) return no(403, 'origin');
    const note = guests.note(key);
    if (!note) return no(404, 'gone');
    const guest = guests.guestOf(request);
    if (!area && method === 'GET') {
      const answer = JSON.stringify({
        ...guests.read(note, guest),
        library: { directives: config.directives, code: config.code, blocks: store.list('block'), songSources: config.songSources.map(({ key: name, label, address }) => ({ key: name, label, address: address.source })) },
        // The owner looking at their own link finds the way back.
        ...(auth.isOwner(request) ? { own: note.id } : {}),
      });
      const tag = `"${hash(answer).slice(0, 24)}"`;
      const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-cache', ETag: tag, 'X-Robots-Tag': 'noindex' };
      return request.headers.get('if-none-match')?.replace(/^W\//u, '') === tag ? new Response(null, { status: 304, headers }) : new Response(answer, { headers });
    }
    if (area === 'songs' && method === 'GET' && id) {
      const source = url.searchParams.get('source');
      return guests.hasSong(note, id, source) ? json(await songs.find(id, source)) : no(404);
    }
    if (area !== 'remarks') return no(404);
    const said = method === 'DELETE' ? {} : await request.json().catch(() => ({})) as Record<string, unknown>;
    if (method === 'POST') {
      const done = guests.say(note, guest, said);
      return typeof done === 'string' ? no(done === 'pace' ? 429 : 400, done) : json({ me: done.guest.name }, 201, done.cookie ? { 'Set-Cookie': done.cookie } : {});
    }
    const trouble = method === 'PATCH' ? guests.change(note, guest, id ?? '', said.text) : method === 'DELETE' ? guests.remove(note, guest, id ?? '') : 'gone';
    return trouble ? no(trouble === 'pace' ? 429 : 400, trouble) : json({ ok: true });
  }

  /** The app's own page, saying which note it is to whatever shows a link before it is opened. */
  async function guestPage(key: string): Promise<Response> {
    const note = guests.note(key);
    const { name } = store.settings;
    const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
    const face = note && guests.face(note);
    const head = Object.entries(face ? { title: face.title || name, site_name: name, description: face.opening } : {})
      .map(([property, content]) => (content ? `<meta property="og:${property}" content="${quote(content)}">` : '')).join('');
    const page = (await pages.index())
      .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(face ? `${face.title || name} · ${name}` : name)}</title>${head}`)
      .replace(/<link rel="manifest"[^>]*>/u, '');
    return new Response(page, { status: note ? 200 : 404, headers: { ...guard(), 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  }

  // --- The site's requests: what is published, and how it went ---------------------------

  async function siteApi(request: Request, path: string[], url: URL): Promise<Response> {
    const token = request.headers.get('authorization')?.replace(/^Bearer\s+/u, '') ?? '';
    const space = sites.whose(token);
    if (!space) return no(401);
    const [area, id] = path;
    // The site says what it draws itself, or somebody set that up for it.
    const said = url.searchParams.get('draws');
    const way = { draws: said === null ? shelf.drawnBy(space) : new Set(said.split(',').map((name) => name.trim())), plain: url.searchParams.has('plain'), parts: url.searchParams.has('parts') };
    if (area === 'posts' && request.method === 'GET') {
      if (!id) return json(files.outside({ posts: releases.published(space).map((post) => cards.give(shelf.give(post, way))) }));
      const post = releases.publishedAs(decodeURIComponent(id), space);
      return post ? json(files.outside({ post: cards.give(shelf.give(post, way)) })) : no(404);
    }
    if (area === 'drafts' && request.method === 'GET' && id) {
      const post = await drafts.read(id, space);
      return post ? json(files.outside({ post: cards.give(shelf.give(post, way)) }), 200, { 'X-Robots-Tag': 'noindex' }) : no(404);
    }
    if (area === 'releases' && request.method === 'POST' && id) {
      const { state, error } = (await request.json().catch(() => ({}))) as { state?: string; error?: string };
      if (state !== 'live' && state !== 'failed') return no(400, 'state');
      return releases.report(id, space, state, error ?? null) ? json({ ok: true }) : no(404);
    }
    return no(404);
  }

  // --- The built-in reader ------------------------------------------------------------------

  const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': `${READER_POLICY(config.origin)}; script-src ${config.origin}/widgets.js`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers },
  });
  const nothing = () => html('<!doctype html><title>404</title>404', 404);

  async function reader(path: string[]): Promise<Response> {
    const parts = path.map(decodeURIComponent);
    // Sites other than the first stand under a name of their own.
    const space = store.get('space', parts[0]?.startsWith('~') ? parts.shift()!.slice(1) : MAIN);
    if (!space) return nothing();
    const [slug, lang] = parts;
    if (!slug) return html(renderList(releases.published(space.id), { ...store.settings, ...(space.id !== MAIN && space.name ? { name: space.name } : {}) }));
    const post = releases.publishedAs(slug, space.id);
    return post ? show(post, lang ?? post.lang) : nothing();
  }

  /** A post by the key to it, as the reader will show it once it is out. */
  async function draft([key = '', lang]: string[]): Promise<Response> {
    const post = await drafts.read(key);
    return post ? show(post, lang && post.texts[lang] ? lang : post.lang, true) : nothing();
  }

  async function show(published: Published, lang: string, isDraft = false): Promise<Response> {
    const post = files.outside(cards.give(shelf.give(published, { draws: new Set() })));
    const text = post.texts[lang];
    if (!text) return nothing();
    return html(renderPost(post, lang, text, config, isDraft), 200, isDraft ? { 'Cache-Control': 'no-store', 'Content-Security-Policy': DRAFT_POLICY(config.origin), 'X-Robots-Tag': 'noindex' } : {});
  }

  // --- The app's own files --------------------------------------------------------------------

  /** Installed on a phone or a desk, the app goes by the owner's name and mark. */
  function manifest(): Response {
    const { name, logo } = store.settings;
    return Response.json({
      name, short_name: name, start_url: '/', display: 'standalone', background_color: '#f7f6f4', theme_color: '#f7f6f4',
      icons: logo ? [{ src: logo, sizes: 'any' }] : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
    }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } });
  }

  async function fetch<Taken>(request: Request, hold: Hold<Taken>): Promise<Response | Taken> {
    const url = new URL(request.url);
    const [, area, ...rest] = url.pathname.split('/');
    try {
      switch (area) {
        case 'sync':
          if (!auth.isOwner(request) || !auth.sameOrigin(request)) return no(401);
          return hold.upgrade(auth.sessionOf(request)!) ?? no(426);
        case 'api':
          return await (rest[0] === 'site' ? siteApi(request, rest.slice(1), url) : rest[0] === 'note' ? guestApi(request, rest.slice(1), url) : api(request, rest, url));
        case 'mcp': {
          if (comesFromElsewhere(request, config.origin)) return no(403, 'origin');
          const agent = auth.agentOf(request);
          // What waits for the owner may wait long.
          hold.wait();
          return agent ? await answerMcp(request, agent, agents, events) : json({ error: 'key' }, 401, { 'WWW-Authenticate': oauth.challenge(request.headers.has('authorization')) });
        }
        case 'oauth':
          return await oauth.handle(request, rest[0]);
        case '.well-known':
          return oauth.describe(url.pathname) ?? new Response(null, { status: 404 });
        case 'app.webmanifest':
          return manifest();
        case 'media':
          return await files.serve(rest[0] ?? '', request);
        case 'widget':
          return await widgets.serve(rest[0] ?? '', request);
        case 'read':
          return await reader(rest.filter(Boolean));
        case 'draft':
          return await draft(rest.filter(Boolean));
        case 'n':
          return await guestPage(rest[0] ?? '');
        case 'health':
          return new Response('ok');
        default:
          return await pages.file(url.pathname, request, guard());
      }
    } catch (error) {
      console.error(request.method, url.pathname, error);
      return no(500);
    }
  }

  return {
    config, store, texts, releases, auth, agents, files, lines, hear, fetch,
    /** Before anybody comes in: files get this address, and what a stop cut short goes on. */
    resume: () => { moveIn(store, config.origin); releases.resume(); events.resume(); },
    /** Whether something is going on that no request waits for. */
    get busy() { return releases.busy || outlets.busy || files.busy || events.busy; },
  };
}
