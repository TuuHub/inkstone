// The site's requests: what is published, and how it went.

import { Hono, type Context } from 'hono';

import type { House } from '../app.ts';
import type { Published } from '../release.ts';
import { done, json, no, sent } from './door.ts';

/** What a list needs: everything but the words. */
const withoutTexts = (post: Published) => ({ ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, { title, excerpt, seo, words, url }]) => [lang, { title, excerpt, seo, words, url }])) });

interface SiteEnv { Variables: { space: string } }

const JSON_TEXT = { 'Content-Type': 'application/json;charset=utf-8' };

export const site = ({ sites, shelf, cards, outside, releases, ready, given, drafts }: House) => {
  /** Made ready for whoever asks. A site says what it draws itself, or somebody set that up for it. */
  const readyFor = (c: Context<SiteEnv>) => {
    const { draws, plain, parts, clean, paid } = c.req.query();
    const way = { draws: draws === undefined ? shelf.drawnBy(c.get('space')) : new Set(draws.split(',').map((name) => name.trim())), plain: plain !== undefined, parts: parts !== undefined, clean: clean !== undefined, paid: paid !== undefined };
    return { way: JSON.stringify([...way.draws, way.plain, way.parts, way.clean, way.paid]), give: (post: Published) => cards.give(shelf.give(way.clean ? shelf.clean(post, way.paid) : post, way)) };
  };

  /** Each post of a list by itself, so that one more does not cost the work of all. */
  const lines = new Map<string, Map<string, { turn: string; text: string; of: string[] }>>();
  function listOf(space: string): string {
    const known = lines.get(space);
    const next = new Map(releases.listed(space).map((post) => {
      const there = known?.get(post.id);
      const turn = (of: string[]) => `${given(space, of)} ${post.under ?? ''}`;
      if (there && there.turn === turn(there.of)) return [post.id, there];
      const led = new Set([post.id]);
      const text = JSON.stringify(outside(withoutTexts(cards.give(post)), undefined, led));
      return [post.id, { turn: turn([...led]), text, of: [...led] }];
    }));
    lines.set(space, next);
    return `{"posts":[${[...next.values()].map(({ text }) => text).join(',')}]}`;
  }

  return new Hono<SiteEnv>()
    .use(async (c, next) => {
      const space = sites.whose(c.req.header('authorization')?.replace(/^Bearer\s+/u, '') ?? '');
      if (!space) return no(401);
      c.set('space', space);
      return next();
    })
    // A site that asks again and again is told when nothing is new, with its own `If-None-Match`.
    .get('/posts', (c) => {
      const [space, headers] = [c.get('space'), { ...JSON_TEXT, 'Cache-Control': 'no-cache' }];
      if (c.req.query('brief') !== undefined) return ready.give(c.req.raw, `list ${space}`, () => given(space), () => ({ headers, body: listOf(space) }));
      const { way, give } = readyFor(c);
      return ready.give(c.req.raw, `list ${space} ${way}`, () => given(space), () => ({ headers, body: JSON.stringify(outside({ posts: releases.published(space).map(give) })) }));
    })
    .get('/posts/:slug', (c) => {
      const space = c.get('space');
      const id = releases.out.whose(c.req.param('slug'), space);
      if (id === null) return no(404);
      const { way, give } = readyFor(c);
      return ready.give(c.req.raw, `one ${id} ${way}`, (of) => given(space, of ?? []), () => {
        const led = new Set([id]);
        const body = JSON.stringify(outside({ post: give(releases.whole(id, space)!) }, undefined, led));
        return { headers: { ...JSON_TEXT, 'Cache-Control': 'no-store' }, body, of: [...led] };
      });
    })
    .get('/drafts/:key', async (c) => {
      const post = await drafts.read(c.req.param('key'), c.get('space'));
      return post ? json(outside({ post: readyFor(c).give(post) }), 200, { 'X-Robots-Tag': 'noindex' }) : no(404);
    })
    .post('/releases/:id', async (c) => {
      const { state, error } = await sent<{ state: string; error: string }>(c);
      if (state !== 'live' && state !== 'failed') return no(400, 'state');
      return releases.report(c.req.param('id'), c.get('space'), state, error ?? null) ? done() : no(404);
    })
    // Nothing of this is looked for among what a person may ask.
    .all('*', () => no(404));
};
