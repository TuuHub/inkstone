// The site's requests: what is published, and how it went.

import { Hono, type Context } from 'hono';

import type { House } from '../app.ts';
import type { Published } from '../release.ts';
import { done, json, no, sent } from './door.ts';

interface SiteEnv { Variables: { space: string } }

export const site = ({ sites, shelf, cards, files, releases, drafts }: House) => {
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
    .get('/posts', (c) => json(files.outside({ posts: releases.published(c.get('space')).map(readyFor(c)) })))
    .get('/posts/:slug', (c) => {
      const post = releases.publishedAs(c.req.param('slug'), c.get('space'));
      return post ? json(files.outside({ post: readyFor(c)(post) })) : no(404);
    })
    .get('/drafts/:key', async (c) => {
      const post = await drafts.read(c.req.param('key'), c.get('space'));
      return post ? json(files.outside({ post: readyFor(c)(post) }), 200, { 'X-Robots-Tag': 'noindex' }) : no(404);
    })
    .post('/releases/:id', async (c) => {
      const { state, error } = await sent<{ state: string; error: string }>(c);
      if (state !== 'live' && state !== 'failed') return no(400, 'state');
      return releases.report(c.req.param('id'), c.get('space'), state, error ?? null) ? done() : no(404);
    })
    // Nothing of this is looked for among what a person may ask.
    .all('*', () => no(404));
};
