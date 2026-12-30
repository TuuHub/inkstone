import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-widgets-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(join(dist, 'parts'), { recursive: true });
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));
// What `bun run parts` makes, as small as it goes: nothing runs here.
const PARTS = {
  react: { gives: ['react', 'react/jsx-runtime', 'react-dom/client'], needs: [] },
  ui: { gives: ['@/lib/utils', '@/components/ui'], needs: ['react'] },
  recharts: { gives: ['recharts'], needs: ['react'] },
};
writeFileSync(join(dist, 'parts/index.json'), JSON.stringify(PARTS));
writeFileSync(join(dist, 'parts/icons.json'), JSON.stringify({ names: { Heart: 'heart', Moon: 'moon' }, nodes: { heart: [['path', { d: 'M1 1' }]], moon: [['path', { d: 'M2 2' }]] } }));
for (const name of [...Object.keys(PARTS), 'lay', 'hand', 'board', 'drawn']) writeFileSync(join(dist, `parts/${name}.js`), `/* ${name} */`);

const { BLOCKS } = await import('#core/shared/protocol.ts');
const { widgetName, withRoom } = await import('#core/shared/text/widgets.ts');
const { WIDTHS } = await import('#widgets/room.ts');
const { changesIn, withoutChanges } = await import('#widgets/changes.ts');
const { designWidget } = await import('#core/server/ask.ts');
const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { fitted } = await import('#core/shared/fitted.ts');
const { Texts } = await import('#core/server/text.ts');
const { boardFrom, boardCode } = await import('#board/board.ts');
const { joinLive, liveName, readLive, tookLive, writeLive } = await import('#board/live.ts');
const { changeIn } = await import('#merge/yjs.ts');
type Asks = import('#core/server/ask.ts').Asks;

