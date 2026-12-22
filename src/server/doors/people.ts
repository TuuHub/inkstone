// Who gets in and what they may do: people, agents, and the programs that ask to.

import { Hono } from 'hono';

import type { House } from '../app.ts';
import type { Leave, Permission } from '../auth.ts';
import type { AskedFor } from '../oauth.ts';
import { done, json, no, owner, sent, type Env } from './door.ts';

export const people = ({ store, auth, people: everybody, oauth, events, wants, agents, linesOf, shut }: House) => new Hono<Env>()
  .get('/people', owner, () => json({ people: everybody.all() }))
  .post('/people', owner, async (c) => {
    const { email, ...leave } = await sent<{ email: string } & Leave>(c);
    const made = everybody.invite(String(email ?? ''), leave);
    if ('wrong' in made) return no(400, made.wrong);
    return json({ person: everybody.all().find(({ id }) => id === made.id), link: everybody.linkFor(made.id) }, 201);
  })
  .post('/people/:id/link', owner, ({ req }) => {
    const link = everybody.linkFor(req.param('id'));
    return link ? json({ link }) : no(404);
  })
  .patch('/people/:id', owner, async (c) => {
    const id = c.req.param('id');
    if (!everybody.allow(id, await sent<Leave>(c))) return no(400, 'leave');
    // They come straight back, and are given what is theirs now.
    shut(linesOf(id), 4409, 'let into something else');
    return done();
  })
  .delete('/people/:id', owner, ({ req }) => {
    const id = req.param('id');
    const lines = linesOf(id);
    if (!everybody.remove(id)) return no(404);
    shut(lines, 4401, 'signed out');
    return done();
  })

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
