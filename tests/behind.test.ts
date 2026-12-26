// A translation knows what its original was, so whoever keeps it up knows when, and where, it has fallen behind.

import { afterAll, describe, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-behind-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { Texts } = await import('#core/server/text.ts');
const { behindOf, marksOf } = await import('#core/shared/behind.ts');
const { hasNews } = await import('#core/shared/model.ts');

const port = 4787;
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
const node = (markdown: string) => texts.fromMarkdown(markdown);
const owner = (id: string, markdown: string) => {
  const doc = app.store.doc(id);
  app.store.write(id, texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)))!, 'owner');
};
let made = 0;
const begin = async (call: ReturnType<typeof as>, markdown: string) => String((await call('create_post', { title: `Post ${made += 1}`, slug: `post-${made}`, lang: 'en', markdown })).id);
const post = (id: string) => app.store.get('post', id)!;

describe('what a translation was made from', () => {
  const marks = marksOf('Rain', node('One\n\nTwo\n\nThree'));
  const now = (title: string, markdown: string) => behindOf(marks, title, node(markdown));

  test('says nothing while the original is the same, or where it is not known', () => {
    expect(now('Rain', 'One\n\nTwo\n\nThree')).toBeNull();
    expect(now(' Rain ', 'One\n\nTwo\n\nThree')).toBeNull();
    expect(behindOf(undefined, 'Rain', node('One'))).toBeNull();
    expect(behindOf('', 'Rain', node('One'))).toBeNull();
  });
  test('tells which blocks changed, came, went and moved', () => {
    expect(now('Rain', 'One\n\nTwo and more\n\nThree')).toEqual({ title: false, changed: [1], gone: 1, moved: false });
    expect(now('Rain', 'Zero\n\nOne\n\nTwo\n\nThree')).toEqual({ title: false, changed: [0], gone: 0, moved: false });
    expect(now('Rain', 'One\n\nThree')).toEqual({ title: false, changed: [], gone: 1, moved: false });
    expect(now('Rain', 'Two\n\nOne\n\nThree')).toEqual({ title: false, changed: [], gone: 0, moved: true });
    expect(now('Snow', 'One\n\nTwo\n\nThree')).toEqual({ title: true, changed: [], gone: 0, moved: false });
  });
  test('counts a block as often as it is there', () => {
    const twice = marksOf('', node('Same\n\nSame'));
    expect(behindOf(twice, '', node('Same'))).toEqual({ title: false, changed: [], gone: 1, moved: false });
    expect(behindOf(twice, '', node('Same\n\nSame\n\nSame'))).toEqual({ title: false, changed: [2], gone: 0, moved: false });
  });
});

test('an agent hears that a translation is behind and where, and says when it has caught up', async () => {
  const call = as();
  const id = await begin(call, 'One\n\nTwo\n\nThree');
  await call('read_post', { post: id });
  await call('edit_post', { post: id, lang: 'zh', markdown: '一\n\n二\n\n三' });
  expect((await call('read_post', { post: id, lang: 'zh' })).behind).toBeUndefined();
  expect((await call('read_post', { post: id })).behind).toBeUndefined();

  owner(id, 'One\n\nTwo, but longer\n\nThree\n\nFour');
  const { behind } = await call('read_post', { post: id, lang: 'zh' });
  expect(behind.changed).toEqual(['Two, but longer', 'Four']);
  expect(behind.taken_out).toBe(1);
  expect((await call('list_posts')).posts.find((one: { id: string }) => one.id === id).translations_behind).toEqual(['zh']);

  // It has not looked at the original since, so what is new there is still to come.
  expect((await call('set_post', { post: id, lang: 'zh', caught_up: true })).translations_behind).toEqual(['zh']);
  // One that never did cannot tell at all.
  expect((await as()('set_post', { post: id, lang: 'zh', caught_up: true })).error).toContain('not read the original');
  await call('read_post', { post: id });
  // What it writes alone does not say that all is in it.
  const { version } = await call('read_post', { post: id, lang: 'zh' });
  expect((await call('edit_post', { post: id, lang: 'zh', version, edits: [{ find: '二', replace: '二，更长' }] })).note).toContain('caught_up');
  expect((await call('set_post', { post: id, lang: 'zh', caught_up: true })).translations_behind).toBeUndefined();
  expect((await call('read_post', { post: id, lang: 'zh' })).behind).toBeUndefined();
  expect((await call('set_post', { post: id, caught_up: true })).error).toContain('the original');
});

test('what the title was counts too', async () => {
  const call = as();
  const id = await begin(call, 'One');
  await call('read_post', { post: id });
  await call('edit_post', { post: id, lang: 'zh', markdown: '一' });
  await call('set_post', { post: id, title: 'Another name' });
  expect((await call('read_post', { post: id, lang: 'zh' })).behind).toMatchObject({ title: 'Another name', changed: [] });
});

test('one that read the original before it changed made its translation from that', async () => {
  const call = as();
  const id = await begin(call, 'One');
  await call('read_post', { post: id });
  owner(id, 'One and a half');
  await call('edit_post', { post: id, lang: 'zh', markdown: '一' });
  expect((await call('read_post', { post: id, lang: 'zh' })).behind).toMatchObject({ changed: ['One and a half'], taken_out: 1 });
});

test('taking back what an agent translated takes back what it was made from', async () => {
  const call = as('write');
  const id = await begin(call, 'One');
  await call('read_post', { post: id });
  await call('edit_post', { post: id, lang: 'zh', markdown: '一', why: 'Chinese' });
  expect(post(id)['madeFrom:zh']).toBeTruthy();
  expect(post(id).unread!.fields).not.toContain('madeFrom:zh');
  expect(post(id).unread!.jobs).toHaveLength(1);
  await call('undo_changes', { post: id });
  expect(post(id)['madeFrom:zh'] ?? '').toBe('');
  expect(post(id).unread).toBeNull();
});

test('readers are told nothing of it', async () => {
  const call = as();
  const id = await begin(call, 'One');
  await call('read_post', { post: id });
  await call('edit_post', { post: id, lang: 'zh', markdown: '一' });
  await call('set_post', { post: id, lang: 'zh', title: '一', excerpt: '一' });
  expect((await call('publish_post', { post: id })).published).toBe(true);
  const revisions = () => Object.fromEntries([id, `${id}:zh`].map((body) => [body, app.store.revOf(body)]));
  expect(hasNews(post(id), revisions())).toBe(false);
  app.store.set('post', id, { 'madeFrom:zh': 'abc' });
  expect(hasNews(post(id), revisions())).toBe(false);
});
