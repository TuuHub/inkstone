// What is done to a post, its versions, and the way out of here with all of it.

import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { encodeStateAsUpdate } from 'yjs';

import { mayAt, mayIn, type Permission } from '../../shared/may.ts';
import { ID, isBody, isLang, langsOf, MOST_LANGS, OWNER, postOfBody, type Post } from '../../shared/model.ts';
import type { House } from '../app.ts';
import { zip } from '../export.ts';
import { DOCX, isKind, type Kind } from '../sheets/index.ts';
import { PRINT_POLICY } from '../sheets/print.ts';
import type { Sight } from '../people.ts';
import type { Sighting } from '../release.ts';
import { deletes, done, json, no, owner, publishes, reads, sent, writes, type Env } from './door.ts';

/** Which version it is, where that is asked for and not a text. */
const VERSION = '/versions/:version{[0-9]+}';
/** Whose, where it is about one of several. What makes no name is nobody's, rather than everybody's. */
const one = (by: unknown): string | undefined => (by === undefined || by === null ? undefined : String(by));

export const posts = (house: House) => {
  const { config, store, texts, releases, drafts, exports, sheets, guests, unread, agents, people, schedule, links, wants, models, translator, whoIs } = house;
  /** One they may not see is answered as one that is not there. */
  const where = (need: Permission): MiddlewareHandler<Env, '/:id'> => async (c, next) => {
    const id = c.req.param('id');
    const post = ID.test(id) && c.get('sight').post(id) ? store.get('post', id) : null;
    return !post ? no(404) : mayAt(c.get('me'), need, post) ? next() : no(403, 'may');
  };
  const [seen, written, out] = [where('read'), where('write'), where('publish')];
  /** What agents did in it is between them and those who are let into the space. */
  const inside: MiddlewareHandler<Env, '/:id'> = async (c, next) => (c.get('sight').since(c.req.param('id')) ? no(403, 'may') : next());
  const ago: MiddlewareHandler<Env, typeof VERSION> = async (c, next) => {
    const version = store.version(Number(c.req.param('version')));
    return version && c.get('sight').post(postOfBody(version.body)) && version.at >= (c.get('sight').since(postOfBody(version.body)) ?? '') ? next() : no(404);
  };

  /** Whoever may publish it has looked at what an agent did, or at what all did, so that no longer keeps it from going out at its time. */
  const agreed = (c: Context<Env>, by?: string) => { const post = store.get('post', c.req.param('id')!); if (post && mayAt(c.get('me'), 'publish', post) && !unread.parts(post.id).some((part) => part.by === by)) schedule.agree(post.id, by); };

  const share = async (c: Context<Env, '/:id'>, model: 'post' | 'space') => {
    const { open, remarks, write, under, code } = await sent<{ open: boolean; remarks: boolean; write: boolean; under: boolean; code: boolean }>(c);
    // It lets people in, and that is the owner's alone.
    if (write === true && c.get('me').id !== OWNER) return no(403, 'may');
    const flag = (value: unknown) => (typeof value === 'boolean' ? value : undefined);
    const shared = guests.share(model, c.req.param('id'), open === true, { remarks: flag(remarks), write: flag(write), under: flag(under), code: flag(code) }, c.get('me').id);
    return shared === undefined ? no(404) : json({ shared });
  };
  /** Its address, which is there before it is open to anybody. */
  const linkTo = async (c: Context<Env, '/:id'>, model: 'post' | 'space') => {
    const { anew } = await sent<{ anew: boolean }>(c);
    const key = guests.keyTo(model, c.req.param('id'), anew === true, c.get('me').id);
    return key === undefined ? no(404) : json({ key });
  };
  const canPublish = (c: Context<Env>) => (post: Post) => {
    const me = whoIs(c.req.raw);
    return me?.id === c.get('me').id && mayAt(me, 'publish', post);
  };
  const thrown = (c: Context<Env>, need: 'write' | 'delete') => people.trash(c.get('me'), need).map(({ id }) => id);

  return new Hono<Env>()
    .post('/posts/:id/publish', publishes, out, async (c) => {
      const id = c.req.param('id');
      const { seen: saw } = await sent<{ seen: Pick<Sighting, 'sync' | 'revisions'> }>(c);
      const by = c.get('me').id;
      const allowed = canPublish(c);
      const here = store.get('post', id);
      if (!here || !allowed(here)) return no(404);
      const went = await releases.publish(id, by, { sync: Number.isInteger(saw?.sync) ? saw!.sync : undefined, revisions: saw?.revisions ?? {} }, allowed);
      if (went && 'release' in went) unread.keep(id);
      return went ? json(went, 'issues' in went ? 422 : 'behind' in went ? 409 : 200) : no(404);
    })
    .post('/posts/:id/schedule', publishes, out, async (c) => {
      const id = c.req.param('id');
      const { at } = await sent<{ at: string }>(c);
      const post = store.get('post', id);
      const allowed = canPublish(c);
      if (!post || !allowed(post)) return no(404);
      const went = await schedule.set(id, String(at ?? ''), c.get('me').id, allowed);
      if (went && 'at' in went) {
        unread.keep(id);
        if (post.asked) wants.settled(post.asked.by, 'publish_post', post, 'done', JSON.stringify({ published: false, scheduled: went.at }));
      }
      return went ? json(went, 'issues' in went ? 422 : 'past' in went ? 400 : 200) : no(404);
    })
    .post('/posts/:id/unschedule', publishes, out, (c) => { schedule.cancel(c.req.param('id'), c.get('me').id); return done(); })
    .post('/posts/:id/unpublish', publishes, out, (c) => json(releases.unpublish(c.req.param('id'), c.get('me').id) ?? {}))
    .post('/posts/:id/put-back', publishes, out, (c) => { const back = releases.putBack(c.req.param('id'), c.get('me').id); return back ? json(back) : no(409, 'gone'); })
    .post('/posts/:id/adopt', publishes, out, async (c) => json({ ok: await releases.adopt(c.req.param('id'), c.get('me').id, canPublish(c)) }))
    .post('/posts/:id/translate', writes, written, async (c) => {
      const post = store.get('post', c.req.param('id'))!;
      const lang = String((await sent<{ lang: string }>(c)).lang ?? '');
      if (!models.now) return no(404, 'model');
      // One somebody has just added may not have come here yet. It is added with its text then.
      if (lang === post.lang || !isLang(lang) || (!post.langs.includes(lang) && post.langs.length >= MOST_LANGS)) return no(400, 'lang');
      // A long text takes minutes.
      c.env.wait();
      const made = await translator.translate(post, lang).catch((error: unknown) => { console.error('translate', error); return { trouble: 'answer' as const }; });
      if ('why' in made && made.why) return json({ error: 'answer', why: made.why }, 502);
      return 'done' in made ? json(made) : no({ empty: 400, long: 413, begun: 409, answer: 502 }[made.trouble], made.trouble);
    })
    .post('/posts/:id/share', publishes, out, (c) => share(c, 'post'))
    // All of it, and all that will be in it: for whoever decides who gets in.
    .post('/spaces/:id/share', owner, (c) => share(c, 'space'))
    .post('/posts/:id/link', publishes, out, (c) => linkTo(c, 'post'))
    .post('/spaces/:id/link', owner, (c) => linkTo(c, 'space'))
    .post('/posts/:id/draft', writes, written, async (c) => {
      const id = c.req.param('id');
      const { lang } = await sent<{ lang: string }>(c);
      const address = drafts.open(id, String(lang ?? store.get('post', id)?.lang ?? ''));
      return address ? json({ url: address }) : no(404);
    })
    // What agents changed that nobody has looked at yet, all of it, one agent's, or what that one did for one matter: kept, taken back, or how the text was without it.
    .post('/posts/:id/keep', writes, written, inside, async (c) => {
      const { by, why } = await sent<{ by: string; why: string }>(c);
      const kept = unread.keep(c.req.param('id'), one(by), one(why));
      agreed(c, one(by));
      return json({ kept });
    })
    .post('/posts/:id/unkeep', writes, written, inside, async (c) => {
      const id = c.req.param('id');
      const whose = unread.unkeep(id, String((await sent<{ kept: string }>(c)).kept ?? ''));
      // Nobody has agreed to that any more, so what waits for its time waits for them again.
      for (const by of whose) schedule.doubt(id, by);
      return whose.length ? done() : no(404, 'gone');
    })
    .post('/posts/:id/take-back', writes, written, inside, async (c) => {
      const { by, why } = await sent<{ by: string | string[]; why: string }>(c);
      const whose = Array.isArray(by) ? by.map(String) : one(by);
      unread.takeBack(c.req.param('id'), c.get('me').id, whose, one(why));
      for (const each of [whose].flat()) agreed(c, each);
      return done();
    })
    .post('/posts/:id/without', reads, seen, inside, async (c) => {
      const { body, by } = await sent<{ body: string; by: string }>(c);
      const doc = unread.without(c.req.param('id'), String(body ?? ''), one(by));
      return json({ doc: doc && texts.read(doc).toJSON() });
    })
    .get('/posts/:id/parts', reads, seen, inside, ({ req }) => json({ parts: unread.parts(req.param('id')) }))
    /** What leads to it, of what they may see. */
    .get('/posts/:id/links', reads, seen, (c) => json({ from: links.from(c.req.param('id')).filter((post) => c.get('sight').post(post.id)).map(({ id }) => id) }))
    /** Who can be asked something beside it. */
    .get('/posts/:id/beside', reads, seen, (c) => json({ people: people.beside(store.get('post', c.req.param('id'))!) }))
    .post('/posts/:id/dismiss', writes, written, inside, (c) => {
      const id = c.req.param('id');
      const post = store.get('post', id);
      store.set('post', id, { asked: null }, c.get('me').id);
      if (post?.asked) wants.settled(post.asked.by, 'publish_post', post, 'no', null);
      return done();
    })
    .post('/releases/:id/retry', publishes, (c) => {
      const id = c.req.param('id');
      return mayIn(c.get('me'), 'publish', store.get('release', id)?.space ?? '') && releases.retry(id) ? done() : no(404);
    })

    .get(VERSION, reads, ago, (c) => {
      const { body, state } = store.version(Number(c.req.param('version')))!;
      // As for a text itself: nothing that was deleted before lies in it.
      return new Response(new Uint8Array(c.get('sight').since(postOfBody(body)) ? encodeStateAsUpdate(store.docFrom(state)) : state), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } });
    })
    .post(VERSION, writes, ago, (c) => (!people.writes(c.get('me'), store.version(Number(c.req.param('version')))!.body) ? no(403, 'may') : json({ before: agents.restore(Number(c.req.param('version')), c.get('me').id) })))
    .put(VERSION, writes, ago, async (c) => {
      const id = Number(c.req.param('version'));
      const { name } = await sent<{ name: string }>(c);
      if (typeof name !== 'string') return no(400);
      if (!people.writes(c.get('me'), store.version(id)!.body)) return no(403, 'may');
      store.nameVersion(id, name);
      return done();
    })
    /** Names the text as it is now. */
    .put('/versions/:body', writes, async (c) => {
      const body = c.req.param('body');
      const { name } = await sent<{ name: string }>(c);
      if (!isBody(body) || typeof name !== 'string') return no(400);
      if (!c.get('sight').post(postOfBody(body))) return no(404);
      if (!people.writes(c.get('me'), body)) return no(403, 'may');
      const id = store.putBy(body, c.get('me').id);
      if (id === null) return no(404);
      store.nameVersion(id, name);
      return done();
    })
    .get('/versions/:body', reads, (c) => {
      const body = c.req.param('body');
      if (!isBody(body)) return no(400);
      if (!c.get('sight').post(postOfBody(body))) return no(404);
      const since = c.get('sight').since(postOfBody(body)) ?? '';
      return json({ versions: store.versions(body).filter(({ at }) => at >= since), past: store.past(body).filter(({ at }) => at >= since) });
    })
    .post('/restate/:body', writes, async (c) => {
      const body = c.req.param('body');
      if (!isBody(body)) return no(400);
      if (!c.get('sight').post(postOfBody(body))) return no(404);
      if (!people.writes(c.get('me'), body)) return no(403, 'may');
      return store.restate(body, new Uint8Array(await c.req.raw.arrayBuffer()), Number(c.req.query('rev')), c.get('me').id) ? done() : no(409, 'moved');
    })

    // --- What was deleted ---
    .post('/trash/:id', writes, (c) => {
      const id = c.req.param('id');
      return thrown(c, 'write').includes(id) && store.restore(id, c.get('me').id) ? done() : no(404);
    })
    .delete('/trash/:id', deletes, (c) => {
      const id = c.req.param('id');
      return thrown(c, 'delete').includes(id) && store.forget(id) ? done() : no(404);
    })
    .delete('/trash', deletes, (c) => { for (const id of thrown(c, 'delete')) store.forget(id); return done(); })

    // What the page lays out by itself.
    .get('/pages/:id', reads, seen, async (c) => {
      const post = c.get('sight').shown(store.get('post', c.req.param('id'))!)!;
      return Response.json(await sheets.near(post, c.req.query('lang') ?? post.lang), { headers: { 'Cache-Control': 'no-store' } });
    })
    .get('/pages/:id/picture', reads, seen, async (c) => {
      const post = c.get('sight').shown(store.get('post', c.req.param('id'))!)!;
      const bytes = await sheets.far(post, c.req.query('lang') ?? post.lang, c.req.query('of') ?? '');
      return bytes ? new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' } }) : no(404);
    })

    // One text is one file. Anything more comes in a zip.
    .get('/export', reads, (c) => asZip(house, c.get('sight'), c.req.query('media') !== '0'))
    .get('/export/:id', reads, seen, async (c) => {
      const { req } = c;
      const post = c.get('sight').shown(store.get('post', req.param('id'))!)!;
      const as = req.query('as');
      if (isKind(as)) return asSheet(sheets, post, req.query('lang') ?? post.lang, as, config.origin);
      const name = exports.name(post, post.lang);
      if (langsOf(post).length === 1) return new Response(exports.markdown(post, post.lang), asFile(name, 'text/markdown; charset=utf-8'));
      return new Response(zip(await exports.entries([post], req.query('media') !== '0', c.get('sight'), false)), asFile(`${name.replace(/\.md$/u, '')}.zip`, 'application/zip'));
    });
};