const port = 4793;
const origin = `http://localhost:${port}`;
const { app, server } = start(
  configFrom({}, { PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'secret' }),
  { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) },
);
afterAll(() => { void server.stop(true); });
const key = app.auth.addAgent('Ada', 'publish')!.key;
const ask = async (method: string, params: object = {}) => (await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json() as { result: Record<string, any> }).result;
const tool = async (name: string, args: object = {}) => {
  const { content: [{ text }], isError } = await ask('tools/call', { name, arguments: args });
  if (isError) return { error: text } as Record<string, any>;
  try { return JSON.parse(text) as Record<string, any>; } catch { return { text } as Record<string, any>; }
};
const signedIn = await fetch(`${origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: app.auth.makeLink().split('#')[1] }) });
const cookie = signedIn.headers.get('set-cookie')!.split(';')[0]!;
const call = (path: string, method = 'GET', body?: unknown) => fetch(`${origin}${path}`, { method, headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
const make = async (code: string, title = '') => { const response = await call('/api/widgets', 'POST', { code, title }); return { status: response.status, ...await response.json() as Record<string, any> } as Record<string, any>; };
const frame = async (src: string) => { const response = await fetch(src.replace('/media/', '/widget/')); return { text: await response.text(), headers: response.headers }; };

const COUNTER = `import { useState } from 'react';
import { Heart, Moon as Night } from 'lucide-react';

export default function Counter() {
  const [count, setCount] = useState(0);
  return <button className="rounded-md bg-teal-600 dark:bg-teal-300" onClick={() => setCount(count + 1)}><Heart size={12} />{count}</button>;
}`;

test('a component becomes a page of its own, with what it asks for and no more', async () => {
  const made = await make(COUNTER, 'A counter');
  expect(made).toMatchObject({ status: 201, title: 'A counter', notes: [], sizes: null });
  expect(made.src).toMatch(/\/media\/[a-f0-9]{32}\.jsx$/u);
  const { text, headers } = await frame(made.src);
  expect(text).toContain('<title>A counter</title>');
  expect(text).toContain('.bg-teal-600');
  expect(text).toContain('[data-theme="dark"]');
  expect(text).not.toContain('bg-red');
  expect(text).toContain('"Heart":[["path",{"d":"M1 1"}]]');
  // Only what it names, once each.
  expect([...text.matchAll(/<script src="\/widget\/[a-f0-9]{32}\.js">/gu)]).toHaveLength(1);
  expect(text).not.toContain('import ');
  // It is shut in, also when it is opened by itself.
  const policy = headers.get('content-security-policy')!;
  expect(policy).toStartWith('sandbox allow-scripts');
  expect(policy).not.toContain('allow-same-origin');
  expect(policy).toContain("default-src 'none'");
  expect(policy).not.toContain('connect-src');

  const [, script] = text.match(/src="(\/widget\/[^"]+\.js)"/u)!;
  const library = await fetch(`${origin}${script}`, { headers: { 'sec-fetch-site': 'cross-site' } });
  expect(await library.text()).toBe('/* react */');
  expect(library.headers.get('access-control-allow-origin')).toBe('*');
  // The app takes no script from where strangers' scripts lie.
  expect((await fetch(`${origin}${script}`, { headers: { 'sec-fetch-site': 'same-origin' } })).status).toBe(404);

  // What was written stays what it was.
  expect(await (await call(`/api/widgets/${made.src.split('/').at(-1)}`)).json()).toEqual({ code: COUNTER });
  expect((await fetch(`${origin}/api/widgets`, { method: 'POST', body: '{}' })).status).toBe(401);
});

test('what is wrong with it is said, with its line', async () => {
  expect(await make('import { useState } from "react";\nexport default () => {\n  return <p>{</p>;\n}')).toMatchObject({ status: 422, line: 3 });
  // Also in the middle of an arrow, which the compiler would rather blame.
  expect(await make('const A = ({ n }: { n: number }) => {\n  const f = async (x) => {\n    return x;\n  };\n  return (\n    <p>{n +}</p>\n  );\n};\nexport default A;')).toMatchObject({ status: 422, line: 6 });
  expect(await make('import React from "react";\nimport { Map } from "mapbox-gl";\nexport default () => <Map />;')).toMatchObject({ status: 422, line: 2, note: { say: expect.stringContaining('No library'), with: { name: 'mapbox-gl' } } });
  expect(await make('Hello')).toMatchObject({ status: 422, note: { say: 'Not a component or HTML' } });
  expect(await make(`<svg>${'x'.repeat(1024 * 1024)}</svg>`)).toMatchObject({ status: 422 });
  // An icon that does not exist is left out, and said.
  expect(await make(COUNTER.replace('Heart,', 'Heart, Teapot,').replace('{count}', '<Teapot />'))).toMatchObject({ status: 201, notes: [{ say: 'No icon called {names}', with: { names: 'Teapot' } }] });
  // Libraries go by more than one name.
  expect(await make('import { Card } from "./components/ui/card";\nimport { Pie } from "https://esm.sh/recharts@2.12.0?bundle";\nexport default () => <Card><Pie /></Card>;')).toMatchObject({ status: 201, notes: [] });
});

test('it stands in a text, with a line under it, and comes back the same', () => {
  const texts = new Texts([]);
  const src = `${origin}/media/${'a'.repeat(32)}.jsx`;
  const markdown = `:::widget {src="${src}" title="A &quot;pond&quot;" height="420" wide}\nHow it **falls**.\n:::`;
  const { content: [node] } = texts.piece(markdown).toJSON() as { content: { type: string; attrs: object }[] };
  expect(node).toMatchObject({ type: 'widget', attrs: { src, title: 'A "pond"', height: 420, width: 'wide' } });
  expect(texts.toMarkdown(texts.piece(markdown)).trim()).toBe(markdown);
  const html = texts.markup([node!]);
  expect(html).toContain(`src="${src.replace('/media/', '/widget/')}"`);
  expect(html).toContain('sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"');
  // Any other address is no widget.
  expect(JSON.stringify(texts.piece(':::widget {src="https://elsewhere.example/a.html"}\n:::').toJSON())).not.toContain('"widget"');
});

test('one that takes what it is given has a height for pages that cannot count', () => {
  expect(withRoom('<iframe data-widget="a.jsx" src="x">', () => [])).toStartWith('<iframe data-widget="a.jsx" data-fills height="360"');
});

test('what a person changed on one comes along when it is made anew, and only its page to be changed takes hold', async () => {
  const at = { tag: 'p', cls: '', geo: '', text: 'Draft', data: '', path: 'div:0/p:0' };
  const changes = `<!--inkstone:changes ${JSON.stringify({ width: 600, list: [{ op: 'delete', at }] })}-->`;
  const theirs = await tool('make_widget', { code: `<div><p>Draft</p></div>\n${changes}`, title: 'Plan' });
  const anew = await tool('attach', { code: '<div><p>Draft</p><p>Ship</p></div>', title: 'Plan', from: theirs.address });
  const kept = String((await tool('read_widget', { address: String(anew.markdown).match(/src="([^"]+)"/u)![1] })).text);
  expect(withoutChanges(kept)).toBe('<div><p>Draft</p><p>Ship</p></div>');
  expect(changesIn(kept)).toEqual(changesIn(`<p></p>\n${changes}`));
  expect((await tool('attach', { code: '<p>x</p>', title: 'x', from: 'https://elsewhere.example/a.html' })).error).toContain('from');

  const page = `${origin}/widget/${String(theirs.address).split('/').at(-1)}`;
  const [read, hand] = [await (await fetch(page)).text(), await (await fetch(`${page}?hand`)).text()];
  expect(read).toContain('window.__changes=');
  expect(hand.length).toBeGreaterThan(read.length);
  expect(hand).toStartWith(read);
});

test('an agent draws a board, and changes on it only what it names', async () => {
  const first = await tool('attach', { code: JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: 'Draft' }] }), title: 'Plan' });
  const address = String(first.markdown).match(/src="([^"]+)"/u)![1]!;
  const next = await tool('attach', { code: JSON.stringify({ board: 1, items: [{ id: 'b', kind: 'card', x: 240, y: 0, text: 'Ship' }, { id: 'ab', kind: 'line', from: 'a', to: 'b' }] }), title: 'Plan', from: address });
  // Its code is JSON, so it comes back read already.
  const kept = await tool('read_widget', { address: String(next.markdown).match(/src="([^"]+)"/u)![1] }) as unknown as { items: { id: string }[] };
  expect(kept.items.map((item) => item.id)).toEqual(['a', 'b', 'ab']);
  expect((await tool('attach', { code: '{"board":1,"items":[{"id":"x","kind":"star"}]}', title: 'x' })).error).toContain('"kind" is one of');
});

test('the frame of a board knows how the site asks for its Chinese letters, and does not do it unasked', async () => {
  const { address } = await tool('attach', { code: JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: '雨' }] }), title: 'Plan' });
  const { text } = await frame(address);
  expect(text).toContain(`<head><script>window.__chinese=${fitted.toString()}</script>`);
  expect(text).not.toMatch(/<link[^>]*face-han/u);
});

/** A post with a board in it, and a browser that has its text open. */
async function boardPost(title: string, items: object[]) {
  const made = await tool('attach', { code: JSON.stringify({ board: 1, items }), title: 'Plan' });
  const { id } = await tool('write', { title, markdown: `Before.\n\n${made.markdown}\n\nAfter.` });
  const post = String(id);
  const doc = app.store.doc(post);
  const arrived: Uint8Array[] = [];
  app.store.onBody((change) => { if (change.body === post) { arrived.push(change.data); Y.applyUpdate(doc, change.data, 'server'); } });
  const node = () => doc.getXmlFragment('default').toArray().find((one): one is Y.XmlElement => one instanceof Y.XmlElement && one.nodeName === 'widget')!;
  const src = () => String(node().getAttribute('src'));
  const name = boardFrom((await app.widgets.code(src()))!).id ?? src().split('/').at(-1)!.split('.')[0]!;
  const map = doc.getMap(liveName(name));
  /** As the canvas does: in the map, and from there to the server. */
  const canvas = async (change: (items: any[]) => any[]) => {
    const code = (await app.widgets.code(src()))!;
    const since = Y.encodeStateVector(doc);
    doc.transact(() => {
      const board = joinLive(map, readLive(map) ? code : boardCode({ ...boardFrom(code), id: name }));
      writeLive(map, { ...board, items: change(board.items) });
    });
    app.store.write(post, Y.encodeStateAsUpdate(doc, since), 'owner');
    arrived.length = 0;
  };
  const now = () => Object.fromEntries(readLive(map)!.items.map((item) => [item.id, item as any]));
  return { post, doc, map, name, src, canvas, now, arrived, address: made.markdown.match(/src="([^"]+)"/u)![1]! as string };
}
const card = (id: string, x: number, more: object = {}) => ({ id, kind: 'card', x, y: 0, text: id.toUpperCase(), ...more });
const change = (post: string, board: object) => tool('write', { post, why: 'Plan it', board });

test('an agent changes a board that stands in a post, and it arrives on the open canvas as one update', async () => {
  const { post, map, name, src, now, arrived, address, doc } = await boardPost('Live', [card('a', 0, { tone: 'blue' }), card('b', 300), { id: 'ab', kind: 'line', from: 'a', to: 'b' }]);
  expect(readLive(map)).toBeNull();
  const said = await change(post, { items: [{ id: 'a', text: 'Draft', tone: null }, { id: 'b', gone: true }, card('c', 600)] });
  expect(said).toMatchObject({ changed: true, board: name });
  expect(arrived).toHaveLength(1);
  // The map, the picture in the text and what the two were brought together with, all in that one.
  expect(src()).toBe(said.address);
  expect(src()).not.toBe(address);
  expect(Object.keys(now())).toEqual(['a', 'c']);
  expect(now().a).toMatchObject({ text: 'Draft', x: 0 });
  expect(now().a.tone).toBeUndefined();
  const code = (await app.widgets.code(src()))!;
  expect(boardCode(readLive(map)!)).toBe(code);
  const before = Y.encodeStateVector(doc);
  doc.transact(() => joinLive(map, code));
  expect(Y.encodeStateVector(doc)).toEqual(before);
  // The rest of the text is as it was.
  expect((await tool('read', { post })).markdown).toBe(`Before.\n\n:::widget {src="${src()}" title="Plan"}\n:::\n\nAfter.`);
  // The same again changes nothing.
  arrived.length = 0;
  expect(await change(post, { items: [{ id: 'a', text: 'Draft' }] })).toMatchObject({ changed: false });
  expect(arrived).toHaveLength(0);
});

test('what people do on the board meanwhile stays, and reading it shows that', async () => {
  const { post, map, src, canvas, now, name, address } = await boardPost('Busy', [card('a', 0), card('b', 300)]);
  // Not in any picture yet.
  await canvas((items) => [...items.map((item) => (item.id === 'a' ? { ...item, x: 40 } : item)), card('mine', 900)]);
  for (const widget of [address, name]) expect(boardFrom(JSON.stringify(await tool('read', { post, widget }))).items.map((item) => [item.id, (item as { x: number }).x])).toEqual([['a', 40], ['b', 300], ['mine', 900]]);
  // Sizes that every card has are not said.
  expect(JSON.stringify(await tool('read', { post, widget: name }))).not.toContain('"w"');
  expect((await app.widgets.code(src()))!).not.toContain('mine');

  // And while the new picture is being taken.
  const make = app.widgets.make;
  let came = false;
  app.widgets.make = async (...said) => {
    const made = await make.apply(app.widgets, said);
    if (!came) { came = true; await canvas((items) => items.map((item) => (item.id === 'b' ? { ...item, y: 70 } : item))); }
    return made;
  };
  try {
    await change(post, { items: [{ id: 'a', text: 'Draft' }] });
  } finally { app.widgets.make = make; }
  expect(now().a).toMatchObject({ x: 40, text: 'Draft' });
  expect(now().b).toMatchObject({ x: 300, y: 70 });
  expect(now().mine).toBeDefined();
  expect(boardFrom((await app.widgets.code(src()))!).items.find((item) => item.id === 'b')).toMatchObject({ y: 70 });
  // By the address it had before, and by the one it has now.
  await change(post, { id: address, items: [{ id: 'b', text: 'Ship' }] });
  await change(post, { id: src(), items: [{ id: 'b', tone: 'green' }] });
  expect(now().b).toMatchObject({ text: 'Ship', tone: 'green', y: 70 });

  // Many agents at once: none takes another's away, and the last picture has them all.
  const many = Array.from({ length: 8 }, (_, index) => `n${index}`);
  await Promise.all(many.map((id, index) => change(post, { items: [card(id, index * 300, { y: 300 })] })));
  expect(Object.keys(now())).toEqual(expect.arrayContaining([...many, 'mine']));
  const code = boardFrom((await app.widgets.code(src()))!);
  expect(code.items.map((item) => item.id)).toEqual(expect.arrayContaining(many));

  // What agents did can be taken back, on the board too, and what people did there stays.
  await canvas((items) => items.map((item) => (item.id === 'a' ? { ...item, tone: 'red' } : item)));
  expect((await tool('undo', { post })).error).toBeUndefined();
  // A picture anew, of what is left: what people did, and nothing of the agents'.
  expect((await boardAt(src())).items.map((item) => [item.id, item.text, item.tone])).toEqual([['a', 'A', 'red'], ['b', 'B', undefined], ['mine', 'MINE', undefined]]);
  expect(Object.keys(now())).toEqual(['a', 'b', 'mine']);
  expect(now().a).toMatchObject({ x: 40, text: 'A', tone: 'red' });
  expect(now().b).toMatchObject({ y: 70, text: 'B' });
  const read = boardFrom(JSON.stringify(await tool('read', { post, widget: name })));
  expect(read.items).toEqual(readLive(map)!.items);
});

test('that only a board was changed is told, and it is held against as it was, whoever went on with it', async () => {
  const { post, doc, map, src, canvas, name } = await boardPost('Seen', [card('a', 0), card('b', 300)]);
  await change(post, { items: [{ id: 'a', text: 'Draft' }] });
  expect(app.store.get('post', post)!.unread).toMatchObject({ boards: [post], jobs: [{ why: 'Plan it' }] });
  // Then somebody moves a thing, and the picture there is theirs, with the agent's words in it.
  await canvas((items) => items.map((item) => (item.id === 'b' ? { ...item, x: 500 } : item)));
  const theirs = (await app.widgets.make(boardCode({ ...readLive(map)!, id: name }), 'Plan')).src;
  const since = Y.encodeStateVector(doc);
  const node = doc.getXmlFragment('default').toArray().find((one): one is Y.XmlElement => one instanceof Y.XmlElement && one.nodeName === 'widget')!;
  doc.transact(() => { node.setAttribute('src', theirs); tookLive(map, boardCode({ ...readLive(map)!, id: name })); });
  app.store.write(post, Y.encodeStateAsUpdate(doc, since), 'owner');
  const { doc: before } = await (await call(`/api/posts/${post}/without`, 'POST', { body: post })).json() as { doc: { content: { type: string; attrs: { src: string } }[] } };
  const held = before.content.find((one) => one.type === 'widget')!.attrs.src;
  expect((await boardAt(held)).items.map((item) => [item.text, (item as { x: number }).x])).toEqual([['A', 0], ['B', 500]]);
  // Nothing of that is kept.
  expect(src()).toBe(theirs);
  // With words of the text changed too, it is the text that was changed.
  await tool('write', { post, edits: [{ find: 'After.', replace: 'Later.' }] });
  expect(app.store.get('post', post)!.unread!.boards).toBeUndefined();
});

test('an agent\'s change to a board says what it took out itself, and nothing of words that nobody has read', async () => {
  const { post, arrived } = await boardPost('Unread', [card('a', 0)]);
  // A page writes in a paragraph that is taken out elsewhere before the words get to the server.
  const page = app.store.doc(post);
  const since = Y.encodeStateVector(page);
  const line = (page.getXmlFragment('default').get(0) as Y.XmlElement).get(0) as Y.XmlText;
  line.insert(line.length, ' and more');
  const there = app.store.doc(post);
  app.store.write(post, changeIn(there, () => there.getXmlFragment('default').delete(0, 1))!, 'owner');
  app.store.write(post, Y.encodeStateAsUpdate(page, since), 'owner');
  arrived.length = 0;
  expect(await change(post, { items: [{ id: 'a', text: 'Draft' }] })).toMatchObject({ changed: true });
  // Named, the page would take its words for read and meant to go.
  expect(arrived).toHaveLength(1);
  expect(Y.decodeUpdate(arrived[0]!).ds.clients.has(page.clientID)).toBe(false);
});

/** The words of a column, a line each. */
const column = (id: string, x: number, ...lines: string[]) => ({ id, kind: 'kanban', x, y: 0, text: lines.join('\n') });
const wordsOn = (now: () => Record<string, any>, id: string) => String(now()[id]?.text ?? '').split('\n');
const write = (items: any[], id: string, text: string) => items.map((item) => (item.id === id ? { ...item, text } : item));

test('an agent neither rewrites nor takes away words it was never shown, and is told them', async () => {
  const { post, now, name, arrived } = await boardPost('Unread', [card('a', 0, { text: 'Rice\nSalt' }), card('b', 300), { id: 'ab', kind: 'line', from: 'a', to: 'b', text: 'Then' }, { id: 'h', kind: 'html', x: 600, y: 0, code: '<p>Kept</p>' }]);
  const bo = app.auth.addAgent('Cy', 'write')!.key;
  const says = async (verb: string, args: object) => {
    const { result } = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${bo}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) })).json() as { result: { content: { text: string }[]; isError?: boolean } };
    return { refused: Boolean(result.isError), said: result.content[0]!.text };
  };
  const does = (items: object[]) => says('write', { post, board: { items } });
  for (const [items, told] of [
    [[{ id: 'a', text: 'Rice' }], 'Salt'],
    [[{ id: 'b', gone: true }], 'Then'],
    [[{ id: 'h', kind: 'card' }], 'Kept'],
  ] as const) {
    expect(await does([...items])).toMatchObject({ refused: true, said: expect.stringContaining(told) });
  }
  expect(arrived).toHaveLength(0);
  // What leaves the words alone, and what is new, needs no reading.
  expect((await does([{ id: 'a', x: 8 }, { id: 'n', kind: 'card', text: 'New' }])).refused).toBe(false);
  // Told how it stands, the same again goes through.
  expect((await does([{ id: 'a', text: 'Rice' }])).refused).toBe(false);
  expect((await does([{ id: 'b', gone: true }])).refused).toBe(false);
  expect(Object.keys(now()).toSorted()).toEqual(['a', 'h', 'n']);
  // Read by the address the text has for it, the code is as good as read.
  const eve = app.auth.addAgent('Eve', 'write')!.key;
  const asks = (verb: string, args: object) => fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${eve}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) }).then((answer) => answer.json() as Promise<{ result: { isError?: boolean } }>);
  const [address] = await srcs(post);
  await asks('read', { widget: address });
  expect((await asks('write', { post, board: { items: [{ id: 'a', text: 'Barley' }] } })).result.isError).toBeFalsy();
  expect(now().a.text).toBe('Barley');
  expect(name).toBeTruthy();
});

test('an agent writes on a board it has just drawn without reading it first', async () => {
  const { post, now } = await boardPost('Just drawn', [card('a', 0), card('b', 300)]);
  expect((await change(post, { items: [{ id: 'a', text: 'Then' }, { id: 'b', gone: true }] })).error).toBeUndefined();
  expect(Object.keys(now())).toEqual(['a']);
});

test('an agent that is put out while a picture of its change is taken writes nothing', async () => {
  const { post, arrived } = await boardPost('Put out', [card('a', 0)]);
  const { key, agent } = app.auth.addAgent('Gone', 'write')!;
  const says = (verb: string, args: object) => fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) }).then((answer) => answer.json() as Promise<{ result: { isError?: boolean } }>);
  const make = app.widgets.make;
  app.widgets.make = async (...given) => { app.auth.removeAgent(agent.id); return make.apply(app.widgets, given); };
  try {
    expect((await says('write', { post, board: { items: [{ id: 'a', x: 40 }] } })).result.isError).toBe(true);
  } finally { app.widgets.make = make; }
  expect(arrived).toHaveLength(0);
});

test('an agent that is put out while its reading waits is shown nothing', async () => {
  const { post, name, canvas } = await boardPost('Waited', [card('a', 0)]);
  const { key, agent } = app.auth.addAgent('Late', 'write')!;
  const says = (verb: string, args: object) => fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) }).then((answer) => answer.text());
  const make = app.widgets.make;
  let read: Promise<string[]> | null = null;
  app.widgets.make = async (...given) => {
    // Asked for once: a picture is taken again where somebody drew meanwhile.
    if (read) return make.apply(app.widgets, given);
    // A change that is not made says how the words stand, too.
    read = Promise.all([says('read', { post, widget: name }), says('write', { post, why: 'Late', board: { items: [{ id: 'a', text: 'Other' }] } })]);
    // It has come in, and waits for this change.
    await new Promise((done) => setTimeout(done, 200));
    app.auth.removeAgent(agent.id);
    await canvas((items) => items.map((item) => (item.id === 'a' ? { ...item, text: 'Secret' } : item)));
    return make.apply(app.widgets, given);
  };
  try { await change(post, { items: [{ id: 'a', x: 40 }] }); } finally { app.widgets.make = make; }
  expect((await read!).join()).not.toContain('Secret');
});

test('a write of text and board says that it changed something where only the text did', async () => {
  const { post } = await boardPost('Text and board', [card('a', 0)]);
  expect((await tool('write', { post, why: 'Both', edits: [{ find: 'Before.', replace: 'Ahead.' }], board: { items: [{ id: 'a', text: 'A' }] } })).changed).toBe(true);
});

test('an agent writes on top of what it read: what a person wrote since stays, and where both rewrote a word it is told', async () => {
  const { post, canvas, now, name } = await boardPost('Together', [column('todo', 0, 'Todo', 'Cover'), { id: 'n', kind: 'note', x: 300, y: 0, text: 'Out on 15 May' }]);
  await tool('read', { post, widget: name });
  await canvas((items) => write(items, 'todo', 'Todo\nCover\nBy a person'));
  const said = await change(post, { items: [{ id: 'todo', text: 'Todo\nCover\nBy the agent' }] });
  expect(wordsOn(now, 'todo')).toEqual(['Todo', 'Cover', 'By a person', 'By the agent']);
  expect(said.now).toEqual({ todo: { text: 'Todo\nCover\nBy a person\nBy the agent' } });
  // Said again as it was, on what it was told: nothing twice.
  await change(post, { items: [{ id: 'todo', text: said.now.todo.text, x: 10 }] });
  expect(wordsOn(now, 'todo')).toEqual(['Todo', 'Cover', 'By a person', 'By the agent']);

  // Both rewrote the same words: nothing is written, and it hears how they stand.
  await canvas((items) => write(items, 'n', 'Out on 18 May'));
  const refused = await change(post, { items: [{ id: 'n', text: 'Out on 20 May' }, { id: 'todo', x: 50 }] });
  expect(refused.error).toContain('Out on 18 May');
  expect(now().n.text).toBe('Out on 18 May');
  expect(now().todo.x).toBe(10);
  expect(await change(post, { items: [{ id: 'n', text: 'Out on 20 May, not 18' }] })).toMatchObject({ changed: true });

  // Nor is a thing taken away that was written on since.
  await canvas((items) => write(items, 'todo', 'Todo\nLate'));
  expect((await change(post, { items: [{ id: 'todo', gone: true }] })).error).toContain('Late');
  expect(now().todo).toBeDefined();
  expect(await change(post, { items: [{ id: 'todo', gone: true }] })).toMatchObject({ changed: true });
  expect(now().todo).toBeUndefined();
});

test.each(['from', 'to'])('a card an agent moved goes back when that is taken back, once, and what a person added to the column it went %s stays', async (where) => {
  const { post, canvas, now, src } = await boardPost(`Moved ${where}`, [column('a', 0, 'A', 'Minutes', 'Cover', 'Survey'), column('b', 300, 'B', 'Year')]);
  await change(post, { items: [{ id: 'a', text: 'A\nMinutes\nCover' }, { id: 'b', text: 'B\nYear\nSurvey' }] });
  const id = where === 'from' ? 'a' : 'b';
  await canvas((items) => write(items, id, `${items.find((item) => item.id === id).text}\nAdded`));
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(wordsOn(now, 'a').toSorted()).toEqual(['A', ...(where === 'from' ? ['Added'] : []), 'Cover', 'Minutes', 'Survey']);
  expect(wordsOn(now, 'b')).toEqual(['B', 'Year', ...(where === 'to' ? ['Added'] : [])]);
  expect((await boardAt(src())).items.map((item) => item.text)).toEqual([now().a.text, now().b.text]);
});

test('taking an agent\'s change back keeps what a person wrote on what the agent put there', async () => {
  const { post, canvas, now } = await boardPost('Written on', [column('a', 0, 'A', 'One')]);
  await change(post, { items: [{ id: 'a', text: 'A\nOne\nCard' }, column('new', 300, 'New'), column('left', 600, 'Alone')] });
  await canvas((items) => write(write(items, 'a', 'A\nOne\nCard, by Friday'), 'new', 'New\nMy own'));
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(wordsOn(now, 'a')).toEqual(['A', 'One', 'Card, by Friday']);
  expect(wordsOn(now, 'new')).toEqual(['New', 'My own']);
  expect(now().left).toBeUndefined();
});

test('taking an agent\'s change back keeps the code a person wrote in the html it put there', async () => {
  const { post, canvas, now } = await boardPost('Coded on', [card('a', 0)]);
  await change(post, { items: [{ id: 'h', kind: 'html', x: 300, y: 0, code: '<p>Theirs</p>' }] });
  await canvas((items) => items.map((item) => (item.id === 'h' ? { ...item, code: '<p>Mine</p>' } : item)));
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(now().h?.code).toBe('<p>Mine</p>');
});

test('taking an agent\'s change back keeps what a line and a part of one\'s own stand on', async () => {
  const { post, canvas, now, map } = await boardPost('Stands on', [card('a', 0)]);
  await change(post, { parts: { price: { html: '<b>{title}</b>' } }, items: [card('b', 300), card('c', 600), { id: 'bc', kind: 'line', from: 'b', to: 'c' }, { id: 'p', kind: 'price', x: 0, y: 300, text: 'Tea' }, card('d', 900), card('alone', 1200)] });
  await canvas((items) => [...write(write(items, 'bc', 'Mine'), 'p', 'Coffee'), { id: 'ad', kind: 'line', from: 'a', to: 'd' }]);
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(Object.keys(now()).toSorted()).toEqual(['a', 'ad', 'b', 'bc', 'c', 'd', 'p']);
  expect([now().bc.text, now().p.text]).toEqual(['Mine', 'Coffee']);
  expect(readLive(map)!.parts).toEqual({ price: { html: '<b>{title}</b>' } });
});

test('what a person wrote stays where taking back makes another kind of thing of what it is on', async () => {
  const { post, canvas, now, name } = await boardPost('Other kinds', [card('a', 0), card('b', 300), card('c', 600), { id: 'ab', kind: 'line', from: 'a', to: 'b' }, card('d', 900)]);
  await change(post, { items: [{ id: 'ab', kind: 'card', x: 300, y: 300 }, { id: 'c', kind: 'html', code: '<p>Theirs</p>' }, { id: 'd', kind: 'html', code: '<p>Theirs too</p>' }] });
  await canvas((items) => [...items.map((item) => (item.id === 'c' ? { ...item, code: '<p>Mine</p>' } : item)), { id: 'on', kind: 'line', from: 'a', to: 'ab', text: 'Mine' }]);
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(now().ab.kind).toBe('line');
  expect(now().on).toMatchObject({ kind: 'text', text: 'Mine' });
  expect(now().c).toMatchObject({ kind: 'html', code: '<p>Mine</p>', x: 600 });
  // Also where the agent made a card of it again, or had put it there itself.
  await tool('read', { post, widget: name });
  expect((await change(post, { items: [{ id: 'd', kind: 'html', code: '<p>One</p>' }, { id: 'h', kind: 'html', x: 1200, y: 0, code: '<p>One</p>' }] })).error).toBeUndefined();
  await canvas((items) => items.map((item) => (item.id === 'd' || item.id === 'h' ? { ...item, code: `<p>Mine ${item.id}</p>` } : item)));
  await tool('read', { post, widget: name });
  expect((await change(post, { items: [{ id: 'd', kind: 'card', text: 'D' }, { id: 'h', kind: 'card', text: 'H' }] })).error).toBeUndefined();
  expect(now().h.kind).toBe('card');
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect([now().d, now().h].map(({ kind, code }) => [kind, code])).toEqual([['html', '<p>Mine d</p>'], ['html', '<p>Mine h</p>']]);
});

test('html nobody wrote in goes back to what it was', async () => {
  const { post, now } = await boardPost('Untouched', [card('d', 0)]);
  await change(post, { items: [{ id: 'd', kind: 'html', code: '<p>Theirs</p>' }] });
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(now().d).toMatchObject({ kind: 'card', text: 'D' });
});

test.each(['pictured', 'not pictured yet', 'only opened'])('a board an agent put in and a person drew on (%s) stays in the text when that is taken back', async (how) => {
  const { id } = await tool('write', { title: `Put in, ${how}`, markdown: 'Before.\n\nAfter.' });
  const post = String(id);
  const made = await tool('attach', { code: JSON.stringify({ board: 1, items: [card('a', 0)] }), title: 'Plan' });
  expect((await tool('write', { post, why: 'Plan it', markdown: `Before.\n\nTheirs.\n\n${made.markdown}\n\nAfter.` })).error).toBeUndefined();
  const doc = app.store.doc(post);
  const node = () => doc.getXmlFragment('default').toArray().find((one): one is Y.XmlElement => one instanceof Y.XmlElement && one.nodeName === 'widget')!;
  const src = String(node().getAttribute('src'));
  const name = src.split('/').at(-1)!.split('.')[0]!;
  const map = doc.getMap(liveName(name));
  const since = Y.encodeStateVector(doc);
  const code = boardCode({ ...boardFrom((await app.widgets.code(src))!), id: name });
  const picture = how === 'pictured' ? await app.widgets.make(boardCode({ ...boardFrom(code), items: [...boardFrom(code).items, ...boardFrom(JSON.stringify({ board: 1, items: [card('mine', 300)] })).items] }), 'Plan') : null;
  doc.transact(() => {
    const board = joinLive(map, code);
    if (how !== 'only opened') writeLive(map, { ...board, items: [...board.items, ...boardFrom(JSON.stringify({ board: 1, items: [card('mine', 300)] })).items] });
    if (picture) { node().setAttribute('src', picture.src); tookLive(map, boardCode(readLive(map)!)); }
  });
  app.store.write(post, Y.encodeStateAsUpdate(doc, since), 'owner');
  expect((await tool('undo', { post })).error).toBeUndefined();
  const { markdown } = await tool('read', { post }) as { markdown: string };
  expect(markdown).not.toContain('Theirs.');
  if (how === 'only opened') return expect(markdown).not.toContain('/media/');
  const left = await boardAt(markdown.match(/src="([^"]+)"/u)![1]!);
  expect(left.items.map((item) => item.id)).toEqual(['a', 'mine']);
  expect(markdown).toMatch(/Before\.[\s\S]*src="[\s\S]*After\./u);
});

test('two widgets an agent put in and a person went on with stay in their order when that is taken back', async () => {
  const { id } = await tool('write', { title: 'Two of them', markdown: 'Before.\n\nAfter.' });
  const post = String(id);
  const made = await Promise.all(['one', 'two'].map((text) => tool('attach', { code: `<p>${text}</p>`, title: text })));
  await tool('write', { post, why: 'Both', markdown: `Before.\n\n${made.map(({ markdown }) => markdown).join('\n\n')}\n\nAfter.` });
  const doc = app.store.doc(post);
  const since = Y.encodeStateVector(doc);
  const mine = await Promise.all(['one', 'two'].map((text) => app.widgets.make(`<p>${text}, mine</p>`, text)));
  const nodes = doc.getXmlFragment('default').toArray().filter((one): one is Y.XmlElement => one instanceof Y.XmlElement && one.nodeName === 'widget');
  doc.transact(() => { for (const [at, node] of nodes.entries()) node.setAttribute('src', mine[at]!.src); });
  app.store.write(post, Y.encodeStateAsUpdate(doc, since), 'owner');
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect((await srcs(post)).map((src) => src.split('/').at(-1))).toEqual(mine.map(({ src }) => src.split('/').at(-1)));
});

test('html an agent put there and wrote anew goes when both are taken back', async () => {
  const { post, now } = await boardPost('Coded twice', [card('a', 0)]);
  await change(post, { items: [{ id: 'h', kind: 'html', x: 300, y: 0, code: '<p>One</p>' }] });
  await change(post, { items: [{ id: 'h', code: '<p>Two</p>' }] });
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(Object.keys(now())).toEqual(['a']);
});

test('a line whose end an agent makes a line is not dropped with words it was never shown', async () => {
  const { post, canvas, now, name } = await boardPost('Made a line', [card('a', 0), card('b', 300), card('c', 600), { id: 'ab', kind: 'line', from: 'a', to: 'b', text: 'Then' }]);
  await tool('read', { post, widget: name });
  await canvas((items) => write(items, 'ab', 'Mine'));
  expect((await change(post, { items: [{ id: 'b', kind: 'line', from: 'a', to: 'c' }] })).error).toContain('Mine');
  expect(now().ab.text).toBe('Mine');
});

test('a line made into a card keeps its words, whatever becomes of its ends', async () => {
  const { post, canvas, now, name } = await boardPost('Line to card', [card('a', 0), card('b', 300), { id: 'ab', kind: 'line', from: 'a', to: 'b', text: 'Then' }]);
  await tool('read', { post, widget: name });
  await canvas((items) => write(items, 'ab', 'Mine'));
  expect((await change(post, { items: [{ id: 'b', gone: true }, { id: 'ab', kind: 'card', x: 600, y: 0 }] })).error).toBeUndefined();
  expect(now().ab).toMatchObject({ kind: 'card', text: 'Mine' });
});

test('a thing named twice in one change is guarded by all that is said of it', async () => {
  const { post, canvas, now, name } = await boardPost('Named twice', [card('a', 0), card('b', 300), card('c', 600), { id: 'ab', kind: 'line', from: 'a', to: 'b', text: 'Then' }]);
  await tool('read', { post, widget: name });
  await canvas((items) => write(items, 'ab', 'Mine'));
  expect((await change(post, { items: [{ id: 'b', kind: 'line', from: 'a', to: 'c' }, { id: 'b', tone: 'red' }] })).error).toContain('Mine');
  expect(now().ab.text).toBe('Mine');
  // Taken away and put again it is a new one, and what comes after goes to that.
  expect((await change(post, { items: [{ id: 'c', gone: true }, card('c', 900, { text: 'Anew' }), { id: 'c', tone: 'blue' }] })).error).toBeUndefined();
  expect(now().c).toMatchObject({ x: 900, text: 'Anew', tone: 'blue' });
  // It is placed as any new one is, and lies over the rest.
  await tool('read', { post, widget: name });
  expect((await change(post, { items: [{ id: 'a', gone: true }, { id: 'a', kind: 'card', text: 'Again' }] })).error).toBeUndefined();
  expect(now().a.text).toBe('Again');
  expect(Object.keys(now()).filter((id) => now()[id].kind === 'card').at(-1)).toBe('a');
});

test('html a person wrote over an agent\'s is what stays when the agent\'s are taken back', async () => {
  const { post, canvas, now, name } = await boardPost('Coded between', [card('a', 0)]);
  await change(post, { items: [{ id: 'h', kind: 'html', x: 300, y: 0, code: '<p>One</p>' }] });
  await canvas((items) => items.map((item) => (item.id === 'h' ? { ...item, code: '<p>Mine</p>' } : item)));
  await tool('read', { post, widget: name });
  expect((await change(post, { items: [{ id: 'h', code: '<p>Two</p>' }] })).error).toBeUndefined();
  expect((await tool('undo', { post })).error).toBeUndefined();
  expect(now().h?.code).toBe('<p>Mine</p>');
});

test('what an agent reads after it has sent a change does not count for that change', async () => {
  const { post } = await boardPost('Read late', [card('a', 0, { text: 'Rice\nSalt' })]);
  const [address] = await srcs(post);
  const fay = app.auth.addAgent('Fay', 'write')!.key;
  const asks = (verb: string, args: object) => fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${fay}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) }).then((answer) => answer.json() as Promise<{ result: { isError?: boolean } }>);
  const code = app.widgets.code;
  let release = () => {};
  let asked = () => {};
  const waits = new Promise<void>((done) => { asked = done; });
  app.widgets.code = async (src) => {
    app.widgets.code = code;
    asked();
    await new Promise<void>((done) => { release = done; });
    return code.call(app.widgets, src);
  };
  try {
    const sent = asks('write', { post, board: { items: [{ id: 'a', text: 'Rice' }] } });
    await waits;
    await asks('read', { widget: address });
    release();
    expect((await sent).result.isError).toBe(true);
  } finally { app.widgets.code = code; }
});

test('a card that was read and has since become html is not taken away unseen', async () => {
  const { post, canvas, now, name } = await boardPost('Became code', [card('a', 0)]);
  await tool('read', { post, widget: name });
  await canvas((items) => items.map((item) => ({ ...item, kind: 'html', code: '<p>Mine</p>' })));
  expect((await change(post, { items: [{ id: 'a', gone: true }] })).error).toContain('<p>Mine</p>');
  expect(now().a.code).toBe('<p>Mine</p>');
});

test('a write to a board is answered with the words as they now stand, and with what will look wrong on it', async () => {
  const { post, canvas, now, name } = await boardPost('Both said', [column('todo', 0, 'Todo'), { id: 'below', kind: 'card', x: 0, y: 320, text: 'Below' }]);
  await tool('read', { post, widget: name });
  await canvas((items) => write(items, 'todo', 'Todo\nBy a person'));
  const said = await change(post, { items: [{ id: 'todo', text: `Todo\n${Array.from({ length: 10 }, (_, n) => `Card ${n}`).join('\n')}` }, { id: 'ghost', gone: true }] });
  expect(wordsOn(now, 'todo')).toContain('By a person');
  expect(said.now).toEqual({ todo: { text: now().todo.text } });
  expect(said.covers).toEqual([expect.stringContaining('"below"')]);
  expect(said.notes).toEqual(['There was no item "ghost" to take away.', expect.stringMatching(/^"todo" grows .* runs into "below"/u)]);
});

test('a change that makes one thing lie over another says so', async () => {
  const { post } = await boardPost('Crowded', [column('todo', 0, 'Todo'), { id: 'below', kind: 'card', x: 0, y: 320, text: 'Below' }]);
  expect((await change(post, { items: [{ id: 'todo', text: 'Todo\nOne' }] })).covers).toBeUndefined();
  const grown = await change(post, { items: [{ id: 'todo', text: `Todo\n${Array.from({ length: 10 }, (_, n) => `Card ${n}`).join('\n')}` }] });
  expect(grown.covers).toEqual([expect.stringContaining('"below"')]);
});

test('a board is changed only where the post may be written in, and what is wrong is said plainly', async () => {
  const { post, src, arrived } = await boardPost('Guarded', [card('a', 0)]);
  const as = (name: string, may: 'write' | 'suggest' | 'read', spaces: string[] | null = null) => {
    const other = app.auth.addAgent(name, may, spaces)!.key;
    return async (verb: string, args: object) => {
      const answer = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${other}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: verb, arguments: args } }) })).json() as { result?: { content: { text: string }[]; isError?: boolean }; error?: { message: string } };
      return { refused: Boolean(answer.error ?? answer.result?.isError), said: answer.error?.message ?? answer.result!.content[0]!.text };
    };
  };
  const board = { items: [{ id: 'a', x: 5 }] };
  const elsewhere = as('Elsewhere', 'write', ['another']);
  for (const [verb, args] of [['write', { post, board }], ['edit_board', { post, board }]] as const) {
    expect(await elsewhere(verb, args)).toMatchObject({ refused: true, said: expect.stringContaining('There is no post') });
  }
  expect((await elsewhere('read', { post, widget: src() })).refused).toBe(true);
  for (const may of ['suggest', 'read'] as const) {
    const one = as(may, may);
    for (const verb of ['write', 'edit_board']) expect((await one(verb, { post, board })).refused).toBe(true);
    expect(await one('read', { post, widget: src() })).toMatchObject({ refused: false, said: expect.stringContaining('"id":"a"') });
  }

  const wrong = async (said: object) => (await change(post, said)).error as string;
  expect(await wrong({ items: [{ id: 'ghost', x: 1 }] })).toContain('There is no item "ghost"');
  expect(await wrong({ items: [{ id: 'a', tone: 'pink' }] })).toContain('"tone" is one of');
  expect(await wrong({ items: [{ id: 'l', kind: 'line', from: 'a', to: 'nowhere' }] })).toContain('Line "l"');
  expect(await wrong({ items: [{ id: 'h', kind: 'html', x: 0, y: 0, code: 'export default () => <p>{</p>' }] })).toStartWith('Line 1: ');
  expect(await wrong({ items: [{ text: 'no id' }] })).toContain('needs an "id"');
  expect(await wrong({ things: [] })).toContain('board is {"items":[…]}');
  expect(await wrong({ id: 'other', items: board.items })).toContain('There is no board "other" here. The boards here: ');
  expect((await change((await tool('write', { title: 'Bare', markdown: 'No board.' })).id, board)).error).toContain('There is no board in this text');
  expect((await tool('write', { title: 'New', board })).error).toContain('Say which post');
  // None of that wrote anything.
  expect(arrived).toHaveLength(0);
});

test('an agent makes one, puts it in a text, and readers get it at its height', async () => {
  expect((await tool('read', { guide: 'widget' })).text).toContain(`${origin}/mcp`);
  expect((await tool('attach', { code: 'export default () => <p>{</p>', title: 'x' })).error).toStartWith('Line 1: ');

  const made = await tool('make_widget', { code: COUNTER.replace('size={12}', 'size={14}'), title: 'Hearts' });
  expect(made.markdown).toBe(`:::widget {src="${made.address}" title="Hearts"}\n:::`);
  expect((await tool('read_widget', { address: made.address })).text).toContain('size={14}');
  expect((await tool('read_widget', { address: 'https://elsewhere.example/a.jsx' })).error).toContain('no widget');
  const name = String(made.address).split('/').at(-1)!;

  // The next browser that opens looks at it, for nobody has.
  expect(await (await call('/api/widgets')).json()).toMatchObject({ waiting: expect.arrayContaining([name]) });
  expect((await call(`/api/widgets/${name}`, 'PUT', { sizes: ['tall'] })).status).toBe(400);
  expect((await call(`/api/widgets/${name}`, 'PUT', { sizes: WIDTHS.map(() => 64) })).status).toBe(200);
  expect(await (await fetch(`${origin}/widget/${name}?room`)).json()).toEqual({ sizes: WIDTHS.map(() => 64) });
  expect((await (await call('/api/widgets')).json() as { waiting: string[] }).waiting).not.toContain(name);

  await tool('create_post', { title: 'Out', slug: 'out', markdown: `Before.\n\n${made.markdown.replace('\n:::', '\nPress it.\n:::')}\n\nAfter.` });
  const [post] = app.store.list('post').filter(({ title }) => title === 'Out');
  expect(await tool('publish_post', { post: post!.id })).toMatchObject({ published: true });
  const read = async (path: string) => (await (await fetch(`${origin}/api/site/posts/${path}`, { headers: { authorization: 'Bearer secret' } })).json() as { post: { texts: Record<string, { html: string }> } }).post.texts.en!.html;
  const html = await read('out');
  expect(html).toContain(`src="${made.page}"`);
  expect(html).toContain('height:64px');
  expect(html).toContain('<figcaption>Press it.</figcaption>');
  // Where nothing runs there is a link.
  expect(await read('out?plain')).toContain(`<p><a href="${made.page}">Hearts</a></p><p>Press it.</p>`);
  expect(await read('out?plain')).not.toContain('<iframe');
  // A look at it later is enough: nothing has to be published again.
  await call(`/api/widgets/${name}`, 'PUT', { sizes: WIDTHS.map(() => 70) });
  expect(await read('out')).toContain('height:70px');
});

test('what a browser drew of a board is what readers get, and what draws it stays to be asked for', async () => {
  const code = JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, text: 'window.__pages=</script>' }, { id: 'h', kind: 'html', x: 300, y: 0, code: '<p>Runs</p>' }] });
  const { src } = await make(code, 'Drawn');
  const name = String(src).split('/').at(-1)!;
  const before = (await frame(src)).text;
  const drew = before.match(/<script src="([^"]*)"><\/script><\/body>/u)![1]!;
  const drawing = { html: '<div class="x6-graph">$& as drawn</div>', all: { x: 0, y: 0, width: 9, height: 9 }, drew };
  const send = async (more: object) => (await call(`/api/widgets/${name}`, 'PUT', { sizes: WIDTHS.map(() => 80), drawing: { ...drawing, ...more } })).status;

  // Of what another version drew nothing is taken, not even how tall it is.
  expect(await send({ drew: '/widget/other.js' })).toBe(400);
  expect((await (await call('/api/widgets')).json() as { waiting: string[] }).waiting).toContain(name);
  expect(await send({})).toBe(200);
  const { text, headers } = await frame(src);
  expect(text).toContain('<div class="inkboard"><div class="x6-graph">$&amp; as drawn</div></div>');
  expect(text).not.toContain(drew);
  expect(text).not.toContain('window.__board=');
  expect(text).toMatch(/window\.__shown\(\{"x":0,"y":0,"width":9,"height":9\},\{"h":"[^<]*Runs/u);
  expect(headers.get('content-security-policy')).toStartWith('sandbox ');
  expect((await frame(`${src}?whole`)).text).toBe(before);
  // The first stays.
  expect(await send({ html: '<div>another</div>' })).toBe(200);
  expect((await frame(src)).text).toBe(text);
});

test('a page from before widgets is not given a text that may hold one', () => { expect(BLOCKS).toBeGreaterThan(5); });

test('a model behind it writes one, and gets to mend what is wrong once', async () => {
  const heard: { role: string; content: string }[][] = [];
  const says = ['```jsx\nexport default () => <p>{</p>\n```', `Mended:\n\`\`\`jsx\n${COUNTER}\n\`\`\``];
  const model = Bun.serve({ port: 0, fetch: async (request) => { heard.push(((await request.json()) as { messages: { role: string; content: string }[] }).messages); return Response.json({ choices: [{ message: { content: says[heard.length - 1] } }] }); } });
  const config = { origin, ask: { maker: 'custom', whole: true, address: `http://localhost:${model.port}/`, model: 'm', key: '' } } satisfies Asks;
  const tried: string[] = [];
  expect(await designWidget({ wish: 'A counter', around: 'Hearts.' }, async (code) => { tried.push(code); return code === COUNTER ? { src: 'x' } : { wrong: 'Line 1: Unexpected token' }; }, config)).toEqual({ src: 'x' });
  expect(tried).toHaveLength(2);
  expect(heard[0]![0]!.content).toStartWith('A counter\n\n');
  expect(heard[0]![0]!.content).toContain('> Hearts.');
  expect(heard[1]!.at(-1)!.content).toStartWith('Line 1: Unexpected token');
  void model.stop(true);
});

