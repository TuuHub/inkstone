// The model that is chosen under settings: whose, which, with what key, and how each is asked.

import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

import { fill, say, troubleFrom, type Model } from '#models/index.ts';
import type { ModelSettings } from '#core/shared/models.ts';
import { z } from 'zod';
import { Place } from './fakes.ts';

const KEY = 'sk-of-the-owner-0001';
let status = 200;
let heard: { path: string; key: string | null; body: any }[] = [];
const service = Bun.serve({ port: 0, fetch: async (request) => {
  heard.push({ path: new URL(request.url).pathname, key: request.headers.get('authorization'), body: await request.json() });
  return status === 200 ? Response.json({ choices: [{ message: { content: 'yes' } }] }) : Response.json({ error: { message: `No, not with ${KEY}` } }, { status });
} });
const at = new Place();
at.env = { ASK_INSIDE: service.url.origin };
const ask = async <T = any>(method: string, path: string, body?: unknown, cookie = at.cookie) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: answer.status, data: await answer.json() as T };
};
const settings = async () => (await ask<ModelSettings>('GET', 'model/settings')).data;
const asks = async () => (await ask<{ asks: boolean }>('GET', 'me')).data.asks;
beforeAll(() => at.start());
beforeEach(() => { status = 200; heard = []; });
afterAll(() => { at.stop(); void service.stop(true); });

test('one is chosen, its key is locked and never said again, and it is asked', async () => {
  expect(await settings()).toMatchObject({ choice: { maker: 'openai' }, now: null });
  expect(await asks()).toBe(false);
  expect((await ask('POST', 'model/test')).data).toEqual({ trouble: { kind: 'missing' } });

  const { data } = await ask<ModelSettings>('PATCH', 'model/settings', { maker: 'custom', address: `${service.url.origin}/v1/chat/completions`, models: { custom: 'small' } });
  // Somebody may paste all of the address.
  expect(data).toMatchObject({ choice: { address: `${service.url.origin}/v1` }, now: { from: 'app', model: 'small' } });
  expect((await ask('PUT', 'model/key/custom', { key: 'two words' })).status).toBe(400);
  const kept = await ask<ModelSettings>('PUT', 'model/key/custom', { key: ` ${KEY} ` });
  expect(kept.data.keys).toMatchObject({ custom: true, openai: false });
  expect(JSON.stringify([kept.data, await settings(), (await ask('GET', 'me')).data])).not.toContain(KEY);
  expect(at.up!.app.store.db.query('SELECT key, locked FROM model_keys').get()).toEqual({ key: expect.not.stringContaining(KEY), locked: 1 });
  expect(await asks()).toBe(true);

  expect((await ask('POST', 'model/test')).data).toEqual({ trouble: null });
  expect(heard).toMatchObject([{ path: '/v1/chat/completions', key: `Bearer ${KEY}`, body: { model: 'small' } }]);
});

test('what goes wrong is said, without the key', async () => {
  for (const [code, kind] of [[401, 'key'], [402, 'busy'], [404, 'missing'], [400, 'other']] as const) {
    status = code;
    expect((await ask('POST', 'model/test')).data).toEqual({ trouble: { kind, said: 'No, not with …' } });
  }
});

test('the key to one place is not sent on to another', async () => {
  // The same place under another path keeps it.
  await ask('PATCH', 'model/settings', { address: `${service.url.origin}/v2` });
  expect((await settings()).keys.custom).toBe(true);
  await ask('PATCH', 'model/settings', { address: 'https://93.184.216.34/v1' });
  expect((await settings()).keys.custom).toBe(false);
});

test('an address inside the network of the server is not asked, unless the server was told of it', async () => {
  for (const address of ['http://localhost:1/v1', 'https://127.0.0.1/v1', 'http://169.254.169.254']) expect(await ask('PATCH', 'model/settings', { address })).toMatchObject({ status: 400, data: { error: 'inside' } });
  expect(await ask('PATCH', 'model/settings', { address: 'ftp://example.com' })).toMatchObject({ status: 400, data: { error: 'address' } });
  expect(await ask('PATCH', 'model/settings', { maker: 'nobody' })).toMatchObject({ status: 400, data: { error: 'maker' } });
  // Where it leads is looked at again when it is asked.
  const away: Model = { maker: 'custom', address: service.url.origin, key: '', model: 'm', mayAsk: () => Promise.resolve(false) };
  expect(troubleFrom(await say(away, { messages: [{ role: 'user', content: 'x' }] }).catch((error: unknown) => error))).toEqual({ kind: 'inside' });
  expect(heard).toEqual([]);
});

