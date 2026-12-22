import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
for (const name of Object.keys(PARTS)) writeFileSync(join(dist, `parts/${name}.js`), `/* ${name} */`);

const { BLOCKS } = await import('../src/shared/protocol.ts');
const { codeIn, kindOf, runs, titleOf } = await import('../src/shared/text/widget-code.ts');
const { WIDGET_WIDTHS, widgetRoom, withRoom } = await import('../src/shared/text/widgets.ts');
const { designWidget } = await import('../src/server/ask.ts');
const { configFrom } = await import('../src/server/config.ts');
const { openDatabase, start, Folder } = await import('../src/server/machine.ts');
const { Texts } = await import('../src/server/text.ts');
const { bring } = await import('../src/server/widgets/bring.ts');
type Config = import('../src/server/config.ts').Config;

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

test('what runs is told from what is read', () => {
  expect(kindOf(COUNTER)).toBe('jsx');
  expect(kindOf('<!doctype html><html><body>x</body></html>')).toBe('page');
  expect(kindOf('<svg viewBox="0 0 1 1"></svg>')).toBe('piece');
  expect(kindOf('Some words about <b>HTML</b>.')).toBeNull();
  expect(kindOf('const a = 1;\nexport const b = 2;')).toBeNull();

  expect(runs(COUNTER)).toBe(COUNTER);
  expect(runs(`\`\`\`jsx\n${COUNTER}\n\`\`\``)).toBe(COUNTER);
  expect(runs('<style>p{}</style><p>a</p><script>1</script>')).not.toBeNull();
  // A page that holds nothing but text is a text, and code in the middle of words stands there to be read.
  expect(runs('<html><body><h1>Title</h1><p>Words</p></body></html>')).toBeNull();
  expect(runs('<p>Words</p>')).toBeNull();
  expect(runs(`Like this:\n\n${COUNTER}`)).toBeNull();
  expect(runs(`\`\`\`jsx\n${COUNTER}\n\`\`\`\n\nand\n\n\`\`\`jsx\n${COUNTER}\n\`\`\``)).toBeNull();
  expect(runs('export const add = (a, b) => a + b;')).toBeNull();

  // An answer holds more than the code.
  expect(codeIn(`Here it is.\n\n\`\`\`bash\nbun add x\n\`\`\`\n\n\`\`\`tsx\n${COUNTER}\n\`\`\`\n\nIt counts.`)).toBe(COUNTER);
  expect(titleOf('<title>A  <i>pond</i></title><h1>No</h1>')).toBe('A pond');
  expect(titleOf('<h1>{name}</h1><h2>Pond</h2>')).toBe('Pond');
});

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
  expect(await make('import React from "react";\nimport { Map } from "mapbox-gl";\nexport default () => <Map />;')).toMatchObject({ status: 422, line: 2, note: { say: expect.stringContaining('There is no library'), with: { name: 'mapbox-gl' } } });
  expect(await make('Hello')).toMatchObject({ status: 422, note: { say: 'This is neither a component nor HTML' } });
  expect(await make(`<svg>${'x'.repeat(1024 * 1024)}</svg>`)).toMatchObject({ status: 422 });
  // An icon that does not exist is left out, and said.
  expect(await make(COUNTER.replace('Heart,', 'Heart, Teapot,').replace('{count}', '<Teapot />'))).toMatchObject({ status: 201, notes: [{ say: 'There is no icon {names}', with: { names: 'Teapot' } }] });
  // Libraries go by more than one name.
  expect(await make('import { Card } from "./components/ui/card";\nimport { Pie } from "https://esm.sh/recharts@2.12.0?bundle";\nexport default () => <Card><Pie /></Card>;')).toMatchObject({ status: 201, notes: [] });
});

