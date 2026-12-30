// Somebody who uses an Inkstone at the edge as a browser does: signs in, keeps the cookie, holds a line.

import { expect } from 'bun:test';
import * as Y from 'yjs';

import { BLOCKS, BODY, readBody, writeBody } from '#core/shared/protocol.ts';

import { edge, type Client, type Edge, type Options } from './edge.ts';

export const LINK_KEY = 'rain on the roof';
let open: Edge | null = null;
/** To be given to `afterEach` by each file that uses this: what a module registers holds for the first file alone. */
export const shut = (): void => { open?.close(); open = null; };

export function person(world: Edge) {
  let cookie = '';
  const ask = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const raw = body instanceof Uint8Array || body instanceof ReadableStream;
    const response = await world.request(path, { method, headers: { cookie, origin: world.origin, ...headers }, body: body === undefined ? undefined : raw ? body as never : JSON.stringify(body) });
    const bytes = new Uint8Array(await response.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    const set = response.headers.get('set-cookie')?.split(';')[0];
    if (set) cookie = set;
    return { status: response.status, headers: response.headers, bytes, text, data: (/^[[{]/u.test(text) ? JSON.parse(text) : {}) as any };
  };
  let lines = 0;
  const me = {
    ask,
    get cookie() { return cookie; },
    set cookie(value: string) { cookie = value; },
    async signIn() {
      expect((await ask('POST', '/api/login/key', { key: LINK_KEY })).status).toBe(200);
      expect((await ask('POST', '/api/account', { name: 'Lin', email: 'lin@example.com' })).status).toBeLessThan(300);
      return me;
    },
    /** A page that is open: its line, greeted. */
    async line() {
      const line = await world.socket('/sync', { cookie });
      await line.send({ type: 'hello', sync: 0, db: '', blocks: BLOCKS });
      await line.until(() => line.said().some((said) => said.type === 'all' || said.type === 'sync'), 'all there is');
      const number = lines += 1;
      let written = 0;
      return Object.assign(line, {
        number,
        async tx(record: string, set: object, op = 'update', model = 'post') {
          const id = crypto.randomUUID();
          await line.send({ type: 'tx', tx: { id, model, record, op, set, at: new Date().toISOString() } });
          await line.until(() => line.said().some((said) => (said.type === 'refused' && said.tx === id) || (said.type === 'sync' && said.actions.some((a: any) => a.tx === id || a.record === record)) || said.type === 'stuck'), `the answer to ${op} ${model}`);
          const wrong = line.said().find((said) => (said.type === 'refused' && said.tx === id) || (said.type === 'stuck' && said.of === id));
          if (wrong) throw new Error(`Not taken: ${JSON.stringify(wrong)}`);
        },
        /** Writes a paragraph at the end of a text, as typing does, and waits to hear that it was put by. */
        async write(body: string, words: string, doc = new Y.Doc()) {
          const before = Y.encodeStateVector(doc);
          const paragraph = new Y.XmlElement('paragraph');
          paragraph.insert(0, [new Y.XmlText(words)]);
          doc.getXmlFragment('default').push([paragraph]);
          const acks = () => line.messages.filter((m) => typeof m !== 'string' && readBody(m).kind === BODY.ack).length;
          const had = acks();
          await line.send(writeBody({ kind: BODY.update, body, number: written += 1, data: Y.encodeStateAsUpdate(doc, before) }));
          // As a page says once its writer rests.
          await line.send({ type: 'now' });
          await line.until(() => acks() > had, 'the writing to be put by');
          return doc;
        },
      }) as Client & { number: number; tx(record: string, set: object, op?: string, model?: string): Promise<void>; write(body: string, words: string, doc?: Y.Doc): Promise<Y.Doc> };
    },
    /** A post with a paragraph in it, made and written over a line. */
    async post(title = 'A walk', words = 'Once around the lake.', id: string = crypto.randomUUID()) {
      const line = await me.line();
      await line.tx(id, { title, slug: `p-${id.slice(0, 8).toLowerCase()}`, lang: 'en' }, 'create');
      await line.write(id, words);
      await line.close();
      return id;
    },
    async publish(id: string) {
      // What was just typed is waited for, as half a sentence.
      const answer = await ask('POST', `/api/posts/${id}/publish`, {});
      expect([answer.status, answer.text.slice(0, 300)]).toEqual([200, expect.any(String)]);
      return answer;
    },
    /** A key for the site's own calls, and for a tool. */
    async agent(may = 'publish') {
      const { key } = (await ask('POST', '/api/agents', { name: `walker ${crypto.randomUUID().slice(0, 8)}`, may })).data;
      return async (name: string, args: object = {}) => {
        const answer = await ask('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${key}` });
        const result = answer.data.result;
        if (!result) return { error: `${answer.status} ${answer.text.slice(0, 200)}`, data: null as any };
        return result.isError ? { error: result.content[0].text as string, data: null as any } : { error: null, data: JSON.parse(result.content[0].text) as any };
      };
    },
  };
  return me;
}

/** An empty Inkstone at the edge, and its owner signed in. Both are gone after the test. */
export async function first(options: Options = {}) {
  open?.close();
  const world = open = edge({ ...options, env: { LINK_KEY, ...options.env } });
  return { world, me: await person(world).signIn() };
}
/** Nothing was thrown that only Cloudflare's own log would tell of. */
export const quiet = (world: Edge) => expect(world.errors.map(String)).toEqual([]);
