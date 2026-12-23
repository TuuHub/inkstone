// Texts read out: how, by whom, and at what cost. A key comes in here and never goes out again.

import { Hono, type Context, type MiddlewareHandler } from 'hono';

import { isBody, langsOf, OWNER, postOfBody, type Post } from '../../shared/model.ts';
import { may, mayAt, type Permission } from '../../shared/may.ts';
import { MAKERS, type Maker } from '../../../../speech/src/voices.ts';
import type { Reading } from '../../shared/speech.ts';
import type { House } from '../app.ts';
import { TRY_LIMIT, type PartChange } from '../speech/index.ts';
import { done, json, no, owner, publishes, runs, sent, writes, type Env } from './door.ts';

const KEY_LIMIT = 1000;
const TEXT = '/speech/of/:body';

export const speech = ({ config, store, speech, releases }: House) => {
  const textOf = (body: string): { post: Post; lang: string } => { const post = store.get('post', postOfBody(body))!; return { post, lang: body.split(':')[1] ?? post.lang }; };
  /** One they may not see is answered as one that is not there. What they may elsewhere says nothing of this one. */
  const at = (need: Permission): MiddlewareHandler<Env, '/speech/of/:body'> => async (c, next) => {
    const body = c.req.param('body');
    if (!isBody(body) || !c.get('sight').post(postOfBody(body))) return no(404);
    const { post, lang } = textOf(body);
    if (!mayAt(c.get('me'), need, post)) return no(403, 'may');
    return langsOf(post).includes(lang) ? next() : no(404);
  };
  const reading = (body: string): Reading => { const { post, lang } = textOf(body); return { ...speech.reading(post, lang), readers: releases.heard(post, lang) }; };
  const settings = async (c: Context<Env>) => {
    await speech.lookAround();
    const me = c.get('me');
    const all = speech.settings(me.id === OWNER);
    // What was tried and spent is for whoever runs it.
    return json(may(me, 'manage') && me.spaces === null ? all : { ...all, tries: [], spent: { seconds: 0, cost: 0 } });
  };
  /** A public demo is no place for anybody's key. */
  const keeps: MiddlewareHandler<Env> = async (_, next) => (config.demo ? no(403, 'demo') : next());

  return new Hono<Env>()
    .get('/speech', writes, settings)
    .patch('/speech', runs, async (c) => {
      const bad = await speech.choose(await sent<Record<string, unknown>>(c), c.get('me').id === OWNER);
      return bad ? no(bad === 'owner' ? 403 : 400, bad) : settings(c);
    })
    .put('/speech/key/:maker', owner, keeps, async (c) => {
      const maker = c.req.param('maker') as Maker;
      const { key } = await sent<{ key: string }>(c);
      if (!MAKERS.includes(maker) || typeof key !== 'string' || key.length > KEY_LIMIT || /[^\x21-\x7e]/u.test(key.trim())) return no(400, 'key');
      speech.setKey(maker, key.trim());
      return settings(c);
    })
    .post('/speech/tries', runs, async (c) => {
      const { text, voice, style } = await sent<{ text: string; voice: string; style: string }>(c);
      const line = String(text ?? '').trim();
      if (!line || line.length > TRY_LIMIT) return no(400, 'text');
      const made = await speech.try({ text: line, voice: voice === undefined ? undefined : String(voice), style: style === undefined ? undefined : String(style) }, c.get('me').id);
      return json(made, 'trouble' in made ? 502 : 201);
    })
    .delete('/speech/tries/:id', runs, (c) => { speech.dropTry(Number(c.req.param('id'))); return done(); })

    .get(TEXT, writes, at('write'), ({ req }) => json(reading(req.param('body'))))
    .patch(TEXT, writes, at('write'), async (c) => {
      const body = c.req.param('body');
      const { post, lang } = textOf(body);
      const bad = speech.change(post, lang, await sent<{ voice: unknown; style: unknown; part: PartChange }>(c));
      return bad ? no(bad === 'gone' ? 409 : 400, bad) : json(reading(body));
    })
    // Making costs money, so it takes what publishing does. It goes on by itself; ask again to see how far it is.
    .post(TEXT, publishes, at('publish'), async (c) => {
      const body = c.req.param('body');
      const { post, lang } = textOf(body);
      const { only, again } = await sent<{ only: number[]; again: boolean }>(c);
      const named = Array.isArray(only) ? only.filter((at) => Number.isInteger(at)) : undefined;
      void speech.start(post, lang, c.get('me').id, { only: named, again: again === true })
        .then(() => speech.gather(store.get('post', post.id) ?? post, lang)).catch((error: unknown) => console.error('speech', error));
      return json(reading(body));
    })
    .post('/speech/out/:body', publishes, at('publish'), async (c) => json({ ok: await releases.sound(postOfBody(c.req.param('body'))) }));
};
