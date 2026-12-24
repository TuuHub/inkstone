// For a browser that is new: the library in few pieces, before its line tells it of the rest.

import { Hono } from 'hono';

import type { House } from '../app.ts';
import { json, no, reads, type Env } from './door.ts';

export const newcomers = ({ newcomers: ready, people }: House) => new Hono<Env>()
  // `for`: whose copy the page keeps. Somebody else may have signed in to this browser meanwhile.
  .get('/library', reads, (c) => {
    const me = c.get('me');
    return c.req.query('for') === me.id ? ready.library(c.req.raw, me, c.get('sight'), people.reach(me)) : no(409, 'person');
  })
  .get('/texts', reads, (c) => json(ready.counts(c.get('sight'))))
  .get('/texts/:space/:of/:index', reads, (c) => {
    const { space, of, index } = c.req.param();
    return (c.get('sight').space(space) && ready.pack(c.req.raw, space, Number(index), Number(of))) || no(404);
  });
