// The address of everything the server answers, and who opens. The parts behind
// the doors know nothing of requests; what an agent asks goes to the same parts.

import { drawFaceFile } from '@bunizao/blocks/face';
import { Hono } from 'hono';
import { methodNotAllowed } from 'hono/method-not-allowed';

import type { House } from '../app.ts';
import { isSpent } from '../db.ts';
import { mediaHeaders } from '../files.ts';
import { drawnIn } from '../../shared/face/address.ts';
import { answerMcp, comesFromElsewhere } from '../mcp.ts';
import { Sight } from '../people.ts';
import { account } from './account.ts';
import { json, no, type Env } from './door.ts';
import { copies } from './copies.ts';
import { guests } from './guests.ts';
import { login } from './login.ts';
import { newcomers } from './newcomers.ts';
import { people } from './people.ts';
import { places } from './places.ts';
import { asZip, posts } from './posts.ts';
import { scripts } from './scripts.ts';
import { site } from './site.ts';
import { speech } from './speech.ts';
import { views } from './views.ts';
import { writing } from './writing.ts';

export function doors(house: House): Hono<Env> {
  const { config, store, auth, oauth, agents, events, files, widgets, exports, pages, guard, whoIs } = house;
  // An address is the same with a slash behind it.
  const app = new Hono<Env>({ strict: false });

  app.onError((error, { req }) => {
    // Whoever stands in front says until when.
    if (isSpent(error)) throw error;
    console.error(req.method, req.path, error);
    return no(500);
  });
  // What is not there now may be there in a moment, as after an update. What stands in front must not remember otherwise.
  app.use(async (c, next) => {
    await next();
    if (c.finalized && c.res.status === 404) c.res.headers.set('Cache-Control', 'no-store');
  });
  // The app's own files, and its page for every address that is not another one.
  app.notFound(({ req }) => (req.method === 'GET' || req.method === 'HEAD' ? pages.file(new URL(req.url).pathname, req.raw, guard()) : no(404)));
  app.use(methodNotAllowed({ app, onMethodNotAllowed: (_, methods) => json({ error: 'method' }, 405, { Allow: methods.join(', ') }) }));

  // The site has a key of its own, and calls from wherever it is.
  app.route('/api/site', site(house));

  app.use('/api/*', async ({ req }, next) => (req.method === 'GET' || req.method === 'HEAD' || auth.sameOrigin(req.raw) ? next() : no(403, 'origin')));
  app.route('/api/note', guests(house));
  app.route('/api', login(house));
  app.use('/api/*', async (c, next) => {
    const me = whoIs(c.req.raw);
    if (!me) return no(401, 'login');
    c.set('me', me);
    c.set('sight', new Sight(store, me));
    return next();
  });
  for (const door of [account, newcomers, people, places, copies, posts, speech, writing]) app.route('/api', door(house));
  app.all('/api/*', () => no(404));

  // --- Agents, and the programs they come from ---
  // Some write the address with a stroke at its end.
  for (const at of ['/mcp', '/mcp/']) app.all(at, async ({ req, env }) => {
    if (comesFromElsewhere(req.raw, config.origin)) return no(403, 'origin');
    const agent = auth.agentOf(req.raw);
    // What waits for the owner may wait long.
    env.wait();
    return agent ? answerMcp(req.raw, agent, agents, events) : json({ error: 'key' }, 401, { 'WWW-Authenticate': oauth.challenge(req.raw.headers.has('authorization')) });
  });
  app.route('/v1', scripts(house));
  // Everything an agent may read, by the address export_all gave it.
  app.get('/takeout/:key', async ({ req }) => {
    const agent = auth.agent(exports.whose(req.param('key')) ?? '');
    return agent ? asZip(house, new Sight(store, { id: agent.name, spaces: agent.spaces, places: {}, agents: false })) : no(404);
  });
  app.all('/oauth/:action?', ({ req }) => oauth.handle(req.raw, req.param('action')));
  app.all('/.well-known/*', ({ req }) => oauth.describe(req.path) ?? new Response(null, { status: 404 }));

  app.get('/media/:name/preview', ({ req }) => files.preview(req.param('name')));
  app.get('/media/:name', ({ req }) => files.serve(req.param('name'), req.raw));
  app.get('/face/:name', ({ req }) => {
    const face = drawnIn(`/face/${req.param('name')}`);
    return new Response(face === null ? null : drawFaceFile(face), { status: face === null ? 404 : 200, headers: mediaHeaders('image/svg+xml') });
  });
  app.get('/widget/:name', ({ req }) => widgets.serve(req.param('name'), req.raw));
  app.get('/health', () => new Response('ok'));
  app.route('/', views(house));
  // Nobody who asks for one of these is helped by the app instead.
  for (const area of ['media', 'face', 'widget', 'read', 'draft', 'n']) app.all(`/${area}/*`, () => new Response(null, { status: 404 }));
  return app;
}