const boardAt = async (src: string) => boardFrom((await app.widgets.code(src))!);
/** The addresses of the widgets of a post, in their order. */
const srcs = async (post: string) => [...(await tool('read', { post })).markdown.matchAll(/src="([^"]+)"/gu)].map((match) => match[1] as string);

test('taking back one agent\'s change takes it out of the picture too, whatever came after', async () => {
  const { post, src, name } = await boardPost('Taken back', [card('a', 0), card('b', 300)]);
  await change(post, { items: [{ id: 'a', text: 'Mine' }] });
  const bo = app.auth.addAgent('Bo', 'write')!.key;
  const says = (params: object) => fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${bo}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }) });
  await says({ name: 'read', arguments: { post, widget: name } });
  await says({ name: 'write', arguments: { post, why: 'Also', board: { items: [{ id: 'b', text: 'Theirs' }] } } });
  expect((await tool('undo', { post, by: 'Ada' })).error).toBeUndefined();
  const kept = (await boardAt(src())).items.map((item) => item.text);
  expect(kept).toEqual(['A', 'Theirs']);
  expect(boardFrom(JSON.stringify(await tool('read', { post, widget: name }))).items.map((item) => item.text)).toEqual(['A', 'Theirs']);
});

test('a board that says the id another goes by stays apart from it', async () => {
  const bare = await tool('attach', { code: JSON.stringify({ board: 1, items: [card('a', 0, { text: 'Bare' })] }), title: 'Bare' });
  const file = String(bare.address).split('/').at(-1)!.split('.')[0]!;
  const named = await tool('attach', { code: JSON.stringify({ board: 1, id: file, items: [card('a', 0, { text: 'Named' })] }), title: 'Named' });
  for (const [first, second] of [[named, bare], [bare, named]]) {
    const post = String((await tool('write', { title: 'Alike', markdown: `${first!.markdown}\n\n${second!.markdown}` })).id);
    const was = await srcs(post);
    expect((await change(post, { id: file, items: [card('n', 300)] })).error).toBeUndefined();
    const now = await srcs(post);
    expect(now[1]).toBe(was[1]!);
    expect(now[0]).not.toBe(was[0]!);
  }
});

