// The site's requests: what is published, and how it went.

import { createHash } from 'node:crypto';

import { Hono, type Context } from 'hono';

import type { House } from '../app.ts';
import type { Published } from '../release.ts';
import { done, json, no, sent } from './door.ts';

/** What a list needs: everything but the words. */
const withoutTexts = (post: Published) => ({ ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, { title, excerpt, seo, words, url }]) => [lang, { title, excerpt, seo, words, url }])) });

async function marked(known: string | undefined, answer: Response): Promise<Response> {
  const body = await answer.text();
  const mark = `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
  const headers = new Headers(answer.headers);
  headers.set('ETag', mark);
  headers.set('Cache-Control', 'no-cache');
  // A server in front may have made it a weak one when it compressed the answer.
  const same = known?.split(',').some((one) => one.trim().replace(/^W\//u, '') === mark);
  return same ? new Response(null, { status: 304, headers: { ETag: mark, 'Cache-Control': 'no-cache' } }) : new Response(body, { status: answer.status, headers });
}

interface SiteEnv { Variables: { space: string } }

export const site = ({ sites, shelf, cards, outside, releases, drafts }: House) => {
  /** Made ready for whoever asks. A site says what it draws itself, or somebody set that up for it. */
  const readyFor = (c: Context<SiteEnv>) => {
    const { draws, plain, parts } = c.req.query();
    const way = { draws: draws === undefined ? shelf.drawnBy(c.get('space')) : new Set(draws.split(',').map((name) => name.trim())), plain: plain !== undefined, parts: parts !== undefined };
    return (post: Published) => cards.give(shelf.give(post, way));
  };

  return new Hono<SiteEnv>()
    .use(async (c, next) => {
      const space = sites.whose(c.req.header('authorization')?.replace(/^Bearer\s+/u, '') ?? '');
      if (!space) return no(401);
      c.set('space', space);
      return next();
    })
    // A site that asks again and again is told when nothing is new, with its own `If-None-Match`.
    .get('/posts', (c) => {
      const brief = c.req.query('brief') !== undefined;
      const posts = releases.published(c.get('space')).map(readyFor(c)).map((post) => (brief ? withoutTexts(post) : post));
      return marked(c.req.header('if-none-match'), json(outside({ posts })));
    })
    .get('/posts/:slug', (c) => {
      const post = releases.publishedAs(c.req.param('slug'), c.get('space'));
      return post ? json(outside({ post: readyFor(c)(post) })) : no(404);
    })
    .get('/drafts/:key', async (c) => {
      const post = await drafts.read(c.req.param('key'), c.get('space'));
      return post ? json(outside({ post: readyFor(c)(post) }), 200, { 'X-Robots-Tag': 'noindex' }) : no(404);
    })
    .post('/releases/:id', async (c) => {
      const { state, error } = await sent<{ state: string; error: string }>(c);
      if (state !== 'live' && state !== 'failed') return no(400, 'state');
      return releases.report(c.req.param('id'), c.get('space'), state, error ?? null) ? done() : no(404);
    })
    // Nothing of this is looked for among what a person may ask.
    .all('*', () => no(404));
};
