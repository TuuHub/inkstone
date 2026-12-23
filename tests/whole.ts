// A walk through a running Inkstone from outside, the same for one on a machine
// and one at the edge. It writes, so give it an empty one:
//   bun tests/whole.ts http://localhost:8787 '<a sign-in link>'

import * as Y from 'yjs';

import { BLOCKS, BODY, readBody, writeBody, type FromServer } from '#core/shared/protocol.ts';

const [origin, link, bucket] = process.argv.slice(2) as [string, string, string?];
let failed = 0;
const is = (name: string, good: unknown, more: unknown = '') => { if (!good) failed += 1; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : more); };
const until = async <T>(read: () => T | undefined | null | false, ms = 8000): Promise<T | null> => {
  for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(20)) { const value = read(); if (value) return value; }
  return null;
};

const signed = await fetch(`${origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: link.split('#')[1] }), headers: { origin } });
const cookie = signed.headers.get('set-cookie')?.split(';')[0] ?? '';
is('the link signs in', signed.ok && cookie, signed.status);
is('and only once', (await fetch(`${origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: link.split('#')[1] }) })).status === 401);
const call = (path: string, method = 'GET', body?: unknown) => fetch(`${origin}/api/${path}`, { method, headers: { cookie, origin }, body: body === undefined ? undefined : JSON.stringify(body) });
const read = async (path: string, method = 'GET', body?: unknown) => (await call(path, method, body)).json() as Promise<Record<string, any>>;

function connect() {
  const heard: FromServer[] = [];
  const frames: ReturnType<typeof readBody>[] = [];
  const socket = new WebSocket(`${origin.replace('http', 'ws')}/sync`, { headers: { cookie, origin } } as never);
  socket.binaryType = 'arraybuffer';
  socket.onmessage = ({ data }) => { if (typeof data === 'string') heard.push(JSON.parse(data)); else frames.push(readBody(new Uint8Array(data as ArrayBuffer))); };
  socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
  return { socket, heard, frames };
}
const [one, two] = [connect(), connect()];
is('two browsers hear all there is', await until(() => [one, two].every(({ heard }) => heard.some(({ type }) => type === 'all'))), [one.heard, two.heard]);
const id = crypto.randomUUID();
const slug = `walk-${id.slice(0, 8)}`;
one.socket.send(JSON.stringify({ type: 'tx', tx: { id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: 'A walk', slug }, at: new Date().toISOString() } }));
is('what one makes the other hears of', await until(() => two.heard.find((said) => said.type === 'sync' && said.actions.some(({ record }) => record === id))), two.heard);
const doc = new Y.Doc();
const paragraph = new Y.XmlElement('paragraph');
paragraph.insert(0, [new Y.XmlText('Once around the 湖.')]);
doc.getXmlFragment('default').insert(0, [paragraph]);
one.socket.send(writeBody({ kind: BODY.update, body: id, number: 1, data: Y.encodeStateAsUpdate(doc) }));
is('writing is acknowledged', await until(() => one.frames.find((frame) => frame.kind === BODY.ack)));
is('and reaches the other as it was typed', await until(() => two.frames.find((frame) => frame.kind === BODY.update && Buffer.from(frame.data).includes('湖'))));
is('but not back to whoever wrote', !one.frames.some((frame) => frame.kind === BODY.update));

const { key } = await read('agents', 'POST', { name: `walker ${slug}`, may: 'publish' });
const tool = async (name: string, args: object) => {
  const answer = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json() as { result: { isError?: boolean; content: { text: string }[] } };
  return answer.result.isError ? { error: answer.result.content[0]!.text } : JSON.parse(answer.result.content[0]!.text) as Record<string, any>;
};
is('an agent edits it', !(await tool('edit_post', { post: id, edits: [{ find: 'Once', replace: 'Twice' }] })).error);
is('and the browsers see that', await until(() => two.frames.find((frame) => frame.by?.startsWith('walker'))));
is('versions are kept', (await read(`versions/${id}`)).versions?.length > 0);

