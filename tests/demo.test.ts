import { afterAll, expect, test } from 'bun:test';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-demo-'));
process.env.DATA_DIR ??= folder;
// The libraries of widgets, by name only: nothing runs here.
const dist = join(folder, 'dist');
mkdirSync(join(dist, 'parts'), { recursive: true });
const PARTS = { react: { gives: ['react', 'react/jsx-runtime', 'react-dom/client'], needs: [] }, recharts: { gives: ['recharts'], needs: ['react'] } };
writeFileSync(join(dist, 'parts/index.json'), JSON.stringify(PARTS));
writeFileSync(join(dist, 'parts/icons.json'), JSON.stringify({ names: {}, nodes: {} }));
for (const name of Object.keys(PARTS)) writeFileSync(join(dist, `parts/${name}.js`), `/* ${name} */`);

const { demoPosts, fill } = await import('../demo/fill.ts');
const { FIRST, SPEECH_HERE } = await import('../demo/library.ts');
const { CREDITS } = await import('../demo/media/credits.ts');
const { SEEN } = await import('../demo/media/seen.ts');
const { keyOf, saidIn, soundsHere, SOUNDS } = await import('../demo/ready.ts');
const { configFrom } = await import('#core/server/config.ts');
const { Folder, openDatabase, start } = await import('#core/server/machine.ts');
const { bodyId, hasNews, langsOf } = await import('#core/shared/model.ts');
const { builtIn } = await import('#core/shared/blocks/builtin.ts');
const { CALLOUT_COLORS } = await import('#text/cards.ts');