test('only the owner may see or change it, and no copy has the keys', async () => {
  await ask('PUT', 'model/key/openai', { key: KEY });
  const { cookie } = await at.invite({ may: 'publish' });
  for (const [method, path] of [['GET', 'model/settings'], ['PATCH', 'model/settings'], ['PUT', 'model/key/openai'], ['POST', 'model/test']] as const) expect([path, (await ask(method, path, method === 'GET' ? undefined : {}, cookie)).status]).toEqual([path, 403]);
  const { NOT_COPIED } = await import('#core/server/db.ts');
  expect(NOT_COPIED).toContain('model_keys');
  await ask('PUT', 'model/key/openai', { key: '' });
});

test('what was locked with another key is as good as none', async () => {
  await ask('PATCH', 'model/settings', { maker: 'openai', models: { openai: 'm' } });
  await ask('PUT', 'model/key/openai', { key: KEY });
  expect((await settings()).now).toEqual({ from: 'app', model: 'm' });
  at.stop();
  rmSync(join(at.folder, 'lock.key'));
  await at.start();
  expect(await settings()).toMatchObject({ keys: { openai: false }, now: null });
});

test('what the server was given goes on until one is chosen here', async () => {
  at.stop();
  at.env = { ASK_URL: `${service.url.origin}/some/where`, ASK_KEY: 'from-outside', ASK_MODEL: 'given' };
  await at.start();
  expect((await settings()).now).toEqual({ from: 'server', model: 'given' });
  expect((await ask('POST', 'model/test')).data).toEqual({ trouble: null });
  // It is the whole address there, as it always was.
  expect(heard).toMatchObject([{ path: '/some/where', key: 'Bearer from-outside', body: { model: 'given' } }]);
  await ask('PUT', 'model/key/openai', { key: KEY });
  expect((await settings()).now).toEqual({ from: 'app', model: 'm' });
});

test('each maker is asked where it is and in its own way, and told of the form in words where it cannot be held to one', async () => {
  const real = globalThis.fetch;
  const Form = z.object({ title: z.string() });
  const made: Record<string, { url: string; headers: Headers; body: any }> = {};
  try {
    for (const maker of ['openai', 'anthropic', 'google', 'deepseek', 'openrouter'] as const) {
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        made[maker] = { url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) };
        const said = '{"title":"雨"}';
        return Response.json({
          openai: { id: 'r', created_at: 1, model: 'm', output: [{ type: 'message', role: 'assistant', id: 'm', content: [{ type: 'output_text', text: said, annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1 } },
          anthropic: { type: 'message', id: 'm', model: 'm', role: 'assistant', content: [{ type: 'text', text: said }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } },
          google: { candidates: [{ content: { role: 'model', parts: [{ text: said }] }, finishReason: 'STOP' }] },
          deepseek: { choices: [{ index: 0, message: { role: 'assistant', content: said }, finish_reason: 'stop' }] },
          openrouter: { choices: [{ message: { content: `\`\`\`json\n${said}\n\`\`\`` }, finish_reason: 'stop' }] },
        }[maker]);
      }) as typeof fetch;
      expect(await fill({ maker, address: '', key: KEY, model: maker === 'anthropic' ? 'claude-sonnet-5-6' : 'm' }, { instructions: 'Translate', messages: [{ role: 'user', content: 'Rain' }] }, Form)).toEqual({ title: '雨' });
    }
  } finally { globalThis.fetch = real; }
  expect(Object.values(made).map(({ url }) => url)).toEqual([
    'https://api.openai.com/v1/responses', 'https://api.anthropic.com/v1/messages', 'https://generativelanguage.googleapis.com/v1beta/models/m:generateContent',
    'https://api.deepseek.com/chat/completions', 'https://openrouter.ai/api/v1/chat/completions',
  ]);
  expect([made.anthropic!.headers.get('x-api-key'), made.google!.headers.get('x-goog-api-key'), made.openai!.headers.get('authorization')]).toEqual([KEY, KEY, `Bearer ${KEY}`]);
  // What it was asked is not kept there.
  expect(made.openai!.body).toMatchObject({ store: false, text: { format: { type: 'json_schema' } } });
  expect(made.google!.body.generationConfig).toMatchObject({ responseMimeType: 'application/json' });
  expect(made.deepseek!.body.response_format).toEqual({ type: 'json_object' });
  expect(made.openrouter!.body.response_format).toBeUndefined();
  for (const maker of ['deepseek', 'openrouter']) expect(JSON.stringify(made[maker]!.body.messages.filter(({ role }: { role: string }) => role === 'system'))).toContain('title');
  expect(made.openrouter!.body.messages[0]).toMatchObject({ role: 'system', content: expect.stringMatching(/^Translate[^]*"title"/u) });
});
