// A guest's requests: the note they have a link to, and what lies under it where that comes along.
// And the way in for whoever may come to write, or asks to.

import { Hono, type Context, type MiddlewareHandler } from 'hono';

import type { House } from '../app.ts';
import { OWNER } from '../auth.ts';
import { tidyName, type Lent } from '../guests.ts';
import { Sight, type Member } from '../people.ts';
import { mayAt, mayIn } from '../../shared/may.ts';
import type { Post, Space } from '../../shared/model.ts';
import type { Asks, GuestDoor } from '../../shared/protocol.ts';
import { done, json, no, sent } from './door.ts';

interface GuestEnv { Variables: { note: Lent; place: Post | Space } }
/** Said too quickly after the last one, or not said well. */
const wrong = (what: string) => no(what === 'pace' ? 429 : 400, what);
const isPost = (place: Post | Space): place is Post => 'slug' in place;

export const guests = ({ config, store, songs, auth, guests: visitors, people, knocks, ready, whoIs, introduce, linesOf, shut }: House) => {
  const place: MiddlewareHandler<GuestEnv, '/:key'> = async (c, next) => {
    const found = visitors.leadsTo(c.req.param('key'));
    if (!found) return no(404, 'gone');
    c.set('place', found);
    return next();
  };
  /** Only what is open to read, and once its code was said. */
  const shared: MiddlewareHandler<GuestEnv, '/:key'> = async (c, next) => {
    const note = visitors.lent(c.req.param('key'), c.req.query('page'));
    if (!note || note.shared.write) return no(404, 'gone');
    c.set('note', note);
    return visitors.opens(note.shared, c.req.raw) ? next() : no(403, 'code');
  };

  /** Where somebody who is signed in finds it, when they see it there anyway. */
  const inside = (me: Member | null, at: Post | Space, page = ''): { post: string } | { space: string } | null => {
    if (!me) return null;
    const sight = new Sight(store, me);
    if (page && sight.post(page)) return { post: page };
    return isPost(at) ? sight.post(at.id) ? { post: at.id } : null : sight.space(at.id) ? { space: at.id } : null;
  };
  const writes = (me: Member, at: Post | Space) => (isPost(at) ? mayAt(me, 'write', at) : mayIn(me, 'write', at.id));
  /** By what somebody is known who asks to be let in. */
  const whoAsks = (c: Context<GuestEnv>) => whoIs(c.req.raw)?.id ?? visitors.guestOf(c.req.raw)?.id;
  const asked = (c: Context<GuestEnv>, at: Post | Space): Asks | null => knocks.of(at.id, whoAsks(c))?.state ?? null;
  const door = (c: Context<GuestEnv>, error: GuestDoor['error']) => {
    const at = c.get('place');
    const { name, logo, logoInk, accent, font } = store.settings;
    const [host, me] = [auth.person(OWNER), whoIs(c.req.raw)];
    const mine = me ? auth.person(me.id) : null;
    const title = isPost(at) ? at.title.trim() : at.name;
    return json({
      error, of: { name, logo, logoInk, accent, font }, host: { name: host?.name || name, avatar: host?.avatar ?? '' }, kind: isPost(at) ? 'post' : 'space',
      // Nobody else is told what it is.
      ...(error === 'join' ? { title } : {}),
      me: mine?.name ?? visitors.guestOf(c.req.raw)?.name ?? null, isIn: me !== null, asked: asked(c, at),
    } satisfies GuestDoor, 403, { 'X-Robots-Tag': 'noindex' });
  };

  return new Hono<GuestEnv>()
    .get('/:key', place, (c) => {
      const at = c.get('place');
      const page = c.req.query('page') ?? '';
      const me = whoIs(c.req.raw);
      const to = inside(me, at, page);
      // By a link to write, somebody who only reads so far comes to do that.
      if (to && !(at.shared?.write && !writes(me!, at))) return json({ to });
      if (!at.shared) return door(c, 'ask');
      if (!visitors.opens(at.shared, c.req.raw)) return door(c, 'code');
      if (at.shared.write) return door(c, 'join');
      const note = visitors.lent(c.req.param('key'), page);
      if (!note) return no(404, 'gone');
      const [guest, stands] = [visitors.guestOf(c.req.raw), asked(c, at)];
      return ready.give(c.req.raw, `note ${note.shared.key} ${note.post.id} ${stands} ${guest?.id ?? ''}`, (led) => visitors.turn(note, led), () => {
        const led = new Set<string>();
        const body = JSON.stringify({
          ...visitors.read(note, guest, led, stands),
          library: { directives: config.directives, code: config.code, blocks: store.list('block'), songSources: config.songSources.map(({ key, label, address }) => ({ key, label, address: address.source })) },
        });
        const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-cache', 'X-Robots-Tag': 'noindex' };
        return { headers, body, of: [...led], isTheirs: guest !== null };
      });
    })
    .post('/:key/open', place, async (c) => {
      const { shared: how } = c.get('place');
      if (!how) return no(403, 'ask');
      const said = visitors.tryCode(how, (await sent<{ code: unknown }>(c)).code);
      return said === 'pace' ? no(429, said) : said === 'code' ? no(400, said) : json({}, 200, { 'Set-Cookie': said });
    })
    // In, to write here: by a link that lets everybody, or because the owner said yes.
    .post('/:key/join', place, async (c) => {
      // Everybody has a demo of their own, and a browser is in one of them.
      if (config.demo) return no(403, 'demo');
      const at = c.get('place');
      const [me, who] = [whoIs(c.req.raw), whoAsks(c)];
      const knock = knocks.of(at.id, who);
      const to = isPost(at) ? { post: at.id } : { space: at.id };
      if (!me && knock?.state === 'yes' && knock.person && people.member(knock.person)) {
        const session = auth.startSession(c.req.raw, knock.person);
        knocks.forget(at.id, who!);
        introduce();
        return json({ to }, 200, { 'Set-Cookie': session });
      }
      if (!at.shared?.write) return no(403, 'ask');
      if (!visitors.opens(at.shared, c.req.raw)) return no(403, 'code');
      if (me) {
        if (!writes(me, at)) {
          people.lend(me.id, at.id, 'write', true);
          shut(linesOf(me.id), 4409, 'let into something else');
          introduce();
        }
        if (who) knocks.forget(at.id, who);
        return json({ to });
      }
      const said = await sent<{ name: unknown; avatar: unknown }>(c);
      // Whoever waited has said it before.
      const name = tidyName(said.name) || knock?.name;
      if (!name) return no(400, 'name');
      if (visitors.crowded(at.id)) return no(429, 'pace');
      const id = people.letIn(at.id, { name, avatar: said.avatar ?? knock?.avatar }, 'write', true);
      const session = auth.startSession(c.req.raw, id);
      if (who) knocks.forget(at.id, who);
      introduce();
      return json({ to }, 201, { 'Set-Cookie': session });
    })
    .post('/:key/ask', place, async (c) => {
      if (config.demo) return no(403, 'demo');
      const at = c.get('place');
      if (at.shared?.write) return no(409, 'join');
      if (at.shared && !visitors.opens(at.shared, c.req.raw)) return no(403, 'code');
      const [me, before] = [whoIs(c.req.raw), visitors.guestOf(c.req.raw)];
      const said = await sent<{ name: unknown; avatar: unknown }>(c);
      const mine = me && auth.person(me.id);
      const name = mine?.name || tidyName(said.name) || before?.name;
      if (!name) return no(400, 'name');
      if (!asked(c, at) && visitors.crowded(at.id)) return no(429, 'pace');
      const { guest, cookie } = me || before ? { guest: before, cookie: null } : visitors.welcome(name);
      const stands = knocks.ask(at.id, me?.id ?? guest!.id, name, mine?.avatar ?? said.avatar);
      return stands === 'full' ? no(429, 'full') : json({ asked: stands }, 201, cookie ? { 'Set-Cookie': cookie } : {});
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
