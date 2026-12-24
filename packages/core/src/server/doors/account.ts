// What somebody goes by, and how they get in: their own, whoever they are.

import { Hono } from 'hono';

import type { House } from '../app.ts';
import { OWNER } from '../auth.ts';
import { SETTINGS } from '../../shared/model.ts';
import { TONGUES } from '../../shared/words.ts';
import { done, json, no, reads, sent, type Env } from './door.ts';

const PICTURE_LIMIT = 10 * 1024 * 1024;

export const account = ({ store, auth, files, introduce, hangUp, prefs, prefer }: House) => new Hono<Env>()
  // From the owner at first what the site is called as well.
  .post('/account', reads, async (c) => {
    const me = c.get('me');
    const { site, name, email, avatar, lang } = await sent<{ site: string; name: string; email: string; avatar: string; lang: string }>(c);
    const first = !auth.person(me.id);
    const wrong = auth.setPerson(me.id, String(name ?? ''), String(email ?? ''), avatar);
    if (wrong) return no(400, wrong);
    const person = auth.person(me.id)!;
    introduce();
    if (me.id !== OWNER) return json({ person });
    const called = typeof site === 'string' ? site.trim().slice(0, 80) : '';
    // Whoever sets it up is most likely who writes.
    const authors = first && !store.settings.authors.length ? { authors: [{ id: crypto.randomUUID(), name: person.name, url: '', avatar: '', bio: '', person: OWNER }] } : {};
    // A language chosen at the door says more than the browser did as the link was opened.
    const languages = first && TONGUES.some(([id]) => id === lang) ? { languages: [lang!] } : {};
    const set = { ...(called ? { name: called } : {}), ...authors, ...languages };
    if (Object.keys(set).length) store.set('settings', SETTINGS, set, 'owner');
    return json({ person });
  })
  // A picture of themselves, from whoever is let in, also where they may not write.
  .post('/account/picture', reads, async ({ req }) => {
    if (!req.header('content-type')?.startsWith('image/')) return no(415, 'type');
    const kept = await files.keep(req.raw, PICTURE_LIMIT);
    return 'error' in kept ? no(kept.status, kept.error) : json({ url: kept.url }, 201);
  })
  .post('/account/password', reads, async (c) => {
    const { password } = await sent<{ password: string }>(c);
    return await auth.setPassword(c.get('me').id, String(password ?? '')) ? done() : no(400, 'password');
  })
  .delete('/account/password', reads, (c) => { auth.dropPassword(c.get('me').id); return done(); })

  // How they like it here. Every page of theirs hears of it by its socket.
  .get('/account/prefs', reads, (c) => json({ prefs: prefs.of(c.get('me').id) }))
  .patch('/account/prefs', reads, async (c) => {
    const wrong = prefer(c.get('me').id, await sent(c));
    return wrong ? no(400, wrong) : done();
  })

  .post('/logout', reads, ({ req }) => {
    const here = auth.sessionOf(req.raw);
    const cookie = auth.leave(req.raw);
    hangUp(here);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  })

  .get('/devices', reads, (c) => json({ devices: auth.sessions(c.req.raw), passkeys: auth.passkeyList(c.get('me').id) }))
  // A way in for a phone or another browser, handed over by whoever it is for.
  .post('/devices', reads, (c) => json({ link: auth.makeLink(undefined, c.get('me').id) }))
  .delete('/devices/:id', reads, (c) => {
    const id = c.req.param('id');
    if (auth.endSession(id, c.get('me').id)) hangUp(id);
    return done();
  })

  .post('/passkey/options', reads, async (c) => json(await auth.registerOptions(store.settings.name, c.get('me').id)))
  .post('/passkey/register', reads, async (c) => {
    const kept = await auth.register(await sent(c) as Parameters<typeof auth.register>[0], c.req.raw, c.get('me').id).catch(() => false);
    return kept ? done() : no(400, 'passkey');
  })
  .delete('/passkey/:id', reads, (c) => { auth.removePasskey(c.req.param('id'), c.get('me').id); return done(); });
