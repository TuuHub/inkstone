import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-colleague-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(join(dist, 'parts'), { recursive: true });
writeFileSync(join(dist, 'parts/index.json'), JSON.stringify({ react: { gives: ['react', 'react/jsx-runtime', 'react-dom/client'], needs: [] }, recharts: { gives: ['recharts'], needs: ['react'] } }));
writeFileSync(join(dist, 'parts/icons.json'), JSON.stringify({ names: {}, nodes: {} }));
for (const name of ['react', 'recharts']) writeFileSync(join(dist, `parts/${name}.js`), `/* ${name} */`);

const { ASKS, Colleague } = await import('../demo/colleague.ts');
const { fill } = await import('../demo/fill.ts');
const { AGENT, SPEECH_HERE, WREN } = await import('../demo/library.ts');
const { createApp } = await import('../src/server/app.ts');
const { OWNER } = await import('../src/server/auth.ts');
const { configFrom } = await import('../src/server/config.ts');
const { Folder, openDatabase, pagesFrom } = await import('../src/server/machine.ts');
const { MAIN } = await import('../src/shared/model.ts');
const { BLOCKS } = await import('../src/shared/protocol.ts');

const config = configFrom({}, { ORIGIN: 'http://localhost:4682', SPEECH_INSIDE: SPEECH_HERE.address });
const ground = new Folder(join(folder, 'media'));
const made = async (lang: 'zh' | 'en') => {
  const db = openDatabase(':memory:');
  const app = createApp(config, { db, ground, pages: pagesFrom(dist) });
  await fill(app, lang);
  return app;
};
type App = Awaited<ReturnType<typeof made>>;

let app: App;
let wren: InstanceType<typeof Colleague>;
let leave: () => void;
/** The visitor is in a text, as a browser says it. */
const goTo = (body: string | null) => { app.hear(mine, JSON.stringify({ type: 'here', body })); wren.look(); };
let mine: Parameters<App['hear']>[0];
beforeEach(async () => {
  app = await made('zh');
  wren = new Colleague(app, 0);
  const cookie = app.auth.startSession(new Request(config.origin), OWNER).split(';')[0]!;
  mine = { id: 'mine', session: app.auth.sessionOf(new Request(config.origin, { headers: { cookie } }))!, ready: false, here: null, send: () => undefined, close: () => undefined };
  app.lines.add(mine);
  app.hear(mine, JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
  leave = () => { app.leave(mine); wren.look(); };
});
afterEach(() => { wren.go(); app.close(); });
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));

const said = (body: string) => app.texts.read(app.store.doc(body)).textContent;
const times = (body: string, words: string) => said(body).split(words).length - 1;
const until = async (what: () => boolean) => { for (let i = 0; i < 400 && !what(); i += 1) await Bun.sleep(5); expect(what()).toBe(true); };
const others = () => [...app.lines].filter((line) => line !== mine);
const thread = () => app.store.list('remark').find(({ by, parent, body, text }) => by === AGENT && !parent && body === 'demo-paper' && text.includes('512'));

test('a colleague comes with the visitor, writes once, and leaves with them', async () => {
  expect(others()).toEqual([]);
  goTo('demo-start');
  await until(() => said('demo-start').includes('天亮以后，屋檐还在往下滴。'));
  expect(others().map((line) => line.here?.body)).toEqual(['demo-start']);
  leave();
  expect(others()).toEqual([]);
  app.lines.add(mine);
  goTo('demo-start');
  await until(() => others().length === 1);
  await Bun.sleep(50);
  expect(times('demo-start', '天亮以后')).toBe(1);
  // In a text of the visitor's own nobody turns up.
  goTo('demo-note-lines');
  expect(others()).toEqual([]);
});

test('the colleague goes on below once the visitor has written in the paragraph, not before', async () => {
  const more = '猫还在窗台上，等它再下一场。';
  goTo('demo-start');
  await until(() => said('demo-start').includes('屋檐还在往下滴。'));
  await Bun.sleep(50);
  expect(said('demo-start')).not.toContain('猫还在窗台上');
  const { find } = wren as unknown as { find: (body: string, words: string) => { line: { insert(at: number, words: string): void; doc: import('yjs').Doc }; at: number } };
  // The visitor's own copy of the text, changed as a browser would.
  const theirs = app.store.doc('demo-start');
  const before = Y.encodeStateVector(theirs);
  const line = find.call({ app, doc: () => theirs, find }, 'demo-start', '屋檐还在往下滴。').line;
  line.insert(0, '我写的。');
  app.store.write('demo-start', Y.encodeStateAsUpdate(theirs, before), OWNER);
  await until(() => said('demo-start').includes(more));
  expect(said('demo-start')).toContain(`屋檐还在往下滴。${more}`);
  expect(said('demo-start')).toContain('我写的。昨天夜里');
});

test('leaves in the middle of a word, and nothing is written after that', async () => {
  goTo('demo-start');
  await until(() => said('demo-start').includes('天亮'));
  goTo(null);
  const before = said('demo-start');
  await Bun.sleep(50);
  expect(said('demo-start')).toBe(before);
});

test('an agent finds the mistake, and the colleague goes on once it is settled', async () => {
  goTo('demo-paper');
  await until(() => app.store.list('remark').some(({ parent, by }) => by === WREN && parent === thread()?.id));
  expect(said('demo-paper')).toContain('每个头 512 维');
  expect(said('demo-paper')).not.toContain('最好的集成模型');
  app.remarks.take(thread()!.id, OWNER);
  await until(() => said('demo-paper').includes('英译德比最好的集成模型还高出 2 分。'));
  expect(said('demo-paper')).toContain('每个头 64 维');
});

test('an answer in the margin is acted on', async () => {
  const [{ text, on, adds, done, not }] = ASKS as [(typeof ASKS)[number]];
  const asked = app.store.list('remark').find((remark) => remark.by === WREN && remark.text === text)!;
  const answers = (words: string) => app.store.list('remark').some(({ parent, by, text }) => parent === asked.id && by === WREN && text === words);
  goTo('demo-paper');
  await until(() => others().length === 1);
  app.remarks.reply(asked.id, '不用写。', OWNER);
  await until(() => answers(not));
  expect(said('demo-paper')).not.toContain(on + adds);
  app.remarks.reply(asked.id, '还是写上吧，看着不错。', OWNER);
  await until(() => answers(done));
  expect(times('demo-paper', on + adds)).toBe(1);
});

test('whoever reads English finds the notes, spaces and tags in English', async () => {
  const other = await made('en');
  const names = [...other.store.list('space').filter(({ id }) => id !== MAIN), ...other.store.list('tag')].map(({ name }) => name);
  const notes = other.store.list('post').filter(({ space }) => space === 'demo-notes' || space === 'demo-diary');
  expect(notes.length).toBeGreaterThan(9);
  const all = [...names, ...notes.flatMap(({ id, title }) => [title, other.texts.read(other.store.doc(id)).textContent])];
  expect(all.filter((words) => !words || /\p{Script=Han}/u.test(words))).toEqual([]);
  // And beside the introduction only what an agent suggests in English.
  expect(other.store.list('remark').filter(({ post, edit }) => post === 'demo-start' && edit).map(({ body }) => body)).toEqual(['demo-start']);
  // What has both languages begins with English.
  expect(other.store.list('post').filter(({ title }) => /^\p{Script=Han}/u.test(title)).map(({ id }) => id)).toEqual(['demo-broken']);
  expect(other.texts.read(other.store.doc('demo-start:zh')).textContent).toContain('点任何一处都能修改');
  other.close();
});
