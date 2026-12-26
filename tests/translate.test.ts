// The model behind the server translates, where nobody has an agent: into an empty text, and beside one that is there.

import { afterAll, beforeEach, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-translate-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { readTranslation } = await import('#core/server/translate.ts');
const { behindOf, madeFrom, marksOf, MODEL } = await import('#core/shared/behind.ts');

type Turn = { role: string; content: string };
let heard: Turn[][] = [];
let says: string[] = [];
/** What happens while it thinks. */
let meanwhile = async () => {};
const model = Bun.serve({ port: 0, fetch: async (request) => {
  heard.push(((await request.json()) as { messages: Turn[] }).messages);
  await meanwhile();
  const content = says.shift();
  return content === undefined ? new Response('', { status: 500 }) : Response.json({ choices: [{ message: { content } }] });
} });

const port = 4703;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin, ASK_URL: `http://localhost:${model.port}/`, ASK_MODEL: 'm' }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) });
afterAll(() => { app.close(); void server.stop(true); void model.stop(true); });
app.store.set('settings', 'settings', { languages: ['en', 'zh'] });
beforeEach(() => { heard = []; says = []; meanwhile = async () => {}; });

const { cookie } = await (async () => {
  const code = app.auth.makeLink().split('#')[1]!;
  const response = await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code }) });
  return { cookie: response.headers.get('set-cookie')!.split(';')[0]! };
})();
const translate = async (id: string, lang = 'zh', headers: Record<string, string> = { cookie, origin }) => {
  const response = await fetch(`${origin}/api/posts/${id}/translate`, { method: 'POST', headers, body: JSON.stringify({ lang }) });
  return { status: response.status, ...(await response.json() as { done?: string; places?: number; error?: string }) };
};
const { texts, store } = app;
const write = (body: string, markdown: string) => {
  const doc = store.doc(body);
  store.write(body, texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)))!, 'owner');
};
const read = (body: string) => texts.toMarkdown(texts.read(store.doc(body))).trim();
const begin = (title: string, markdown: string) => {
  const id = crypto.randomUUID();
  store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title, lang: 'en', langs: [] }, at: new Date().toISOString() }, 'owner');
  write(id, markdown);
  return id;
};
const post = (id: string) => store.get('post', id)!;
const answer = (title: string, text: string) => `<title>${title}</title>\n<text>\n${text}\n</text>`;
const open = (id: string) => store.by('remark', 'post', id).filter(({ closed }) => !closed);

test('an answer is taken only when it is whole', () => {
  expect(readTranslation(answer('雨', '一\n\n二'))).toEqual({ title: '雨', text: '一\n\n二' });
  expect(readTranslation(`Here:\n\`\`\`\n${answer('雨', '一')}\n\`\`\``)).toEqual({ title: '雨', text: '一' });
  // A text may speak of these marks itself.
  expect(readTranslation(answer('', 'a\n</text>\nb'))).toEqual({ title: '', text: 'a\n</text>\nb' });
  expect(readTranslation('<title>雨</title>\n<text>\n一\n\n二')).toBeNull();
  expect(readTranslation(answer('雨', '  '))).toBeNull();
  expect(readTranslation('I cannot do that.')).toBeNull();
});

test('several languages asked for at once are all written, and each is in the post', async () => {
  store.set('settings', 'settings', { languages: ['en', 'zh', 'ja', 'fr'] });
  const id = begin('Rain', 'It rains.');
  says = ['一', '二', '三'].map((word) => answer(word, word));
  const made = await Promise.all(['zh', 'ja', 'fr'].map((lang) => translate(id, lang)));
  store.set('settings', 'settings', { languages: ['en', 'zh'] });
  expect(made.map(({ done }) => done)).toEqual(['written', 'written', 'written']);
  expect(post(id).langs.toSorted()).toEqual(['fr', 'ja', 'zh']);
  expect(['zh', 'ja', 'fr'].map((lang) => read(`${id}:${lang}`)).toSorted()).toEqual(['一', '三', '二'].toSorted());
  for (const lang of ['zh', 'ja', 'fr']) expect(madeFrom(post(id), lang)).toBe(marksOf('Rain', texts.read(store.doc(id))));
});

test('a language that was added a moment ago and has not come here yet is added with its text', async () => {
  const id = begin('Rain', 'It rains.');
  says = [answer('비', '비가 온다.')];
  expect(await translate(id, 'ko')).toMatchObject({ status: 200, done: 'written' });
  expect(post(id).langs).toEqual(['ko']);
  expect(read(`${id}:ko`)).toBe('비가 온다.');
  const many = Array.from({ length: 20 }, (_, index) => `a${String.fromCharCode(97 + index)}`);
  store.set('post', id, { langs: many });
  expect(await translate(id, 'ko')).toEqual({ status: 400, error: 'lang' });
});