const walk = async (what: string) => {
  const film = new Uint8Array(30_000_003);
  for (let at = 0; at < film.length; at += 65536) crypto.getRandomValues(film.subarray(at, Math.min(film.length, at + 65536)));
  const kept = await fetch(`${origin}/api/media`, { method: 'POST', headers: { cookie, origin, 'content-type': 'video/mp4' }, body: film });
  const { url } = await kept.json() as { url: string };
  is(`${what}: a film goes up`, kept.status === 201, kept.status);
  const back = await fetch(url);
  is(`${what}: and comes back whole`, Bun.hash(await back.bytes()) === Bun.hash(film), Object.fromEntries(back.headers));
  const part = await fetch(url, { headers: { range: 'bytes=29999999-' } });
  is(`${what}: or in part`, part.status === 206 && Buffer.compare(Buffer.from(await part.bytes()), Buffer.from(film.slice(29999999))) === 0, part.status);
  const small = await fetch(`${origin}/api/media`, { method: 'POST', headers: { cookie, origin, 'content-type': 'image/png' }, body: `png ${what} ${slug}` });
  const picture = (await small.json() as { url: string }).url;
  is(`${what}: a picture too`, await (await fetch(picture)).text() === `png ${what} ${slug}`);
  is(`${what}: text is no picture`, (await fetch(`${origin}/api/media`, { method: 'POST', headers: { cookie, origin, 'content-type': 'text/html' }, body: 'x' })).status === 415);
  return { url, picture };
};
const here = await walk('here');
is('an agent brings one', (await tool('add_file', { data: 'iVBORw0KGgo=', type: 'image/png' })).address);
await tool('edit_post', { post: id, version: (await tool('read_post', { post: id })).version, markdown: `Twice around the 湖.\n\n![](${here.picture})` });

if (bucket) {
  const wanted = JSON.parse(bucket) as Record<string, string>;
  is('a bucket is connected', (await read('storage', 'PUT', wanted)).bucket, await read('storage'));
  await walk('bucket');
  await read('storage/move', 'POST');
  let state: Record<string, any> = {};
  for (let turn = 0; turn < 100; turn += 1) { state = await read('storage'); if (!state.moving) break; await Bun.sleep(100); }
  is('all files move there', state.elsewhere === 0 && state.failed === 0, state);
  is('and keep their address', (await fetch(here.url, { headers: { range: 'bytes=0-9' } })).status === 206);
}

const published = await read(`posts/${id}/publish`, 'POST');
is('it goes out', published.release, published);
is('the reader shows it', (await (await fetch(`${origin}/read/${slug}`)).text()).includes('Twice around the 湖'));
const site = await read('sites/default/key', 'POST');
const { post } = await (await fetch(`${origin}/api/site/posts/${slug}`, { headers: { authorization: `Bearer ${site.key}` } })).json() as { post: { texts: Record<string, { html: string }> } };
is('and a site can read it', Object.values(post.texts)[0]!.html.includes('湖'));
const zip = await call('export');
const packed = Buffer.from(await zip.arrayBuffer());
is('all of it can be taken along', zip.ok && packed.includes('inkstone.json') && packed.includes(`${slug}.md`) && packed.includes(here.picture.split('/').at(-1)!), zip.status);
is('the app answers at any address', (await (await fetch(`${origin}/settings/look`)).text()).includes('<div id='));
is('but not for a file that is not there', (await fetch(`${origin}/nothing.js`)).status === 404);

if (await until(() => one.heard.some((said) => said.type === 'sync' && said.actions.some(({ model, set }) => model === 'release' && (set as { state?: string }).state === 'live')), 15_000)) is('and it is seen to be live', true);
else is('and it is seen to be live', false);
// Long enough for an object at the edge to go to sleep, with its sockets open.
await Bun.sleep(process.env.SLEEP ? Number(process.env.SLEEP) : 0);
const before = two.heard.length;
one.socket.send(JSON.stringify({ type: 'tx', tx: { id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'A long walk' }, at: new Date().toISOString() } }));
is('after a rest they still hear each other', await until(() => two.heard.length > before));
// Nobody asks for anything until it is time. It waits a little for whoever wrote just now.
const timed = await read(`posts/${id}/schedule`, 'POST', { at: new Date(Date.now() + 2000).toISOString() });
is('a time can be set', timed.at, timed);
is('and it goes out by itself', await until(() => two.heard.some((said) => said.type === 'sync' && said.actions.some(({ record, set }) => record === id && (set as { live?: object; due?: null }).live && (set as { due?: null }).due === null)), 40_000));
is('a post goes with all that belongs to it', !(await tool('unpublish_post', { post: id })).error && !(await tool('set_post', { post: id, archived: true })).error && !(await tool('delete', { post: id })).error);
one.socket.close();
two.socket.close();
console.log(failed ? `${failed} failed` : 'all well');
process.exit(failed ? 1 : 0);
