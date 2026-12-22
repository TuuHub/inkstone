// The address of everything the server answers, and who opens. The parts behind
// the doors know nothing of requests; what an agent asks goes to the same parts.

import { Hono } from 'hono';
import { methodNotAllowed } from 'hono/method-not-allowed';

import type { House } from '../app.ts';
import { answerMcp, comesFromElsewhere } from '../mcp.ts';
import { Sight } from '../people.ts';
import { account } from './account.ts';
import { json, no, type Env } from './door.ts';
import { guests } from './guests.ts';
import { login } from './login.ts';
import { people } from './people.ts';
import { places } from './places.ts';
import { posts } from './posts.ts';
import { site } from './site.ts';
import { views } from './views.ts';
import { writing } from './writing.ts';

export function doors(house: House): Hono<Env> {
  const { config, store, auth, oauth, agents, events, files, widgets, pages, guard, whoIs } = house;
  // An address is the same with a slash behind it.
  const app = new Hono<Env>({ strict: false });

  app.onError((error, { req }) => {
    console.error(req.method, req.path, error);
    return no(500);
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
    c.set('sight', new Sight(store, me.spaces));
    return next();
  });
  for (const door of [account, people, places, posts, writing]) app.route('/api', door(house));
  app.all('/api/*', () => no(404));

  // --- Agents, and the programs they come from ---
  app.all('/mcp', async ({ req, env }) => {
    if (comesFromElsewhere(req.raw, config.origin)) return no(403, 'origin');
    const agent = auth.agentOf(req.raw);
    // What waits for the owner may wait long.
    env.wait();
    return agent ? answerMcp(req.raw, agent, agents, events) : json({ error: 'key' }, 401, { 'WWW-Authenticate': oauth.challenge(req.raw.headers.has('authorization')) });
  });
  app.all('/oauth/:action?', ({ req }) => oauth.handle(req.raw, req.param('action')));
  app.all('/.well-known/*', ({ req }) => oauth.describe(req.path) ?? new Response(null, { status: 404 }));

  app.get('/media/:name', ({ req }) => files.serve(req.param('name'), req.raw));
  app.get('/widget/:name', ({ req }) => widgets.serve(req.param('name'), req.raw));
  app.get('/health', () => new Response('ok'));
  app.route('/', views(house));
  // Nobody who asks for one of these is helped by the app instead.
  for (const area of ['media', 'widget', 'read', 'draft', 'n']) app.all(`/${area}/*`, () => new Response(null, { status: 404 }));
  return app;
}