test('an empty translation is written, with its title, and knows what it was made from', async () => {
  const id = begin('Rain', '## One\n\nIt rains.\n\n```js\nrain()\n```');
  says = [answer('雨', '## 一\n\n下雨了。\n\n```js\nrain()\n```')];
  expect(await translate(id)).toEqual({ status: 200, done: 'written' });
  expect(read(`${id}:zh`)).toBe('## 一\n\n下雨了。\n\n```js\nrain()\n```');
  expect(post(id)).toMatchObject({ langs: ['zh'], 'title:zh': '雨' });
  expect(store.lastHand(`${id}:zh`)?.by).toBe(MODEL);
  const behind = () => behindOf(madeFrom(post(id), 'zh'), post(id).title, texts.read(store.doc(id)));
  expect(madeFrom(post(id), 'zh')).toBeTruthy();
  expect(behind()).toBeNull();
  write(id, '## One\n\nIt rains a lot.\n\n```js\nrain()\n```');
  expect(behind()?.changed).toEqual([1]);
  expect(heard[0]![1]!.content).toContain('from en into zh');
});

test('one that left something out is asked again, and once more is not taken', async () => {
  const id = begin('Rain', 'One\n\n## Two\n\nThree');
  says = [answer('雨', '一\n\n三'), answer('雨', '一\n\n## 二\n\n三')];
  expect((await translate(id)).done).toBe('written');
  expect(heard[1]!.map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'user']);
  expect(heard[1]![3]!.content).toContain('paragraph heading paragraph');
  const other = begin('Rain', 'One\n\nTwo');
  says = [answer('雨', '一'), '<text>\n一'];
  expect(await translate(other)).toEqual({ status: 502, error: 'answer' });
  expect(read(`${other}:zh`)).toBe('');
  expect(post(other)['title:zh']).toBeFalsy();
  // One that does not answer at all.
  expect((await translate(other)).status).toBe(502);
});

test('what somebody began to write meanwhile stays', async () => {
  const id = begin('Rain', 'One');
  says = [answer('雨', '一')];
  meanwhile = async () => write(`${id}:zh`, '我自己写');
  expect(await translate(id)).toEqual({ status: 409, error: 'begun' });
  expect(read(`${id}:zh`)).toBe('我自己写');
});

test('a translation is held against what it was made from, though the original went on', async () => {
  const id = begin('Rain', 'One\n\nTwo');
  says = [answer('雨', '一\n\n二')];
  meanwhile = async () => write(id, 'One\n\nTwo and more');
  await translate(id);
  expect(behindOf(madeFrom(post(id), 'zh'), 'Rain', texts.read(store.doc(id)))?.changed).toEqual([1]);
});

test('beside one that is there it only suggests, and what was written by hand stands', async () => {
  const id = begin('Rain', 'One\n\nTwo');
  says = [answer('雨', '一\n\n二')];
  await translate(id);
  write(id, 'One\n\nTwo and more');
  store.set('post', id, { title: 'Heavy rain' }, 'owner');
  says = [answer('大雨', '一\n\n二，还有更多')];
  expect(await translate(id)).toMatchObject({ status: 200, done: 'suggested', places: 2, marks: marksOf('Heavy rain', texts.read(store.doc(id))) });
  expect(read(`${id}:zh`)).toBe('一\n\n二');
  expect(post(id)['title:zh']).toBe('雨');
  expect(heard[1]![1]!.content).toContain('New or changed in the original:\n\nTwo and more');
  expect(open(id).every(({ by, body }) => by === MODEL && body === `${id}:zh`)).toBe(true);
  for (const { id: remark } of open(id)) app.remarks.take(remark, 'owner');
  expect(read(`${id}:zh`)).toBe('一\n\n二，还有更多');
  expect(post(id)['title:zh']).toBe('大雨');
  says = [answer('大雨', '一\n\n二，还有更多')];
  expect(await translate(id)).toMatchObject({ status: 200, done: 'suggested', places: 0 });
  expect(open(id)).toEqual([]);
});

test('asked twice at once, it is done once', async () => {
  const id = begin('Rain', 'One');
  says = [answer('雨', '一')];
  meanwhile = () => Bun.sleep(80);
  expect((await Promise.all([translate(id), translate(id)])).map(({ done }) => done)).toEqual(['written', 'written']);
  expect(heard).toHaveLength(1);
});

test('nothing is asked for what cannot be done, or by whom may not', async () => {
  const id = begin('Rain', 'One');
  expect(await translate(id, 'en')).toEqual({ status: 400, error: 'lang' });
  for (const lang of ['', 'x!', '../en']) expect(await translate(id, lang)).toEqual({ status: 400, error: 'lang' });
  expect((await translate(crypto.randomUUID())).status).toBe(404);
  expect((await translate(id, 'zh', { origin })).status).toBe(401);
  expect((await translate(id, 'zh', { cookie, origin: 'https://elsewhere.example' })).status).toBe(403);
  expect(await translate(begin('Empty', ''))).toEqual({ status: 400, error: 'empty' });
  expect(await translate(begin('Long', 'word '.repeat(13_000)))).toEqual({ status: 413, error: 'long' });
  expect(heard).toHaveLength(0);
});
