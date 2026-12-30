// MCP over HTTP: which version of it a client speaks, and what has to be said
// around an answer in each. What the answers are is agents.ts.
//
// Since 2026-07-28 there is no handshake: every request says in its `_meta` and
// its headers who asks and in which version. Before that a client began with
// `initialize`. Both come to the same address.

import type { Agents, Message } from './agents.ts';
import type { Agent } from './auth.ts';
import { EVENTS, type Events } from './events.ts';

export const NOW = '2026-07-28';
const BEFORE = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const VERSION = 'io.modelcontextprotocol/protocolVersion';
const SERVER = 'io.modelcontextprotocol/serverInfo';
const SKILLS = 'io.modelcontextprotocol/skills';
const HOUR = 60 * 60_000;

const reply = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const failed = (id: Message['id'], status: number, code: number, message: string, data?: object) => reply({ jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } }, status);

/** `=?base64?…?=` is how a name that is no plain ASCII goes in a header. */
const fromHeader = (value: string | null) => {
  const packed = value?.match(/^=\?base64\?(.*)\?=$/u)?.[1];
  return packed === undefined ? value : Buffer.from(packed, 'base64').toString();
};

/** `events` twice: once as the extension has it, once where clients looked before it was one. */
const ABLE = { tools: {}, prompts: {}, resources: {}, events: {}, extensions: { [EVENTS]: {}, [SKILLS]: {} } };
/** What names what it is about, which a header has to say too. */
const NAMED = ['tools/call', 'prompts/get', 'resources/read', 'events/poll', 'events/stream', 'events/subscribe', 'events/unsubscribe'];

export async function answerMcp(request: Request, agent: Agent, agents: Agents, events: Events): Promise<Response> {
  const answer = async (message: Message, isAlone = true) => await events.answer(message.method, message.params ?? {}, agent, isAlone ? request.signal : undefined) ?? agents.answer(message, agent, request.signal);
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const body = (await request.json().catch(() => null)) as Message | Message[] | null;
  if (!body || typeof body !== 'object') return failed(null, 400, -32700, 'Not JSON');

  const header = request.headers.get('mcp-protocol-version');
  const first = Array.isArray(body) ? undefined : body;
  const meta = (first?.params?._meta ?? {}) as Record<string, unknown>;
  const asked = typeof meta[VERSION] === 'string' ? meta[VERSION] : null;

  if (!asked && !(header && header >= NOW)) {
    if (header && !BEFORE.includes(header)) return failed(first?.id, 400, -32000, `This server does not speak ${header}.`, { supported: [NOW, ...BEFORE] });
    // One after another: the second may build on what the first did.
    const answers: object[] = [];
    for (const one of Array.isArray(body) ? body : [body]) {
      const said = one.method === 'initialize'
        ? { result: { protocolVersion: BEFORE.includes(String(one.params?.protocolVersion)) ? one.params!.protocolVersion : BEFORE[0], capabilities: { tools: {}, prompts: {}, resources: {}, events: {} }, serverInfo: agents.about(), instructions: agents.instructions(agent) } }
        : one.method === 'ping' ? { result: {} } : await answer(one, !Array.isArray(body));
      if (one.id !== undefined && one.id !== null) answers.push({ jsonrpc: '2.0', id: one.id, ...said });
    }
    return answers.length ? reply(Array.isArray(body) ? answers : answers[0]) : new Response(null, { status: 202 });
  }

  if (!first) return failed(null, 400, -32600, 'One request at a time.');
  const { id, method, params } = first;
  const mismatch = asked !== header ? 'MCP-Protocol-Version'
    : request.headers.get('mcp-method') !== method ? 'Mcp-Method'
      : NAMED.includes(method ?? '') && fromHeader(request.headers.get('mcp-name')) !== (params?.name ?? params?.uri) ? 'Mcp-Name' : null;
  if (mismatch) return failed(id, 400, -32020, `The ${mismatch} header does not say what the request says.`);
  if (asked !== NOW) return failed(id, 400, -32022, `This server does not speak ${asked}.`, { supported: [NOW], requested: asked });
  if (id === undefined || id === null) return new Response(null, { status: 202 });

  if (method === 'events/stream') {
    const open = events.stream(id, params ?? {}, agent, request.signal);
    return open instanceof Response ? open : failed(id, 200, open.error.code, open.error.message, open.error.data);
  }
  const said = method === 'server/discover'
    ? { result: { supportedVersions: [NOW], capabilities: ABLE, instructions: agents.instructions(agent), ttlMs: HOUR, cacheScope: 'private' } }
    : await answer(first);
  if ('error' in said) return failed(id, said.error.code === -32601 ? 404 : 200, said.error.code, said.error.message, said.error.data);
  return reply({
    jsonrpc: '2.0', id,
    result: {
      resultType: 'complete', ...said.result,
      // What an agent may do can change any time.
      ...(/^(?:(?:tools|events|prompts|resources|skills)\/list|(?:skills|prompts)\/get|resources\/(?:read|templates\/list))$/u.test(method ?? '') ? { ttlMs: 60_000, cacheScope: 'private' } : {}),
      _meta: { [SERVER]: agents.about() },
    },
  });
}

/** A page elsewhere has no business here; apps and servers send no origin. */
export function comesFromElsewhere(request: Request, own: string): boolean {
  const origin = request.headers.get('origin');
  if (!origin || origin === own) return false;
  return !/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/u.test(origin);
}
