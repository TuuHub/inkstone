// Copies of the whole database. There is everything in one, the keys to the rest
// too, so they are the owner's alone.

import { Hono, type MiddlewareHandler } from 'hono';

import type { House } from '../app.ts';
import type { Plan } from '../backup.ts';
import type { DriveInput } from '../drive.ts';
import { DriveRefusal } from '../refusal.ts';
import { done, json, no, owner, sent, type Env } from './door.ts';

export const copies = ({ backups }: House) => {
  // At the edge the platform keeps its own.
  const kept: MiddlewareHandler<Env> = async (_, next) => (backups ? next() : no(404));
  const away: MiddlewareHandler<Env> = async (_, next) => (backups?.drive ? next() : no(404));
  const now = () => json(backups!.now());
  /** What it did, or why the drive will not have it. */
  const tried = async (work: () => unknown): Promise<Response> => {
    try {
      const said = await work() as object | undefined;
      return json({ ...backups!.now(), ...said });
    } catch (error) {
      if (!(error instanceof DriveRefusal)) throw error;
      return json({ trouble: error.trouble, field: error.field }, 400);
    }
  };

  return new Hono<Env>()
    .get('/backups', owner, kept, now)
    .patch('/backups', owner, kept, async (c) => (backups!.set(await sent<Plan>(c)) ? now() : no(400, 'plan')))
    .get('/backups/:name', owner, kept, ({ req }) => {
      const name = req.param('name');
      const copy = backups!.open(name);
      return copy ? new Response(copy, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="inkstone-${name}"`, 'Cache-Control': 'no-store' } }) : no(404);
    })
    .post('/backups/:name/restore', owner, kept, ({ req }) => (backups!.restore(req.param('name')) ? done() : no(404)))

    .post('/drive/sign-in', owner, away, async (c) => { const input = await sent<DriveInput>(c); return tried(async () => ({ address: await backups!.drive!.signIn(input) })); })
    .put('/drive', owner, away, async (c) => { c.env.wait(); const input = await sent<DriveInput>(c); return tried(async () => ({ key: await backups!.drive!.connect(input) })); })
    .delete('/drive', owner, away, () => tried(() => backups!.drive!.leave()))
    .post('/drive/key', owner, away, (c) => { c.env.wait(); return tried(async () => ({ key: await backups!.drive!.newKey() })); })
    .post('/drive/key/safe', owner, away, () => tried(() => backups!.drive!.keySafe()))
    .post('/drive/copies', owner, away, () => tried(() => { backups!.drive!.copy(); }))
    .post('/drive/copies/:id/restore', owner, away, ({ req }) => (backups!.drive!.restore(req.param('id')) ? done() : no(404)));
};
