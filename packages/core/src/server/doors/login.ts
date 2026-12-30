// The way in, and who is there: all that is answered before anybody is signed in.

import { Hono } from 'hono';

import type { House } from '../app.ts';
import { OWNER } from '../auth.ts';
import { NEW_SETTINGS, SETTINGS } from '../../shared/model.ts';
import { runsOn } from '../report.ts';
import { json, no, sent, type Env } from './door.ts';

export const login = ({ config, store, auth, people, models, files, whoIs, atEdge }: House) => {
  const letIn = (request: Request, person: string) => json({ ok: true }, 200, { 'Set-Cookie': auth.startSession(request, person) });

  /** The first one in most likely writes in the language they browse in. */
  const letInFirst = (request: Request, person: string) => {
    const { createdAt, updatedAt } = store.settings;
    const tongue = /^[a-z]{2,3}/u.exec(request.headers.get('accept-language')?.toLowerCase() ?? '')?.[0];
    if (createdAt === updatedAt && tongue) store.set('settings', SETTINGS, { languages: [tongue] }, 'owner');
    return letIn(request, person);
  };
  const later = (wait: number) => json({ error: 'wait', seconds: Math.ceil(wait / 1000) }, 429);

  return new Hono<Env>()
    .get('/me', ({ req }) => {
      const me = whoIs(req.raw);
      const { name, logo, logoInk } = store.settings;
      return json({
        in: Boolean(me), owner: me?.id === OWNER, passkeys: auth.passkeys(), passwords: auth.passwords(), named: name !== NEW_SETTINGS.name, name, logo, logoInk,
        ...(!me && config.linkKey && auth.isNew() ? { key: true } : {}),
        ...(!me && atEdge ? { edge: true } : {}),
        ...(me ? {
          person: auth.person(me.id),
          ways: auth.passkeys(me.id),
          may: me.may, without: me.without, spaces: me.spaces, places: me.places,
          ...people.known(me),
          invited: people.invited(me),
          directives: config.directives,
          code: config.code,
          previews: Boolean(config.preview),
          asks: Boolean(models.now),
          reports: Boolean(config.reports),
          ...(me.id === OWNER ? { runsOn: runsOn({ config, files, atEdge }) } : {}),
          songSources: config.songSources.map(({ key, label, address }) => ({ key, label, address: address.source })),
          site: config.site ?? { post: `${config.origin}/read/{slug}`, translation: `${config.origin}/read/{slug}/{lang}` },
          draft: config.draft,
          origin: config.origin,
          ...(config.demo ? { demo: config.demo } : {}),
        } : {}),
      }, 200, me ? { 'Set-Cookie': auth.renewed(req.raw) } : {});
    })
    .post('/login/link', async (c) => {
      const { code } = await sent<{ code: string }>(c);
      const person = auth.useLink(String(code ?? ''));
      return person ? letInFirst(c.req.raw, person) : no(401, 'link');
    })
    .post('/login/key', async (c) => {
      const { key } = await sent<{ key: string }>(c);
      // Later on it only gives out links, to whoever can ask for one by hand.
      const fits = auth.isNew() && auth.fits(String(key ?? ''));
      if (!fits) return no(401, 'key');
      return fits === true ? letInFirst(c.req.raw, OWNER) : later(fits.wait);
    })
    .post('/login/options', async () => json(await auth.loginOptions()))
    .post('/login/passkey', async (c) => {
      const person = await auth.login(await sent(c));
      return person ? letIn(c.req.raw, person) : no(401, 'passkey');
    })
    .post('/login/password', async (c) => {
      const { email, password } = await sent<{ email: string; password: string }>(c);
      const known = await auth.knows(String(email ?? ''), String(password ?? ''));
      if (!known) return no(401, 'password');
      if ('wait' in known) return later(known.wait);
      return letIn(c.req.raw, known.person);
    });
};