test('two boards of one text that say one id stay two', async () => {
  const one = (text: string) => tool('attach', { code: JSON.stringify({ board: 1, id: 'plan', items: [card('a', 0, { text })] }), title: text });
  const [before, after] = [await one('Before'), await one('After')];
  const post = String((await tool('write', { title: 'Twins', markdown: `${before.markdown}\n\n${after.markdown}` })).id);
  const [first, second] = await srcs(post);
  const said = await change(post, { id: second, items: [card('n', 300)] });
  expect(said.board).not.toBe('plan');
  expect((await srcs(post))[0]).toBe(first!);
  expect((await boardAt((await srcs(post))[1]!)).items.map((item) => item.text)).toEqual(['After', 'N']);
  await change(post, { id: 'plan', items: [{ id: 'a', text: 'Then' }] });
  expect((await Promise.all((await srcs(post)).map(boardAt))).map((board) => board.items.map((item) => item.text))).toEqual([['Then'], ['After', 'N']]);
});

test('of two boards that say one id the second is itself still once the first is gone', async () => {
  const one = (text: string) => tool('attach', { code: JSON.stringify({ board: 1, id: 'plan', items: [card('a', 0, { text })] }), title: text });
  const [before, after] = [await one('Gone'), await one('Stays')];
  const post = String((await tool('write', { title: 'One of twins', markdown: `${before.markdown}\n\n${after.markdown}` })).id);
  await change(post, { id: 'plan', items: [{ id: 'a', text: 'Of the first' }] });
  // Somebody has the second one open, so its map is begun, and its picture is as it was.
  const second = (await srcs(post))[1]!;
  const file = widgetName(second)!.replace(/\.\w+$/u, '');
  const doc = app.store.doc(post);
  const was = Y.encodeStateVector(doc);
  joinLive(doc.getMap(liveName(file)), boardCode({ ...await boardAt(second), id: file }));
  doc.getXmlFragment('default').delete(0, 1);
  app.store.write(post, Y.encodeStateAsUpdate(doc, was), 'owner');
  expect(await srcs(post)).toEqual([second]);
  const said = await change(post, { id: second, items: [card('n', 300)] });
  expect(said.board).toBe(file);
  expect((await boardAt((await srcs(post))[0]!)).items.map((item) => item.text)).toEqual(['Stays', 'N']);
});