test('HTML has its libraries and letters brought in once', async () => {
  const asked: string[] = [];
  const out = async (address: string) => {
    asked.push(address);
    const response = address.includes('fonts.googleapis') ? new Response(`@font-face { font-family: 'Lora'; font-weight: 400; src: url(https://fonts.gstatic.com/l/a.woff2); }\n@font-face { font-family: 'Lora'; font-weight: 700; src: url(https://fonts.gstatic.com/l/a.woff2); }`)
      : address.includes('gone') ? new Response(null, { status: 404 }) : new Response(address.includes('gstatic') ? 'woff' : 'let chart;');
    return { response, at: address };
  };
  const html = `<!doctype html>
<link rel="preconnect" href="https://fonts.gstatic.com">
<link href="https://fonts.googleapis.com/css2?family=Lora:wght@400;700&amp;display=swap" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/chart.js" integrity="sha384-x" crossorigin="anonymous"></script>
<script src="https://cdnjs.cloudflare.com/gone.js"></script>
<script src="https://tracker.example/a.js"></script>
<p>水</p>`;
  const { html: made, notes } = await bring(html, async (bytes) => `/widget/${bytes.length}.js`, out as never);
  expect(made).toContain('<script src="/widget/10.js"></script>');
  expect(made).toContain('font-weight:400 700;');
  expect(made).toContain(`data:font/woff2;base64,${btoa('woff')}`);
  // A line stays the line it was.
  expect(made.split('\n').findIndex((line) => line === '<p>水</p>')).toBe(6);
  // One that cannot be had now is left for the reader's browser; one from anywhere else is not let in, and that is said.
  expect(made).toContain('https://cdnjs.cloudflare.com/gone.js');
  expect(notes).toEqual([{ say: 'Without {what}, which cannot be had', with: { what: 'tracker.example' } }]);
  expect(asked.some((address) => address.includes('tracker'))).toBe(false);
  expect(new URL(asked.find((address) => address.includes('googleapis'))!).searchParams.get('text')).toContain('水');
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

test('its room is known before it loads, at any width', () => {
  const sizes = WIDGET_WIDTHS.map((width) => (width < 640 ? 300 : 200));
  const at = (style: string, width: number) => {
    const sum = style.replace(/^height:(?:calc)?/u, '').replaceAll('100cqw', String(width)).replaceAll('px', '').replaceAll('clamp(', 'clamp(').replaceAll('max(', 'Math.max(');
    return Math.round(new Function('clamp', `return ${sum}`)((low: number, value: number, high: number) => Math.min(high, Math.max(low, value))) as number);
  };
  expect([200, 639, 640, 1200].map((width) => at(widgetRoom(sizes), width))).toEqual([300, 300, 200, 200]);
  // Taller as it narrows, and in between by its share.
  const words = WIDGET_WIDTHS.map((width) => 1000 - width);
  expect([260, 450, 900].map((width) => at(widgetRoom(words), width))).toEqual([740, 550, 100]);
  expect(widgetRoom(WIDGET_WIDTHS.map(() => 88))).toBe('height:88px');
  expect(widgetRoom([])).toContain('aspect-ratio:16/9');
  expect(widgetRoom(words, 420)).toBe('height:420px');
  expect(withRoom('<iframe data-widget="a.jsx" src="x">', () => [])).toStartWith('<iframe data-widget="a.jsx" data-fills height="360"');
});

test('an agent makes one, puts it in a text, and readers get it at its height', async () => {
  const { tools } = await ask('tools/list');
  expect(tools.map(({ name }: { name: string }) => name)).toEqual(expect.arrayContaining(['how_to_make_a_widget', 'make_widget', 'read_widget']));
  expect((await tool('how_to_make_a_widget')).text).toContain(`${origin}/mcp`);
  expect((await tool('make_widget', { code: 'export default () => <p>{</p>', title: 'x' })).error).toStartWith('Line 1: ');

  const made = await tool('make_widget', { code: COUNTER.replace('size={12}', 'size={14}'), title: 'Hearts' });
  expect(made.markdown).toBe(`:::widget {src="${made.address}" title="Hearts"}\n:::`);
  expect((await tool('read_widget', { address: made.address })).text).toContain('size={14}');
  expect((await tool('read_widget', { address: 'https://elsewhere.example/a.jsx' })).error).toContain('no widget');
  const name = String(made.address).split('/').at(-1)!;

  // The next browser that opens looks at it, for nobody has.
  expect(await (await call('/api/widgets')).json()).toMatchObject({ waiting: expect.arrayContaining([name]) });
  expect((await call(`/api/widgets/${name}`, 'PUT', { sizes: ['tall'] })).status).toBe(400);
  expect((await call(`/api/widgets/${name}`, 'PUT', { sizes: WIDGET_WIDTHS.map(() => 64) })).status).toBe(200);
  expect(await (await fetch(`${origin}/widget/${name}?room`)).json()).toEqual({ sizes: WIDGET_WIDTHS.map(() => 64) });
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
  await call(`/api/widgets/${name}`, 'PUT', { sizes: WIDGET_WIDTHS.map(() => 70) });
  expect(await read('out')).toContain('height:70px');
});

test('a page from before widgets is not given a text that may hold one', () => { expect(BLOCKS).toBeGreaterThan(5); });

test('a model behind it writes one, and gets to mend what is wrong once', async () => {
  const heard: { role: string; content: string }[][] = [];
  const says = ['```jsx\nexport default () => <p>{</p>\n```', `Mended:\n\`\`\`jsx\n${COUNTER}\n\`\`\``];
  const model = Bun.serve({ port: 0, fetch: async (request) => { heard.push(((await request.json()) as { messages: { role: string; content: string }[] }).messages); return Response.json({ choices: [{ message: { content: says[heard.length - 1] } }] }); } });
  const config = { origin, ask: { address: `http://localhost:${model.port}/`, model: 'm', key: '' } } as unknown as Config;
  const tried: string[] = [];
  expect(await designWidget({ wish: 'A counter', around: 'Hearts.' }, async (code) => { tried.push(code); return code === COUNTER ? { src: 'x' } : { wrong: 'Line 1: Unexpected token' }; }, config)).toEqual({ src: 'x' });
  expect(tried).toHaveLength(2);
  expect(heard[0]![0]!.content).toStartWith('A counter\n\n');
  expect(heard[0]![0]!.content).toContain('> Hearts.');
  expect(heard[1]!.at(-1)!.content).toStartWith('Line 1: Unexpected token');
  void model.stop(true);
});
