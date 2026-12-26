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

const { ASKS, Company } = await import('../demo/colleague.ts');
const { fill } = await import('../demo/fill.ts');
const { WORDS } = await import('../demo/landing/words.ts');
const { AGENT, EMMA, CASE, GRACE, FIRST, KATE, SPEECH_HERE, WREN } = await import('../demo/library.ts');
const { createApp } = await import('#core/server/app.ts');
const { OWNER } = await import('#core/server/auth.ts');
const { configFrom } = await import('#core/server/config.ts');
const { Folder, openDatabase, pagesFrom } = await import('#core/server/machine.ts');
const { MAIN } = await import('#core/shared/model.ts');
const { BLOCKS } = await import('#core/shared/protocol.ts');

const config = configFrom({}, { ORIGIN: 'http://localhost:4682', SPEECH_INSIDE: SPEECH_HERE.address });
const ground = new Folder(join(folder, 'media'));
const made = async (lang: 'zh' | 'en' | 'ja') => {
  const db = openDatabase(':memory:');
  const app = createApp(config, { db, ground, pages: pagesFrom(dist) });
  await fill(app, lang);
  return app;
};
type App = Awaited<ReturnType<typeof made>>;

let app: App;
let company: InstanceType<typeof Company>;
let leave: () => void;
/** The visitor is in a text, as a browser says it. */
const goTo = (body: string | null) => { app.hear(mine, JSON.stringify({ type: 'here', body })); company.look(); };
let mine: Parameters<App['hear']>[0];
const begin = async (lang: 'zh' | 'ja') => {
  app = await made(lang);
  company = new Company(app, 0);
  const cookie = app.auth.startSession(new Request(config.origin), OWNER).split(';')[0]!;
  mine = { id: 'mine', session: app.auth.sessionOf(new Request(config.origin, { headers: { cookie } }))!, ready: false, many: false, here: null, awake: 0, send: () => undefined, close: () => undefined };
  app.lines.add(mine);
  app.hear(mine, JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
  leave = () => { app.leave(mine); company.look(); };
};
beforeEach(() => begin('zh'));
afterEach(() => { company.go(); app.close(); });
process.on('exit', () => rmSync(folder, { recursive: true, force: true }));

const said = (body: string) => app.texts.read(app.store.doc(body)).textContent;
const times = (body: string, words: string) => said(body).split(words).length - 1;
const until = async (what: () => boolean) => { for (let i = 0; i < 400 && !what(); i += 1) await Bun.sleep(5); expect(what()).toBe(true); };
const others = () => [...app.lines].filter((line) => line !== mine);
const thread = () => app.store.list('remark').find(({ by, parent, body, text }) => by === AGENT && !parent && body === 'demo-paper' && text.includes('512'));

const names = () => others().map(({ session }) => app.auth.personIn(session)!).sort();

test.each(['zh', 'ja'] as const)('the first text goes on as it does on the page before it: %s', async (lang) => {
  if (lang !== 'zh') { company.go(); app.close(); await begin(lang); }
  goTo(FIRST);
  const { text: { lines }, advice } = WORDS[lang];
  await until(() => lines.every((line) => said(FIRST).includes(line.map((part) => (Array.isArray(part) ? part[1] : part.wrong)).join(''))));
  // And the mistake in it is found by the same reckoning.
  expect(app.store.list('remark').filter(({ post }) => post === FIRST).map(({ text }) => text)).toContain(advice.why);
});

test('they come with the visitor, write once, and leave with them', async () => {
  expect(others()).toEqual([]);
  goTo(CASE);
  await until(() => said(CASE).includes('说：「你饿不饿？我煮碗面给你吃。」') && said(CASE).includes('是我。小雅，我是你姐姐。'));
  expect(names()).toEqual([EMMA, GRACE, KATE].sort());
  expect(new Set(others().map((line) => line.here?.body))).toEqual(new Set([CASE]));
  leave();
  expect(others()).toEqual([]);
  app.lines.add(mine);
  goTo(CASE);
  await until(() => others().length === 3);
  await Bun.sleep(50);
  for (const words of ['说，空气。', '是我。小雅', '打印机坏了']) expect([words, times(CASE, words)]).toEqual([words, 1]);
  // In a text of the visitor's own nobody turns up.
  goTo('demo-note-lines');
  expect(others()).toEqual([]);
});

test('one says something in the margin and the others answer, once', async () => {
  const thread = () => app.store.list('remark').filter(({ by, text }) => by === KATE && text.includes('23:14'));
  const answers = () => app.store.list('remark').filter(({ parent }) => parent === thread()[0]?.id).map(({ by }) => by);
  goTo(CASE);
  await until(() => answers().length === 2);
  expect(answers().sort()).toEqual([GRACE, EMMA].sort());
  goTo(null);
  goTo(CASE);
  await until(() => others().length === 3);
  await Bun.sleep(50);
  expect(thread()).toHaveLength(1);
});

test('one goes on below once the visitor has written there, not before', async () => {
  const more = '等一下，我先编个号：番外一。';
  goTo(CASE);
  await until(() => said(CASE).includes('我煮碗面给你吃'));
  await Bun.sleep(50);
  expect(said(CASE)).not.toContain(more);
  // The visitor's own copy of the text, changed as a browser would: a paragraph after the line that asks for one.
  const theirs = app.store.doc(CASE);
  const before = Y.encodeStateVector(theirs);
  const all = app.texts.fragment(theirs);
  const at = all.toArray().findIndex((node) => node.toString().includes('番外由你来写'));
  const [mineNow, words] = [new Y.XmlElement('paragraph'), new Y.XmlText()];
  mineNow.insert(0, [words]);
  all.insert(at + 1, [mineNow]);
  words.insert(0, '目击者开口了。');
  app.store.write(CASE, Y.encodeStateAsUpdate(theirs, before), OWNER);
  await until(() => said(CASE).includes(more));
  expect(said(CASE)).toContain(`番外由你来写：目击者开口了。${more}`);
});

test('they leave in the middle of a word, and nothing is written after that', async () => {
  goTo(CASE);
  await until(() => said(CASE).includes('他说'));
  goTo(null);
  const before = said(CASE);
  await Bun.sleep(50);
  expect(said(CASE)).toBe(before);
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
  // And in the margin only what is said in English.
  expect(other.store.list('remark').filter(({ post, edit }) => post === CASE && edit)).toHaveLength(1);
  // What has both languages begins with English.
  expect(other.store.list('post').filter(({ title }) => /^\p{Script=Han}/u.test(title)).map(({ id }) => id)).toEqual([]);
  expect(other.texts.read(other.store.doc('demo-start:zh')).textContent).toContain('点任何一处都能修改');
  expect(other.store.list('remark').filter(({ body, text, edit }) => !body.endsWith(':zh') && /\p{Script=Han}/u.test(text + JSON.stringify(edit)))).toEqual([]);
  other.close();
});

test.each([
  // Before they are there, and between their letters.
  [1, 'delete', {}], [30, 'delete', {}], [1, 'update', { lang: 'fr' }],
] as const)('a post that is gone, or in another language, takes nobody down with it: after %d ms, %s', async (wait, op, set) => {
  company = new Company(app, 0.004);
  goTo(FIRST);
  await Bun.sleep(wait);
  expect(app.store.apply({ id: crypto.randomUUID(), model: 'post', record: FIRST, op, set, at: new Date().toISOString() })).not.toHaveProperty('refused');
  await Bun.sleep(60);
  expect(others()).toEqual([]);
});
