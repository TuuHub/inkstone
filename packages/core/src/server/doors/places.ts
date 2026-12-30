// Where things go: the sites that are written for, and the place the files are kept.
// And which version it is that puts them there.

import { Hono, type Context, type MiddlewareHandler } from 'hono';

import type { House } from '../app.ts';
import { OWNER } from '../auth.ts';
import { feedAt, leadsOut, siteAt } from '../face.ts';
import type { OutletInput } from '../outlets.ts';
import { report } from '../report.ts';
import type { BucketInput } from '../s3.ts';
import { done, json, no, owner, reads, runs, sent, type Env } from './door.ts';

/** What only this machine can reach is the owner's to point at. */
const reaches = async (c: Context<Env>, address: string, now?: string) => c.get('me').id === OWNER || address === now || await leadsOut(/^https?:/iu.test(address) ? address : `https://${address}`);

export const places = ({ config, drafts, sites, outlets, files, usage, notices, store, updates, atEdge }: House) => {
  const links = (id: string) => ({ ...sites.links(id), notices: notices.all(id) });
  const known: MiddlewareHandler<Env, '/:id'> = async (c, next) => (sites.get(c.req.param('id')) ? next() : no(404));

  return new Hono<Env>()
    .get('/version', runs, async (c) => {
      const version = await updates.look();
      if (version?.newer && !version.update && c.get('me').id === OWNER) {
        version.manual = atEdge ? 'cloudflare' : config.image ? 'docker' : 'source';
      }
      return json(version);
    })
    .post('/version', owner, async () => {
      try {
        return await updates.bring() ? json(await updates.look()) : no(409);
      } catch (error) {
        console.error('update', error);
        return no(502);
      }
    })
    /** For the people who make this. */
    .post('/report', reads, async (c) => { const status = await report(config.reports, await sent(c)); return status === 200 ? done() : no(status); })
    .get('/sites', runs, () => json({ sites: sites.all().map(({ space }) => links(space)) }))
    /** What is known of a site that is not here yet. */
    .post('/sites/look', runs, async (c) => {
      const { address } = await sent<{ address: string }>(c);
      const found = await siteAt(String(address ?? ''), store.settings.languages);
      return found ? json(found) : no(404, 'site');
    })
    /** The next page of its feed. */
    .post('/sites/feed', runs, async (c) => {
      const found = await feedAt(String((await sent<{ address: string }>(c)).address ?? ''), store.settings.languages);
      return found ? json(found) : no(502, 'busy');
    })
    .patch('/sites/:id', runs, known, async (c) => {
      const id = c.req.param('id');
      const { hook } = await sent<{ hook: string }>(c);
      const address = String(hook ?? '').trim();
      if (address && !await reaches(c, address)) return no(400, 'inside');
      return sites.setHook(id, address) ? json(links(id)) : no(400, 'hook');
    })
    // What the site says of itself, by its address or as it was asked before.
    .post('/sites/:id/says', runs, known, async (c) => {
      const { address } = await sent<{ address: string }>(c);
      const heard = await sites.hear(c.req.param('id'), address === undefined ? undefined : String(address).trim());
      return json({ says: heard && 'says' in heard ? heard.says : null, wrong: heard && 'wrong' in heard ? heard.wrong : null });
    })
    .delete('/sites/:id/says', runs, known, ({ req }) => { sites.forget(req.param('id')); return done(); })
    /** What its drafts are shown on. */
    .get('/sites/:id/look', runs, known, async ({ req }) => json(await drafts.look(req.param('id'))))
    // Whoever is told when something is out.
    .post('/sites/:id/notices', runs, known, async (c) => {
      const address = String((await sent<{ url: string }>(c)).url ?? '').trim();
      if (!await reaches(c, address)) return no(400, 'inside');
      const made = notices.add(c.req.param('id'), address, c.get('me').id === OWNER);
      return made ? json(made, 201) : no(400, 'url');
    })
    .post('/sites/:id/notices/:listener/test', runs, known, async ({ req }) => {
      const trouble = await notices.test(req.param('id'), req.param('listener'));
      return trouble === undefined ? no(404) : json({ trouble });
    })
    .delete('/sites/:id/notices/:listener', runs, known, ({ req }) => (notices.remove(req.param('id'), req.param('listener')) ? json(links(req.param('id'))) : no(404)))
    .post('/sites/:id/key', runs, known, ({ req }) => json({ key: sites.newKey(req.param('id')) }, 201))
    .delete('/sites/:id/key', runs, known, ({ req }) => {
      const id = req.param('id');
      sites.dropKey(id);
      return json(links(id));
    })
    // All that is out, for a site that was just connected.
    .post('/sites/:id/outlet', runs, known, async (c) => { c.env.wait(); return json(await outlets.sendAll(c.req.param('id'))); })
    .put('/sites/:id/outlet', runs, known, async (c) => {
      const id = c.req.param('id');
      const input = await sent(c) as OutletInput;
      const address = String(input.address ?? '').trim();
      if (address && !await reaches(c, address, sites.outlet(id)?.web)) return json({ field: 'address', error: 'Only the owner can use this address' }, 400);
      const refused = await outlets.connect(id, input);
      return refused ? json(refused, 400) : json(links(id));
    })
    .delete('/sites/:id/outlet', runs, known, ({ req }) => {
      const id = req.param('id');
      outlets.leave(id);
      return json(links(id));
    })

    .get('/storage', runs, () => json(files.storage()))
    .put('/storage', runs, async (c) => {
      const input = await sent(c) as BucketInput;
      const now = files.storage().bucket;
      for (const [field, was] of [['endpoint', now && new URL(now.address).origin], ['public', now?.public]] as const) {
        const address = String(input[field] ?? '').trim();
        if (address && !await reaches(c, address, was ?? undefined)) return json({ field }, 400);
      }
      const refused = await files.connect(input);
      return refused ? json(refused, 400) : json(files.storage());
    })
    .delete('/storage', runs, () => { files.leave(); return json(files.storage()); })
    // One that was connected before takes the new files again.
    .post('/storage/buckets/:id', runs, async ({ req }) => {
      const refused = await files.use(req.param('id'));
      return refused === undefined ? no(404) : refused ? json(refused, 400) : json(files.storage());
    })
    .post('/storage/move', runs, () => { files.move(); return json(files.storage()); })
    .post('/storage/lean', runs, () => { files.lighten(); return json(files.storage()); })
    .get('/storage/usage', runs, async () => json(await usage.look()))
    // What no text, no version and no page names. Nothing brings it back.
    .delete('/storage/unused', owner, async () => (files.busy ? no(409, 'busy') : json(await usage.clear())));
};
