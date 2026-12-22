// What is done to a post, its versions, and the way out of here with all of it.

import { Hono, type MiddlewareHandler } from 'hono';

import { ID, isBody, langsOf, postOfBody } from '../../shared/model.ts';
import type { House } from '../app.ts';
import { zip } from '../export.ts';
import type { Sighting } from '../release.ts';
import { done, json, no, publishes, reads, sent, writes, type Env } from './door.ts';

/** Which version it is, where that is asked for and not a text. */
const VERSION = '/versions/:version{[0-9]+}';

export const posts = ({ store, texts, releases, drafts, exports, guests, unread, agents }: House) => {
  /** One they may not see is answered as one that is not there. */
  const seen: MiddlewareHandler<Env, '/:id'> = async (c, next) => {
    const id = c.req.param('id');
    return ID.test(id) && c.get('sight').post(id) ? next() : no(404);
  };
  const ago: MiddlewareHandler<Env, typeof VERSION> = async (c, next) => {
    const version = store.version(Number(c.req.param('version')));
    return version && c.get('sight').post(postOfBody(version.body)) ? next() : no(404);
  };

  return new Hono<Env>()
    .post('/posts/:id/publish', publishes, seen, async (c) => {
      const id = c.req.param('id');
      const { seen: saw } = await sent<{ seen: Pick<Sighting, 'sync' | 'revisions'> }>(c);
      const went = await releases.publish(id, c.get('me').id, { sync: Number.isInteger(saw?.sync) ? saw!.sync : undefined, revisions: saw?.revisions ?? {} });
      if (went && 'release' in went) unread.keep(id);
      return went ? json(went, 'issues' in went ? 422 : 'behind' in went ? 409 : 200) : no(404);
    })
    .post('/posts/:id/unpublish', publishes, seen, (c) => json(releases.unpublish(c.req.param('id'), c.get('me').id) ?? {}))
    .post('/posts/:id/adopt', publishes, seen, async ({ req }) => json({ ok: await releases.adopt(req.param('id')) }))
    .post('/posts/:id/share', publishes, seen, async (c) => {
      const { open, remarks } = await sent<{ open: boolean; remarks: boolean }>(c);
      const shared = guests.share(c.req.param('id'), open === true, typeof remarks === 'boolean' ? remarks : undefined, c.get('me').id);
      return shared === undefined ? no(404) : json({ shared });
    })
    .post('/posts/:id/draft', writes, seen, async (c) => {
      const id = c.req.param('id');
      const { lang } = await sent<{ lang: string }>(c);
      const address = drafts.open(id, String(lang ?? store.get('post', id)?.lang ?? ''));
      return address ? json({ url: address }) : no(404);
    })
    // What agents changed that nobody has looked at yet: kept, taken back, or how it was without it.
    .post('/posts/:id/keep', writes, seen, ({ req }) => { unread.keep(req.param('id')); return done(); })
    .post('/posts/:id/take-back', writes, seen, (c) => { unread.takeBack(c.req.param('id'), c.get('me').id); return done(); })
    .post('/posts/:id/without', reads, seen, async (c) => {
      const { body } = await sent<{ body: string }>(c);
      const doc = unread.without(c.req.param('id'), String(body ?? ''));
      return json({ doc: doc && texts.read(doc).toJSON() });
    })
    .post('/posts/:id/dismiss', writes, seen, (c) => { store.set('post', c.req.param('id'), { asked: null }, c.get('me').id); return done(); })
    .post('/releases/:id/retry', publishes, (c) => {
      const id = c.req.param('id');
      return c.get('sight').space(store.get('release', id)?.space ?? '') && releases.retry(id) ? done() : no(404);
    })

    .get(VERSION, reads, ago, ({ req }) => new Response(new Uint8Array(store.version(Number(req.param('version')))!.state), {
      headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' },
    }))
    .post(VERSION, writes, ago, (c) => json({ changed: agents.restore(Number(c.req.param('version')), c.get('me').id) }))
    .get('/versions/:body', reads, (c) => {
      const body = c.req.param('body');
      if (!isBody(body)) return no(400);
      return c.get('sight').post(postOfBody(body)) ? json({ versions: store.versions(body) }) : no(404);
    })
    .post('/restate/:body', writes, async (c) => {
      const body = c.req.param('body');
      if (!isBody(body)) return no(400);
      if (!c.get('sight').post(postOfBody(body))) return no(404);
      return store.restate(body, new Uint8Array(await c.req.raw.arrayBuffer()), Number(c.req.query('rev'))) ? done() : no(409, 'moved');
    })

    // One text is one file. Anything more comes in a zip.
    .get('/export', reads, async (c) => {
      const called = store.settings.name.replace(/[\\/:*?"<>|]/gu, ' ').trim() || 'inkstone';
      const theirs = store.list('post').filter(({ space }) => c.get('sight').space(space));
      return new Response(zip(await exports.entries(theirs, c.req.query('media') !== '0')), asFile(`${called} ${new Date().toISOString().slice(0, 10)}.zip`, 'application/zip'));
    })
    .get('/export/:id', reads, seen, async ({ req }) => {
      const post = store.get('post', req.param('id'))!;
      const name = exports.name(post, post.lang);
      if (langsOf(post).length === 1) return new Response(exports.markdown(post, post.lang), asFile(name, 'text/markdown; charset=utf-8'));
      return new Response(zip(await exports.entries([post], req.query('media') !== '0')), asFile(`${name.replace(/\.md$/u, '')}.zip`, 'application/zip'));
    });
};

const asFile = (name: string, type: string): ResponseInit => ({
  headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename="export.${name.split('.').at(-1)}"; filename*=UTF-8''${encodeURIComponent(name)}`, 'Cache-Control': 'no-store' },
});