const asked: string[] = [];
const real = globalThis.fetch;
globalThis.fetch = Object.assign((async (input: Request | string | URL) => { asked.push(String(input instanceof Request ? input.url : input)); throw new Error('no network'); }) as unknown as typeof fetch, { preconnect: real.preconnect });
const { app, server } = start(configFrom({}, { ORIGIN: 'http://localhost:4681', SPEECH_INSIDE: SPEECH_HERE.address }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')), port: 0 });
await fill(app, 'zh', { bench: true });
globalThis.fetch = real;
afterAll(async () => { await server.stop(true); rmSync(folder, { recursive: true, force: true }); });

test('it is known how tall each widget is', () => {
  // Open the demo in a browser, which looks at them, and take what /widget/<name>?room says into demo/widgets/sizes.json.
  expect(app.widgets.waiting()).toEqual([]);
});

const { store, texts, releases } = app;
const posts = store.list('post');
const written = posts.flatMap((post) => langsOf(post).map((lang) => ({ post, lang, node: texts.read(store.doc(bodyId(post, lang))) })));
const all: ProseMirrorNode[] = [];
for (const { node } of written) node.descendants((child) => { all.push(child); });
const having = (type: string, attrs: Record<string, unknown> = {}) => all.some((node) => node.type.name === type && Object.entries(attrs).every(([key, value]) => node.attrs[key] === value));

test('the demo asks nothing of the network', () => {
  // Pages of other tests in the same process ask for paths of their own, and visitors.test.ts for its own pages.
  expect(asked.filter((address) => URL.canParse(address) && !address.startsWith('http://localhost:4798/'))).toEqual([]);
  expect(posts).toHaveLength(demoPosts(true).filter(({ front }) => !front.deleted).length);
  expect(store.trash().map(({ title, by, along }) => [title, by, along]).sort()).toEqual([['搬家清单', 'owner', 1], ['番茄牛腩（旧版，太咸）', 'Drizzle', 0]]);
});

test('every kind of content is in it', () => {
  // A new kind belongs in `demo/bench/one-of-everything.md`, in each of its forms.
  expect(Object.keys(texts.schema.nodes).filter((name) => name !== 'doc' && !having(name))).toEqual([]);
  const marks = new Set(all.flatMap((node) => node.marks.map((mark) => mark.type.name)));
  expect(Object.keys(texts.schema.marks).filter((name) => !marks.has(name))).toEqual([]);
});

test('so is every form of it', () => {
  for (const type of ['figure', 'video', 'gallery', 'widget'] as const) for (const width of ['regular', 'wide', 'full']) expect([type, width, having(type, { width })]).toEqual([type, width, true]);
  for (const color of CALLOUT_COLORS) expect([color, having('callout', { color })]).toEqual([color, true]);
  for (const level of [2, 3, 4]) expect(having('heading', { level })).toBe(true);
  for (const align of ['left', 'center']) expect(having('button', { align })).toBe(true);
  const said = [...all].filter((node) => node.isTextblock).map((node) => (node.type.name === 'codeBlock' ? `[!${String(node.attrs.language)}` : node.textContent));
  for (const { name } of [...builtIn(), ...store.list('block')]) expect([name, name === 'music' ? having('music') : said.some((text) => text.startsWith(`[!${name}`))]).toEqual([name, true]);
});

test('what is out may be out, and what is broken says so', () => {
  const stops = (id: string) => releases.check(store.get('post', id)!).filter(({ level }) => level === 'stop').map(({ message }) => message);
  for (const post of posts.filter(({ live }) => live)) expect([post.slug, stops(post.id)]).toEqual([post.slug, []]);
  expect(new Set(stops('demo-broken')).size).toBeGreaterThanOrEqual(10);
  expect(posts.filter((post) => hasNews(post, store.revisions())).map(({ id }) => id)).toEqual(['demo-recipe']);
  expect(store.get('post', 'demo-build')!.asked?.by).toBeTruthy();
});

test('the introduction has all it speaks of, in each language', () => {
  const about = store.get('post', 'demo-start')!;
  for (const lang of ['zh', 'en']) {
    const text = texts.toMarkdown(texts.read(store.doc(bodyId(about, lang))));
    const linked = [...text.matchAll(/\/docs\/(\w+)\/([\w-]+)/gu)];
    expect(linked.length).toBeGreaterThan(5);
    for (const [, tongue, doc] of linked) expect([tongue, doc, existsSync(join(import.meta.dir, `../src/manual/${tongue}/${doc}.md`))]).toEqual([lang, doc, true]);
    for (const [, id] of text.matchAll(/\/p\/([\w-]+)/gu)) expect([id, Boolean(store.get('post', id!))]).toEqual([id, true]);
  }
  for (const id of ['demo-start', FIRST]) expect([id, releases.check(store.get('post', id)!).filter(({ level }) => level === 'stop')]).toEqual([id, []]);
});

test('what visitors get shows every kind of content too, without the bench', () => {
  // HTML that came along from an old blog is nobody's to write, so it stays on the bench.
  const here = new Set(demoPosts().map(({ front }) => front.id));
  const kinds = new Set<string>();
  for (const { post, node } of written) if (here.has(post.id)) node.descendants((child) => { kinds.add(child.type.name); for (const { type } of child.marks) kinds.add(type.name); });
  expect([...Object.keys(texts.schema.nodes), ...Object.keys(texts.schema.marks)].filter((name) => name !== 'doc' && !kinds.has(name))).toEqual(['htmlBlock']);
});

test('its texts survive being written out as Markdown', () => {
  const bare = (node: ProseMirrorNode) => JSON.stringify(node.toJSON()).replace(/"(?:w|h)":\d+/gu, (size) => `${size.slice(0, 3)}:null`);
  // All but the one with blocks that hold nothing yet.
  for (const { post, lang, node } of written) if (post.id !== 'demo-broken') expect([post.slug, lang, bare(texts.piece(texts.toMarkdown(node)))]).toEqual([post.slug, lang, bare(node)]);
});

test('every file is credited, and every credit has its file', () => {
  expect(readdirSync(join(import.meta.dir, '../demo/media')).filter((name) => !name.endsWith('.ts')).sort()).toEqual(Object.keys(CREDITS).sort());
});

test('what is to be read out has its sound, and nothing else has', () => {
  const sounds = soundsHere();
  expect(Object.keys(sounds).sort()).toEqual([...new Set(saidIn(app).map(({ said, voice }) => keyOf(said, voice)))].sort());
  expect(readdirSync(SOUNDS).filter((name) => name.endsWith('.mp3')).sort()).toEqual([...new Set(Object.values(sounds).map(({ file }) => file))].sort());
});

test('what a search finds is from Unsplash, and there', () => {
  for (const name of Object.keys(SEEN)) expect([name, CREDITS[name]?.licence, CREDITS[name]?.size?.length]).toEqual([name, 'Unsplash', 2]);
});
