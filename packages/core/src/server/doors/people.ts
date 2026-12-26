// Who gets in and what they may do: people, agents, and the programs that ask to.

import { Hono } from 'hono';

import type { House } from '../app.ts';
import { LENDS } from '../../shared/may.ts';
import type { Leave, Permission } from '../auth.ts';
import type { PersonLeave } from '../people.ts';
import type { AskedFor } from '../oauth.ts';
import { done, json, no, owner, sent, type Env } from './door.ts';

export const people = ({ store, auth, people: everybody, oauth, events, wants, knocks, agents, linesOf, introduce, shut }: House) => {
  const shown = (id: string) => everybody.all().find((person) => person.id === id);
  /** They come straight back, and are given what is theirs now. Whoever else sees the same is to know. */
  const moved = (id: string) => { shut(linesOf(id), 4409, 'let into something else'); introduce(); };
  const sendAway = (id: string) => {
    const lines = linesOf(id);
    if (!everybody.remove(id)) return false;
    knocks.changed();
    shut(lines, 4401, 'signed out');
    introduce();
    return true;
  };

  return new Hono<Env>()
    .get('/people', owner, () => json({ people: everybody.all() }))
    .post('/people', owner, async (c) => {
      const { email, ...leave } = await sent<{ email: string } & Leave>(c);
      const made = everybody.invite(String(email ?? ''), leave);
      if ('wrong' in made) return no(400, made.wrong);
      return json({ person: shown(made.id), link: everybody.linkFor(made.id) }, 201);
    })
    .post('/people/:id/link', owner, ({ req }) => {
      const link = everybody.linkFor(req.param('id'));
      return link ? json({ link }) : no(404);
    })
    .patch('/people/:id', owner, async (c) => {
      const id = c.req.param('id');
      if (!everybody.allow(id, await sent<PersonLeave>(c))) return no(400, 'leave');
      moved(id);
      return done();
    })
    .delete('/people/:id', owner, ({ req }) => (sendAway(req.param('id')) ? done() : no(404)))

    // One space or one post, shared with somebody. `link` is for whoever was not here before.
    .post('/places/:place/people', owner, async (c) => {
      const { who, may } = await sent<{ who: string; may: Permission }>(c);
      const made = everybody.share(c.req.param('place'), String(who ?? ''), may ?? 'write');
      if ('wrong' in made) return no(400, made.wrong);
      if (!made.isNew) moved(made.id);
      return json({ person: shown(made.id), link: made.isNew ? everybody.linkFor(made.id) : null }, 201);
    })
    .put('/places/:place/people/:id', owner, async (c) => {
      const { may } = await sent<{ may: Permission }>(c);
      const id = c.req.param('id');
      if (!may || !everybody.lend(id, c.req.param('place'), may)) return no(400, 'leave');
      moved(id);
      return done();
    })
    .delete('/places/:place/people/:id', owner, ({ req }) => {
      const id = req.param('id');
      if (!everybody.lend(id, req.param('place'), null)) return no(404);
      const { spaces, places } = everybody.member(id)!;
      // Somebody with nothing left to see is not here any more.
      if (spaces?.length === 0 && !Object.keys(places).length) sendAway(id); else moved(id);
      return done();
    })

    // Whoever opened a link that does not open by itself, and asks to be let in.
    .post('/knocks/:id/yes', owner, async (c) => {
      const { may } = await sent<{ may: Permission }>(c);
      if (may !== undefined && !LENDS.includes(may)) return no(400, 'leave');
      const came = knocks.yes(c.req.param('id'), may ?? 'write');
      if (!came) return no(404);
      moved(came.person);
      return json({ person: shown(came.person) });
    })
    .post('/knocks/:id/no', owner, ({ req }) => (knocks.no(req.param('id')) ? done() : no(404)))

    .get('/agents', owner, () => json({ agents: auth.agents() }))
    .post('/agents', owner, async (c) => {
      const { name, may, spaces } = await sent<{ name: string } & Leave>(c);
      const made = auth.addAgent(String(name ?? ''), may ?? 'write', spaces ?? null);
      events.review();
      return made ? json(made, 201) : no(400, 'name');
    })
    .patch('/agents/:id', owner, async (c) => {
      const { name: _, ...leave } = await sent<{ name: string } & Leave>(c);
      const allowed = auth.allowAgent(c.req.param('id'), leave);
      events.review();
      return allowed ? done() : no(400);
    })
    .delete('/agents/:id', owner, ({ req }) => {
      auth.removeAgent(req.param('id'));
      events.review();
      wants.changed();
      return done();
    })
    // What one of them may do only when the owner says so. `why`: it was tried, and did not work.
    .post('/wants/:id/yes', owner, async ({ req }) => {
      const said = await agents.grant(req.param('id'));
      return said ? json(said.bad ? { done: false, why: said.text } : { done: true }) : no(404);
    })
    .post('/wants/:id/no', owner, ({ req }) => (wants.refuse(req.param('id')) ? done() : no(404)))

    // A program that came by itself: what it asks for, and what the owner says to that.
    .post('/oauth/look', owner, async (c) => {
      const { asked = {} } = await sent<{ asked: AskedFor }>(c);
      const rooms = store.list('space').sort((a, b) => a.order - b.order).map(({ id, name, icon, kind }) => ({ id, name, icon, kind }));
      return json({ ...await oauth.look(asked), rooms });
    })
    .post('/oauth/allow', owner, async (c) => {
      const { asked = {}, name, may, spaces } = await sent<{ asked: AskedFor; name: string; may: Permission | null; spaces: string[] | null }>(c);
      const answered = await oauth.answer(asked, String(name ?? ''), may ?? null, spaces ?? null);
      events.review();
      return json(answered);
    });
};
