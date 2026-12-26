// A language can stay in while the rest of the post goes out.

import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-kept-back-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { Texts } = await import('#core/server/text.ts');
const { hasNews, NEW_POST } = await import('#core/shared/model.ts');

const port = 4701;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: `http://localhost:${port}` }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) });
// With its asking after what went out, which would go on into the tests of other files.
afterAll(() => { app.close(); void server.stop(true); });
app.store.set('settings', 'settings', { languages: ['en', 'zh', 'ja'] });
let known = 0;
const as = (may: 'write' | 'publish' = 'publish') => {
  const name = `Agent ${known += 1}`;
  const { key } = app.auth.addAgent(name, may)!;
  const call = async (tool: string, args: object = {}): Promise<any> => {
    const response = await fetch(`http://localhost:${port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
    const { result: { content: [{ text }], isError } } = await response.json() as any;
    return isError ? { error: text } : JSON.parse(text);
  };
  return Object.assign(call, { called: name });
};
const texts = new Texts([]);
const id = 'post-lent-1';
const post = () => app.store.get('post', id)!;
const news = () => hasNews(post(), app.store.revisions());
const out = () => app.releases.out.whole(id)!;
const write = (body: string, markdown: string) => {
  const doc = app.store.doc(body);
  app.store.write(body, texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)))!, 'owner');
};
const publish = () => app.releases.publish(id, 'owner');

test('a language that is kept back is nothing readers get, and nothing that holds up the rest', async () => {
  const agent = as();
  app.store.add('post', id, { ...NEW_POST, title: 'Ink', slug: 'ink', lang: 'en', langs: ['zh', 'ja'] });
  write(id, 'It dries slowly.');
  write(`${id}:zh`, '墨干得慢。');
  // It has no title yet, so nothing at all could go out.
  expect(await publish()).toMatchObject({ issues: [{ lang: 'zh', field: 'title' }] });
  expect((await agent('set_post', { post: id, lang: 'zh', keep_back: true })).translations_kept_back).toEqual(['zh']);
  app.store.set('post', id, { 'excerpt:zh': '还没写完' });
  expect(await publish()).toHaveProperty('release');
  expect(Object.keys(out().texts)).toEqual(['en']);
  expect(JSON.stringify(out())).not.toContain('还没写完');
  expect(news()).toBe(false);

  write(`${id}:zh`, '墨干得很慢。');
  app.store.set('post', id, { 'title:zh': '墨' });
  expect(news()).toBe(false);
  expect(out().titles).toEqual({ en: 'Ink' });
  expect((await agent('set_post', { post: id, lang: 'zh', keep_back: false })).translations_kept_back).toBeUndefined();
  expect(news()).toBe(true);
  await publish();
  expect(Object.keys(out().texts)).toEqual(['en', 'zh']);
  expect(news()).toBe(false);
});

test('one that is out already stays as readers have it, at the address the post has now', async () => {
  app.store.set('post', id, { keptBack: ['zh'] });
  expect(news()).toBe(false);
  write(`${id}:zh`, '全部重写，写到一半');
  app.store.set('post', id, { 'title:zh': '半个标题' });
  expect(news()).toBe(false);
  const old = out().texts.zh!;
  write(id, 'It dries very slowly.');
  app.store.set('post', id, { slug: 'slow-ink' });
  expect(news()).toBe(true);
  await publish();
  expect(out().texts.en!.markdown).toContain('very slowly');
  expect(out().texts.zh).toEqual({ ...old, url: old.url!.replace('/ink', '/slow-ink') });
  expect(out().titles).toEqual({ en: 'Ink', zh: '墨' });
  expect(news()).toBe(false);
  // More than once as well.
  write(id, 'It dries. Slowly.');
  await publish();
  expect(out().texts.zh!.markdown).toContain('墨干得很慢。');
  expect(news()).toBe(false);

  app.store.set('post', id, { keptBack: [] });
  expect(news()).toBe(true);
  await publish();
  expect(out().texts.zh).toMatchObject({ title: '半个标题' });
  expect(out().texts.zh!.markdown).toContain('写到一半');
});

test('one that is taken off the post goes, kept back or not, and after it was taken down there is nothing to keep', async () => {
  app.store.set('post', id, { keptBack: ['zh'], langs: ['ja'] });
  expect(news()).toBe(true);
  await publish();
  expect(Object.keys(out().texts)).toEqual(['en']);
  app.store.set('post', id, { langs: ['zh'], keptBack: [] });
  await publish();
  expect(Object.keys(out().texts)).toEqual(['en', 'zh']);
  app.store.set('post', id, { keptBack: ['zh'] });
  app.releases.unpublish(id, 'owner');
  await publish();
  expect(Object.keys(out().texts)).toEqual(['en']);
});

test('the original is never kept back', async () => {
  const agent = as();
  expect((await agent('set_post', { post: id, keep_back: true })).error).toContain('original');
  app.store.set('post', id, { keptBack: ['en'] });
  await publish();
  expect(Object.keys(out().texts)).toContain('en');
});

test('publishing says of a translation that its original has changed', async () => {
  const agent = as();
  const { id: other } = await agent('create_post', { title: 'Rain', lang: 'en', markdown: 'It rained.' });
  await agent('read_post', { post: other });
  await agent('edit_post', { post: other, lang: 'zh', markdown: '下雨了。' });
  await agent('set_post', { post: other, lang: 'zh', title: '雨' });
  const said = () => app.releases.check(app.store.get('post', other)!).filter(({ message }) => message.includes('original')).map(({ level, lang }) => ({ level, lang }));
  expect(said()).toEqual([]);
  write(other, 'It rained all day.');
  expect(said()).toEqual([{ level: 'warn', lang: 'zh' }]);
  app.store.set('post', other, { keptBack: ['zh'] });
  expect(said()).toEqual([]);
});