/** One post for Word or Typst, or on pages to be printed. */
export async function asSheet(sheets: House['sheets'], post: Post, lang: string, as: Kind, origin: string): Promise<Response> {
  if (as === 'word') return new Response(await sheets.word(post, lang) as Uint8Array<ArrayBuffer>, asFile(sheets.name(post, lang, 'docx'), DOCX));
  if (as === 'typst') {
    const files = await sheets.folder(post, lang);
    if (files.length === 1) return new Response(files[0]!.bytes as string, asFile(sheets.name(post, lang, 'typ'), 'text/plain; charset=utf-8'));
    return new Response(zip(files), asFile(sheets.name(post, lang, 'zip'), 'application/zip'));
  }
  return new Response(await sheets.pages(post, lang), { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': PRINT_POLICY(origin), 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex',
  } });
}

/** All that whoever sees this much may take with them. */
export async function asZip({ store, exports }: Pick<House, 'store' | 'exports'>, sight: Sight, withMedia = true): Promise<Response> {
  const called = store.settings.name.replace(/[\\/:*?"<>|]/gu, ' ').trim() || 'inkstone';
  const theirs = store.list('post').flatMap((post) => sight.shown(post) ?? []);
  return new Response(zip(await exports.entries(theirs, withMedia, sight)), asFile(`${called} ${new Date().toISOString().slice(0, 10)}.zip`, 'application/zip'));
}

const asFile = (name: string, type: string): ResponseInit => ({
  headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="export.${name.split('.').at(-1)}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store' },
});
