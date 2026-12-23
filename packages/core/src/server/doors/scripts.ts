// For scripts and other programs: what agents can do over MCP, with an address
// for each operation. Nothing is defined here. The names, what they take and who may are agents.ts.

import { Hono, type Context } from 'hono';

import { ABILITIES, way } from '../../shared/may.ts';
import type { Agent } from '../auth.ts';
import type { House } from '../app.ts';
import { nameOf } from '../library-tools.ts';
import { comesFromElsewhere } from '../mcp.ts';
import { looks, openApi } from '../openapi.ts';
import type { Done, Input } from '../tool.ts';
import { json, type Env } from './door.ts';

type Asked = Pick<Env, 'Bindings'> & { Variables: { agent: Agent } };

const wrong = (status: number, error: string, message: string, headers?: Record<string, string>) => json({ error, message }, status, headers);
const STATUS = { invalid: 400, refused: 403, may: 403, missing: 404, unknown: 404, failed: 500 };
const answer = (done: Done) => ('wrong' in done ? wrong(STATUS[done.why], done.why, done.wrong) : json(done.value ?? null, done.waits ? 202 : 200));

/** What stands behind the question mark is all text; what it is meant as says the operation. */
function fromQuery(query: Record<string, string[] | undefined>, properties: Record<string, object>): Input {
  return Object.fromEntries(Object.entries(query).map(([name, said]) => {
    const { type } = (properties[name] ?? {}) as { type?: string | string[] };
    const [one = ''] = said ?? [];
    if (type === 'array') return [name, said];
    if (type === 'boolean') return [name, one === '' || one === 'true' || one === '1'];
    return [name, (type === 'integer' || type === 'number') && one.trim() && Number.isFinite(Number(one)) ? Number(one) : one];
  }));
}

export const scripts = ({ config, store, auth, agents, once }: House) => {
  const run = (c: Context<Asked>, input: Input) => agents.do(c.req.param('name')!, input, c.get('agent'), c.req.raw.signal);

  return new Hono<Asked>()
    .use(async (c, next) => {
      if (comesFromElsewhere(c.req.raw, config.origin)) return wrong(403, 'origin', 'A page of another site may not ask here.');
      const agent = auth.agentOf(c.req.raw);
      if (!agent) return wrong(401, 'key', 'Send an access key: "Authorization: Bearer …". The owner makes one under Settings, Members and agents.', { 'WWW-Authenticate': 'Bearer realm="inkstone"' });
      c.set('agent', agent);
      // One that waits for a comment may wait long.
      c.env.wait();
      return next();
    })
    // Whose key this is and how far it goes.
    .get('/', (c) => {
      const agent = c.get('agent');
      return json({
        library: store.settings.name, you: agent.name,
        may: { read: 'do', ...Object.fromEntries(ABILITIES.map((ability) => [ability, way(agent, ability)])) },
        spaces: agent.spaces && store.list('space').filter(({ id }) => agent.spaces!.includes(id)).map((space) => nameOf(store, space)),
        operations: agents.offers(agent).map(({ name }) => name),
        document: `${config.origin}/v1/openapi.json`,
      });
    })
    .get('/openapi.json', (c) => {
      const { version } = agents.about();
      return json(openApi(agents.offers(c.get('agent')), { name: store.settings.name || 'Inkstone', version, origin: config.origin }));
    })
    .get('/:name', async (c) => {
      const offer = agents.offers(c.get('agent')).find(({ name }) => name === c.req.param('name'));
      if (offer && !looks(offer)) return wrong(405, 'method', `"${offer.name}" does something. Ask for it with POST.`, { Allow: 'POST' });
      return answer(await run(c, fromQuery(c.req.queries(), offer?.schema.properties ?? {})));
    })
    .post('/:name', async (c) => {
      const text = await c.req.raw.text();
      let input: unknown = {};
      if (text.trim()) try { input = JSON.parse(text); } catch { return wrong(400, 'invalid', 'The body is not JSON.'); }
      if (typeof input !== 'object' || input === null || Array.isArray(input)) return wrong(400, 'invalid', 'The body is a JSON object: each name with its value.');
      const key = c.req.header('idempotency-key');
      if (key && key.length > 255) return wrong(400, 'invalid', 'The Idempotency-Key is longer than 255 letters.');
      const given = input as Input;
      // Whoever only looks is told how it is now, however often they ask.
      const offer = agents.offers(c.get('agent')).find(({ name }) => name === c.req.param('name'));
      const done = key && !(offer && looks(offer)) ? await once.do(c.get('agent').id, key, c.req.param('name'), given, () => run(c, given)) : await run(c, given);
      if (done === 'busy') return wrong(409, 'busy', 'The first request with this Idempotency-Key is still under way. Ask again in a moment.');
      if (done === 'other') return wrong(422, 'key_used', 'This Idempotency-Key was used for something else. Give each thing one of its own.');
      return answer(done);
    });
};
