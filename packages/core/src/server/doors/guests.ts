// A guest's requests: the note they have a link to, and what lies under it where that comes along.

import { Hono, type Context, type MiddlewareHandler } from 'hono';

import type { House } from '../app.ts';
import { hash } from '../auth.ts';
import type { Lent } from '../guests.ts';
import { Sight } from '../people.ts';
import { done, json, no, sent } from './door.ts';

interface GuestEnv { Variables: { note: Lent } }
/** Said too quickly after the last one, or not said well. */
const wrong = (what: string) => no(what === 'pace' ? 429 : 400, what);

export const guests = ({ config, store, songs, guests: visitors, whoIs }: House) => {
  const shared: MiddlewareHandler<GuestEnv, '/:key'> = async (c, next) => {
    const note = visitors.lent(c.req.param('key'), c.req.query('page'));
    if (!note) return no(404, 'gone');
    c.set('note', note);
    return visitors.opens(note.shared, c.req.raw) || c.req.path.endsWith(`/${note.shared.key}/open`) || writesHere(c) ? next() : no(403, 'code');
  };
  const writesHere = (c: Context<GuestEnv>) => {
    const me = whoIs(c.req.raw);
    return Boolean(me && new Sight(store, me).post(c.get('note').post.id));
  };

  return new Hono<GuestEnv>()
    .get('/:key', shared, (c) => {
      const note = c.get('note');
      const answer = JSON.stringify({
        ...visitors.read(note, visitors.guestOf(c.req.raw)),
        library: { directives: config.directives, code: config.code, blocks: store.list('block'), songSources: config.songSources.map(({ key, label, address }) => ({ key, label, address: address.source })) },
        // Somebody who writes here finds the way back.
        ...(writesHere(c) ? { own: note.post.id } : {}),
      });
      const tag = `"${hash(answer).slice(0, 24)}"`;
      const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-cache', ETag: tag, 'X-Robots-Tag': 'noindex' };
      return c.req.header('if-none-match')?.replace(/^W\//u, '') === tag ? new Response(null, { status: 304, headers }) : new Response(answer, { headers });
    })
    .post('/:key/open', shared, async (c) => {
      const said = visitors.tryCode(c.get('note').shared, (await sent<{ code: unknown }>(c)).code);
      return said === 'pace' ? no(429, said) : said === 'code' ? no(400, said) : json({}, 200, { 'Set-Cookie': said });
    })
    .get('/:key/songs/:id', shared, async (c) => {
      const id = c.req.param('id');
      const source = c.req.query('source') ?? null;
      return visitors.hasSong(c.get('note'), id, source) ? json(await songs.find(id, source)) : no(404);
    })
    .post('/:key/remarks', shared, async (c) => {
      const said = visitors.say(c.get('note'), visitors.guestOf(c.req.raw), await sent<Record<string, unknown>>(c));
      return typeof said === 'string' ? wrong(said) : json({ me: said.guest.name }, 201, said.cookie ? { 'Set-Cookie': said.cookie } : {});
    })
    .patch('/:key/remarks/:id', shared, async (c) => {
      const { text } = await sent<{ text: unknown }>(c);
      const trouble = visitors.change(c.get('note'), visitors.guestOf(c.req.raw), c.req.param('id'), text);
      return trouble ? wrong(trouble) : done();
    })
    .delete('/:key/remarks/:id', shared, (c) => {
      const trouble = visitors.remove(c.get('note'), visitors.guestOf(c.req.raw), c.req.param('id'));
      return trouble ? wrong(trouble) : done();
    })
    // Nothing of this is looked for among what a person may ask.
    .all('*', () => no(404));
};