test('a board whose post goes while its picture is taken is said to be gone, and nothing is left behind', async () => {
  const { post } = await boardPost('Going', [card('a', 0)]);
  const make = app.widgets.make;
  app.widgets.make = async (...said) => {
    const made = await make.apply(app.widgets, said);
    app.store.apply({ id: crypto.randomUUID(), model: 'post', record: post, op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
    return made;
  };
  try {
    expect((await change(post, { items: [{ id: 'a', text: 'Late' }] })).error).toMatch(/No post|gone|deleted/u);
  } finally { app.widgets.make = make; }
  expect(app.store.db.query<{ n: number }, [string]>('SELECT COUNT(*) AS n FROM agent_edits WHERE post = ? AND body IS NOT NULL').get(post)!.n).toBe(0);
});

test('an agent who publishes sends out its own change to a board, also while somebody writes', async () => {
  const { post, src } = await boardPost('Out', [card('a', 0)]);
  app.store.set('post', post, { slug: 'board-out' }, 'owner');
  await tool('read', { post });
  await change(post, { items: [{ id: 'a', text: 'Out' }] });
  // Somebody is at work in it just now.
  const busy = app.store.busy;
  app.store.busy = () => true;
  try { expect(await tool('publish', { post })).toMatchObject({ published: true }); } finally { app.store.busy = busy; }
  const page = async () => (await fetch(`${origin}/read/${app.store.get('post', post)!.slug}`)).text();
  const name = src().split('/').at(-1)!;
  for (let tries = 0; tries < 100 && !(await page()).includes(name); tries += 1) await Bun.sleep(30);
  expect(await page()).toContain(name);
});
