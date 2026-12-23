// The operations as an OpenAPI document, for whoever holds the key: what that
// one may do, and nothing written twice. What an operation is stands in agents.ts,
// and what it answers is read from its code there: packages/client/make.ts.

import ANSWERS from './answers.json';
import type { Offer } from './agents.ts';

const json = (schema: object) => ({ 'application/json': { schema } });
const ref = (kind: string, name: string) => ({ $ref: `#/components/${kind}/${name}` });
/** Up to the first full stop that ends a sentence. */
const first = (text: string) => /^.+?[.!?](?=\s|$)/su.exec(text)?.[0].replace(/\.$/u, '') ?? text;
const TITLES: Record<Offer['needs'], string> = { read: 'Read', suggest: 'Suggest', write: 'Write', publish: 'Publish', delete: 'Delete', manage: 'Manage' };

/** What only looks can be asked for with a GET, and everything with a POST. */
export const looks = ({ needs }: Pick<Offer, 'needs'>): boolean => needs === 'read';

function operation(offer: Offer): object {
  const { name, description, needs, way, schema: { properties, required, ...schema } } = offer;
  const reads = looks(offer);
  return {
    [reads ? 'get' : 'post']: {
      operationId: name, summary: first(description), description, tags: [TITLES[needs]],
      ...(reads ? { parameters: Object.entries(properties).map(([key, about]) => {
        const { description: said, ...rest } = about as { description?: string };
        return { name: key, in: 'query', ...(said ? { description: said } : {}), ...(required.includes(key) ? { required: true } : {}), schema: rest };
      }) } : {
        parameters: [ref('parameters', 'Once')],
        requestBody: { required: required.length > 0, content: json({ ...schema, properties, ...(required.length ? { required } : {}) }) },
      }),
      responses: {
        200: { description: 'Done.', content: json((ANSWERS.answers as Record<string, object>)[name] ?? {}) },
        ...(way === 'ask' ? { 202: ref('responses', 'Waits') } : {}),
        '4XX': ref('responses', 'Wrong'),
      },
    },
  };
}

export const openApi = (offers: Offer[], { name, version, origin }: { name: string; version: string; origin: string }) => ({
  openapi: '3.1.0',
  info: { title: name, version, description: 'What this key may do: each operation by itself, as an app or a script calls it. An agent has the same over MCP, folded into a few tools.' },
  servers: [{ url: `${origin}/v1` }],
  security: [{ key: [] }],
  tags: [...new Set(offers.map(({ needs }) => TITLES[needs]))].map((tag) => ({ name: tag })),
  paths: Object.fromEntries(offers.map((offer) => [`/${offer.name}`, operation(offer)])),
  components: {
    schemas: ANSWERS.schemas,
    securitySchemes: { key: { type: 'http', scheme: 'bearer', description: 'An access key from Settings, Members and agents.' } },
    parameters: {
      Once: { name: 'Idempotency-Key', in: 'header', description: 'Any text of your own, new for each thing you want done. Sent again with the same key, within a day, it is not done twice.', schema: { type: 'string', maxLength: 255 } },
    },
    responses: {
      Waits: { description: 'The owner has been asked, and it is done when they say yes. The very same request later says what became of it.', content: json({ type: 'object', required: ['message'], properties: { message: { type: 'string' } } }) },
      Wrong: {
        description: 'It was not done. 400: something in the request, 401: the key, 403: not allowed, 404: not there, 409: the first with this Idempotency-Key is still under way, 422: that key was used for something else.',
        content: json({ type: 'object', required: ['error', 'message'], properties: { error: { type: 'string' }, message: { type: 'string', description: 'What was wrong, in a sentence.' } } }),
      },
    },
  },
});
