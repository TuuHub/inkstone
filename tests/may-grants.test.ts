// What the owner gave an agent is all it has: its key lets nobody in and changes
// nobody's rights, its own included.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openDatabase, readConfig, start } from '#core/server/machine.ts';
import { ABILITIES } from '#core/shared/may.ts';
import { MAIN } from '#core/shared/model.ts';

const folder = mkdtempSync(join(tmpdir(), 'grants-'));
writeFileSync(join(folder, 'index.html'), '<title></title>');
const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:4790' }, folder), { db: openDatabase(':memory:'), dist: folder });
afterAll(async () => { await server.stop(true); rmSync(folder, { recursive: true, force: true }); });
const at = `http://localhost:${server.port}`;

/** An agent that may do everything there is to give, in these spaces or in all. */
const agent = (name: string, spaces: string[] | null = null) => {
  const { key, agent: { id } } = app.auth.addAgent(name, 'publish', spaces)!;
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  return {
    id,
    ask: (method: string, path: string, body?: object) => fetch(`${at}${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }),
    async use(tool: string, input: object) {
      const answer = await (await fetch(`${at}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) })).json() as { result: { isError?: boolean; content: { text: string }[] } };
      return { bad: answer.result.isError === true, said: answer.result.content[0]!.text };
    },
  };
};

test('with its key an agent lets nobody in, and gives neither itself nor another anything', async () => {
  const [wren, finch] = [agent('Wren'), agent('Finch', [MAIN])];
  app.auth.allowAgent(wren.id, { without: ['manage'], asks: [] });
  const before = JSON.stringify(app.auth.agents().map(({ seenAt: _, ...rest }) => rest));
  const more = { may: 'publish', without: [], asks: [...ABILITIES].slice(2), spaces: null };
  for (const [method, path, body] of [
    ['GET', '/api/agents'], ['POST', '/api/agents', { name: 'Third', ...more }], ['PATCH', `/api/agents/${wren.id}`, more], ['PATCH', `/api/agents/${finch.id}`, more],
    ['POST', '/api/wants/any/yes'], ['POST', '/api/oauth/allow', { name: 'Wren', may: 'publish' }], ['POST', '/api/people', { email: 'me@example.com', may: 'publish' }],
  ] as const) expect([path, (await wren.ask(method, path, body)).status]).toEqual([path, 401]);
  expect(JSON.stringify(app.auth.agents().map(({ seenAt: _, ...rest }) => rest))).toBe(before);
  expect(app.people.all()).toEqual([]);
});
