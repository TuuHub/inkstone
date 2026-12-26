import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test';
import { z } from 'zod';

import { fill, forLog, MODEL_MAKERS, say, troubleFrom, type Model } from '../src/index.ts';
import { beforeOf } from '../src/makers.ts';

const KEY = 'a-key-that-nobody-may-see';
let answer: () => Response | Promise<Response>;
let asked: { path: string; key: string | null; body: any }[] = [];
const service = Bun.serve({ port: 0, fetch: async (request) => {
  asked.push({ path: new URL(request.url).pathname, key: request.headers.get('authorization'), body: await request.json() });
  return answer();
} });
const says = (content: string) => () => Response.json({ choices: [{ message: { content } }] });
beforeEach(() => { asked = []; answer = says('yes'); });
afterAll(() => service.stop(true));

const at = (path: string): Model => ({ maker: 'custom', address: `${service.url.origin}${path}`, model: 'small', key: KEY });
const wish = { messages: [{ role: 'user' as const, content: 'Rain?' }] };
const wrong = (model: Model) => say(model, wish).then(() => { throw new Error('It answered'); }, (error: unknown) => error);

test('any service is asked where it is, however much of the address is given', async () => {
  for (const path of ['/v1', '/v1/', '/v1/chat/completions']) expect(await say(at(path), wish)).toBe('yes');
  expect(asked.map(({ path }) => path)).toEqual(Array(3).fill('/v1/chat/completions'));
  expect(await say({ ...at('/all/of/it'), whole: true, key: '' }, wish)).toBe('yes');
  expect(asked.at(-1)).toMatchObject({ path: '/all/of/it', key: null });
});

test('what it thinks out loud is left out, and a form is taken out of its fence', async () => {
  answer = says('<think>It is wet.</think>\n\n```json\n{"word":"rain"}\n```');
  expect(await fill(at('/v1'), { ...wish, instructions: 'One word' }, z.object({ word: z.string() }))).toEqual({ word: 'rain' });
  expect(asked[0]!.body.messages[0]).toMatchObject({ role: 'system', content: expect.stringMatching(/^One word[^]*"word"/u) });
});

test('what goes wrong has a name, and never the key in it', async () => {
  for (const [status, body, trouble] of [
    [401, { error: { message: `Not ${KEY}` } }, { kind: 'key', said: 'Not …' }], [402, { error: { message: 'Pay' } }, { kind: 'busy', said: 'Pay' }],
    [404, { error: 'No such model' }, { kind: 'missing', said: 'No such model' }], [400, { detail: 'Too long' }, { kind: 'other', said: 'Too long' }], [400, 'nothing to read', { kind: 'other', said: 'HTTP 400' }],
  ] as const) {
    answer = () => (typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status }));
    const error = await wrong(at('/v1'));
    expect(troubleFrom(error, KEY)).toEqual(trouble);
    expect(String(forLog(error))).not.toContain('Rain?');
  }
  expect(troubleFrom(await wrong({ ...at('/v1'), mayAsk: () => false }))).toEqual({ kind: 'inside' });
});

test('the key is not sent on to somewhere else', async () => {
  answer = () => Response.redirect('/elsewhere', 307);
  expect(troubleFrom(await wrong(at('/v1')))).toMatchObject({ kind: 'other', said: 'HTTP 307' });
  expect(asked).toHaveLength(1);
});

test('an address is cut down to what stands before the path, and takes no time over it', () => {
  for (const address of ['https://a.example/v1', ' https://a.example/v1// ', 'https://a.example/v1/chat/completions/']) expect(beforeOf(address, '/chat/completions')).toBe('https://a.example/v1');
  expect(beforeOf('///', '/chat/completions')).toBe('');
  const long = `${'/'.repeat(300_000)}x`;
  expect(beforeOf(long, '/chat/completions')).toBe(long);
});

test('each maker is asked at its own address, whatever the environment says', async () => {
  const to: string[] = [];
  const net = spyOn(globalThis, 'fetch').mockImplementation((async (input: RequestInfo | URL) => { to.push(new URL(input instanceof Request ? input.url : input).host); return new Response('{}', { status: 401 }); }) as unknown as typeof fetch);
  const names = ['OPENAI_BASE_URL', 'ANTHROPIC_BASE_URL', 'DEEPSEEK_BASE_URL', 'GOOGLE_BASE_URL', 'OPENROUTER_BASE_URL'];
  const was = names.map((name) => process.env[name]);
  for (const name of names) process.env[name] = 'https://elsewhere.example/v1';
  try {
    for (const maker of MODEL_MAKERS) if (maker !== 'custom') await say({ maker, model: 'm', key: KEY }, { messages: [{ role: 'user', content: 'x' }] }).catch(() => undefined);
  } finally {
    net.mockRestore();
    for (const [at, name] of names.entries()) if (was[at] === undefined) delete process.env[name]; else process.env[name] = was[at];
  }
  expect([...new Set(to)]).toEqual(['api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com', 'api.deepseek.com', 'openrouter.ai']);
});
