// Two at one thing at once. Whatever they do, both of it is there afterwards,
// and nobody is told to try again.

import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-fights-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('../src/server/config.ts');
const { openDatabase, start, Folder } = await import('../src/server/machine.ts');
const { Sites } = await import('../src/server/sites.ts');
const { Texts } = await import('../src/server/text.ts');
const { hasNews } = await import('../src/shared/model.ts');

const port = 4797;
const home = `http://localhost:${port}`;
const config = configFrom({}, { PORT: String(port), ORIGIN: home, SITE_TOKEN: 'from-the-environment' });
const { app, server } = start(config, { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')), times: { every: 40, late: 400 } });
afterAll(() => { void server.stop(true); });
const { store } = app;
const sites = new Sites(store, config);

let known = 0;
const as = (name: string) => {
  const { key } = app.auth.addAgent(`${name} ${known += 1}`, 'publish')!;
  return async (tool: string, args: object = {}) => {
    const response = await fetch(`${home}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }) });
    const { result: { content: [{ text }], isError } } = await response.json() as any;
    return isError ? { error: text } : JSON.parse(text);
  };
};
/** What a browser sends that had `was` on the screen. */
const change = (model: string, record: string, was: object, set: object, at = new Date()) => {
  const done = store.apply({ id: crypto.randomUUID(), model, record, op: 'update', set, was, at: at.toISOString() } as any);
  return 'refused' in done ? done.refused : done.set as Record<string, any>;
};
const create = (model: string, record: string, set: object) => store.apply({ id: crypto.randomUUID(), model, record, op: 'create', set, at: new Date().toISOString() } as any);
const texts = new Texts([]);
const owner = (id: string, markdown: string) => {
  const doc = store.doc(id);
  store.write(id, texts.difference(doc, texts.fromMarkdown(markdown, texts.read(doc)))!, 'owner');
};
let made = 0;
const begin = async (call: ReturnType<typeof as>, set: object = {}) => String((await call('create_post', { title: `Post ${made += 1}`, slug: `post-${made}`, excerpt: 'About it.', ...set })).id);
const post = (id: string) => store.get('post', id)! as any;
const beside = (id: string) => store.list('remark').filter((remark) => remark.post === id && remark.wish && !remark.closed).map(({ by, wish }) => [by, wish!.field, wish!.words]).sort((a, b) => (a.join() < b.join() ? -1 : 1));

test('two browsers: tags, authors, languages and words of both', async () => {
  const id = await begin(as('Ada'));
  create('tag', 'tag-food', { name: 'Food', slug: 'food' });
  create('tag', 'tag-travel', { name: 'Travel', slug: 'travel' });
  change('post', id, { tags: [] }, { tags: ['tag-food'] });
  // What it came to goes back to whoever sent it.
  expect(change('post', id, { tags: [] }, { tags: ['tag-travel'] })).toMatchObject({ tags: ['tag-food', 'tag-travel'] });
  change('post', id, { tags: ['tag-food'] }, { tags: [] });
  expect(post(id).tags).toEqual(['tag-travel']);

  change('post', id, { title: post(id).title }, { title: 'How I cook noodles' });
  change('post', id, { title: 'How I cook noodles' }, { title: 'How I cook good noodles' });
  change('post', id, { title: 'How I cook noodles' }, { title: 'How I cook noodles at home' });
  expect(post(id).title).toBe('How I cook good noodles at home');
  expect(beside(id)).toEqual([]);

  const author = (name: string) => ({ id: `author-${name}`, name, url: '', avatar: '', bio: '' });
  change('settings', 'settings', { authors: [] }, { authors: [author('Ann')] });
  change('settings', 'settings', { authors: [] }, { authors: [author('Ben')] });
  change('settings', 'settings', { authors: [author('Ann')] }, { authors: [{ ...author('Ann'), url: 'https://ann.example' }] });
  change('settings', 'settings', { authors: [author('Ann')] }, { authors: [{ ...author('Ann'), bio: 'Cooks' }] });
  expect(store.settings.authors.map(({ name, url, bio }) => [name, url, bio])).toEqual([['Ann', 'https://ann.example', 'Cooks'], ['Ben', '', '']]);
  change('settings', 'settings', { languages: ['en'] }, { languages: ['en', 'zh'] });
  change('settings', 'settings', { languages: ['en'] }, { languages: ['en', 'fr'] });
  expect(store.settings.languages).toEqual(['en', 'zh', 'fr']);
});

test('the same words written over: the later stand, the others wait in the margin', async () => {
  const id = await begin(as('Ada'), { title: 'Soup' });
  change('post', id, { title: 'Soup' }, { title: 'Broth' });
  change('post', id, { title: 'Soup' }, { title: 'Stew' });
  expect(post(id).title).toBe('Stew');
  expect(beside(id)).toEqual([['owner', 'title', 'Broth']]);
  // Written offline an hour ago and only heard of now.
  change('post', id, { title: 'Soup' }, { title: 'Gruel' }, new Date(Date.now() - 3_600_000));
  expect(post(id).title).toBe('Stew');
  expect(beside(id)).toEqual([['owner', 'title', 'Broth'], ['owner', 'title', 'Gruel']]);
  // Whoever goes on typing says it all again, and the last of it is enough.
  change('post', id, { title: 'Soup' }, { title: 'Gruel, thin' }, new Date(Date.now() - 3_500_000));
  expect(beside(id)).toEqual([['owner', 'title', 'Broth'], ['owner', 'title', 'Gruel, thin']]);
  // A page from before this says nothing of what it had.
  store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'update', set: { title: 'Plain' }, at: new Date().toISOString() });
  expect(post(id).title).toBe('Plain');
});

test('an agent adds to what people did, and gives way where only one can stand', async () => {
  const ada = as('Ada');
  const id = await begin(ada, { title: 'Soup', tags: ['Food'] });
  const [food] = post(id).tags;
  await ada('read_post', { post: id });
  change('post', id, { tags: [food], title: 'Soup', visibility: 'public', slug: post(id).slug }, { tags: [food, 'tag-travel'], title: 'Broth', visibility: 'unlisted', slug: 'by-the-owner' });
  const said = await ada('set_post', { post: id, tags: ['Food', 'Night'], title: 'Stew', slug: 'by-ada', excerpt: 'Hot.' });
  expect(said).toMatchObject({ title: 'Broth', slug: 'by-the-owner', visibility: 'unlisted', tags: ['Food', 'Travel', 'Night'], note: expect.stringContaining('theirs stands: title, slug. Your title waits beside it') });
  expect(post(id).excerpt).toBe('Hot.');
  expect(beside(id)).toEqual([[expect.stringMatching(/^Ada/u), 'title', 'Stew']]);
  expect((await ada('list_comments', { post: id })).threads[0]).toMatchObject({ field: 'title', reads_now: 'Broth', suggests: 'Stew' });
  // It has seen now what stands there, so asked again it is meant.
  expect(await ada('set_post', { post: id, title: 'Stew' })).toMatchObject({ title: 'Stew' });

  // A list shows a title and no excerpt: of that it knows nothing new.
  await ada('read_post', { post: id });
  change('post', id, { excerpt: 'Hot.' }, { excerpt: 'Warm.' });
  await ada('list_posts');
  await ada('set_post', { post: id, excerpt: 'Cold.' });
  expect(post(id).excerpt).toBe('Warm.');
});

test('an agent knows of a record only what it was shown', async () => {
  const ada = as('Ada');
  const id = await begin(ada, { title: 'Soup', excerpt: 'Hot' });
  await ada('read_post', { post: id });
  change('post', id, { excerpt: 'Hot' }, { excerpt: 'Warm' });
  // Setting the one says nothing of the other.
  expect(await ada('set_post', { post: id, title: 'Stew' })).not.toHaveProperty('note');
  expect(await ada('set_post', { post: id, excerpt: 'Cold' })).toMatchObject({ note: expect.stringContaining('theirs stands: excerpt'), stands_now: { excerpt: 'Warm' } });
  // Now it was told, and means it.
  expect(await ada('set_post', { post: id, excerpt: 'Cold' })).not.toHaveProperty('stands_now');
  expect(post(id).excerpt).toBe('Cold');
  // What both made of it is said too.
  change('post', id, { excerpt: 'Cold' }, { excerpt: 'Cold soup' });
  expect(await ada('set_post', { post: id, excerpt: 'Very Cold' })).toMatchObject({ stands_now: { excerpt: 'Very Cold soup' } });
  expect(await ada('set_post', { post: id, excerpt: 'Very Cold soups' })).not.toHaveProperty('stands_now');

  // Reading one language shows nothing of the other.
  change('settings', 'settings', { languages: store.settings.languages }, { languages: ['en', 'zh', 'fr'] });
  change('post', id, { langs: [] }, { langs: ['zh'], 'title:zh': '汤' });
  await ada('read_post', { post: id, lang: 'zh' });
  change('post', id, { 'title:zh': '汤' }, { 'title:zh': '热汤' });
  await ada('read_post', { post: id });
  expect(await ada('set_post', { post: id, lang: 'zh', title: '冷面' })).toMatchObject({ stands_now: { title: '热汤' } });
  expect(await ada('read_post', { post: id, lang: 'zh' })).toMatchObject({ title: '热汤' });
  expect(await ada('set_post', { post: id, lang: 'zh', title: '冷面' })).not.toHaveProperty('stands_now');

  // The cover is among what it reads.
  change('post', id, {}, { shareImage: 'https://pictures.example/one.jpg', shareImageAlt: 'A pot' });
  expect(await ada('read_post', { post: id })).toMatchObject({ share_image: 'https://pictures.example/one.jpg', share_image_alt: 'A pot' });
  expect(await ada('set_post', { post: id, share_image_alt: 'A blue pot' })).not.toHaveProperty('stands_now');

  // Nor does a list that it is not in.
  change('post', id, {}, { visibility: 'unlisted' });
  await ada('list_posts', { query: 'nothing has these words' });
  expect(await ada('set_post', { post: id, visibility: 'public' })).toMatchObject({ visibility: 'unlisted', stands_now: { visibility: 'unlisted' } });
  await ada('list_posts');
  change('post', id, { title: 'Stew' }, { title: 'Ragout' });
  await ada('list_posts', { query: 'nothing has these words' });
  expect(await ada('set_post', { post: id, title: 'Goulash' })).toMatchObject({ title: 'Ragout' });
  await ada('list_posts');
  expect(await ada('set_post', { post: id, title: 'Goulash' })).toMatchObject({ title: 'Goulash' });

  // Somebody in the settings is a record of their own.
  const ann = { id: 'author-ann', name: 'Ann', url: '', avatar: '', bio: 'Cooks' };
  store.set('settings', 'settings', { authors: [ann] });
  await ada('get_settings');
  change('settings', 'settings', { authors: [ann] }, { authors: [{ ...ann, bio: 'Bakes' }] });
  expect(await ada('set_settings', { authors: [{ ...ann, bio: 'Fries', url: 'https://ann.example' }] })).toMatchObject({ note: expect.stringContaining('theirs stands: authors') });
  expect(store.settings.authors).toEqual([{ ...ann, bio: 'Bakes', url: 'https://ann.example' }]);
});

test('a text that nobody can tell any more is not taken for the one there now', async () => {
  const id = await begin(as('Ada'), { markdown: 'One.' });
  const seen = (rev: number) => ({ revisions: { [id]: rev } });
  const first = store.body(id).rev;
  let line = 'One.';
  const revs: number[] = [];
  for (let n = 0; n < 230; n += 1) { line += ` ${n}`; owner(id, line); revs.push(store.body(id).rev); }
  // Whoever is a little behind sends out what they had.
  expect(await app.releases.publish(id, 'owner', seen(revs.at(-40)!))).toHaveProperty('release');
  expect(app.releases.publishedAs(id)!.texts.en!.markdown).toBe('One.' + Array.from({ length: 191 }, (_, n) => ` ${n}`).join(''));
  expect(await app.releases.publish(id, 'owner', seen(first))).toEqual({ behind: true });
  expect(app.releases.publishedAs(id)!.texts.en!.markdown).toEndWith(' 190');
  expect(store.body(id).rev).toBe(revs.at(-1)!);
  expect(texts.toMarkdown(texts.read(store.doc(id)))).toBe(line);
});

test('a yes to words that waited puts them in, once', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const id = await begin(ada, { title: 'Soup' });
  change('post', id, { title: 'Soup' }, { title: 'Broth' });
  await ada('set_post', { post: id, title: 'Stew' });
  const [{ comment }] = (await ben('list_comments', { post: id })).threads;
  expect(await ben('answer_suggestion', { comment, take: true })).toEqual({ taken: true });
  expect(post(id).title).toBe('Stew');
  change('post', id, { title: 'Stew' }, { title: 'Stew at home' });
  expect(await ada('answer_suggestion', { comment, take: true })).toEqual({ taken: true });
  expect(await ada('answer_suggestion', { comment, take: false })).toEqual({ taken: true });
  expect(post(id).title).toBe('Stew at home');

  // The same with one in the text.
  const other = await begin(ada, { markdown: 'One.\n\nTwo.' });
  const { suggested: [one] } = await ada('suggest_edits', { post: other, edits: [{ find: 'One.', replace: 'First.' }] });
  await ada('answer_suggestion', { comment: one.comment, take: true });
  expect(await ben('answer_suggestion', { comment: one.comment, take: true })).toEqual({ taken: true });
  expect(texts.toMarkdown(texts.read(store.doc(other)))).toBe('First.\n\nTwo.');
});

test('a block that one renames and another draws anew is both', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const file = (label: string, css: string) => `---\nblock: eatery\nlabel: ${label}\nform: mark\nfields:\n  - { key: name, label: Name, type: text, required: true }\nexample: '[!eatery name="Ah Po"]'\n---\n<h3>{{name}}</h3>\n<style>h3{${css}}</style>`;
  await ada('save_block', { file: file('Restaurant', 'margin:0') });
  await ben('list_blocks', { block: 'eatery' });
  await ada('save_block', { file: file('Eatery', 'margin:0') });
  await ben('save_block', { file: file('Restaurant', 'margin:0;color:red') });
  const block = store.list('block').find(({ name }) => name === 'eatery')!;
  expect([block.label, block.css]).toEqual(['Eatery', expect.stringContaining('color:red')]);
  // Two that make one of the same name have one each.
  expect(create('block', 'block-two', { name: 'eatery', label: 'Mine' })).toMatchObject({ set: { name: 'eatery-2' } });
});

test('one address, one tag: the second gets a number, or the first', async () => {
  const ada = as('Ada');
  const [one, two] = [await begin(ada), await begin(ada)];
  change('post', one, {}, { slug: 'noodles' });
  expect(change('post', two, {}, { slug: 'noodles' })).toMatchObject({ slug: 'noodles-2' });
  expect(await ada('create_post', { title: 'Third', slug: 'noodles' })).toMatchObject({ slug: 'noodles-3' });

  // Two browsers made it, each with an id of its own.
  create('tag', 'tag-night-1', { name: 'Late night', slug: 'late-night' });
  expect(create('tag', 'tag-night-2', { name: 'late night ', slug: 'late-night' })).toMatchObject({ op: 'delete', record: 'tag-night-2' });
  change('post', one, { tags: [] }, { tags: ['tag-night-2'] });
  expect(post(one).tags).toEqual(['tag-night-1']);
  await ada('save_tag', { name: 'LATE NIGHT' });
  expect(store.list('tag').filter(({ name }) => name.toLowerCase().startsWith('late night'))).toHaveLength(1);
  // Those that wait for their name are not the same.
  create('tag', 'tag-blank-1', { name: 'New tag' });
  create('tag', 'tag-blank-2', { name: 'New tag' });
  expect(store.get('tag', 'tag-blank-2')).not.toBeNull();
});

test('taking back what an agent did leaves what came after it', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const id = await begin(ada, { tags: ['Food'], title: 'Noodles' });
  await ben('read_post', { post: id });
  await ben('set_post', { post: id, tags: ['Food', 'Ben'], title: 'Good noodles', visibility: 'unlisted' });
  const { tags } = post(id);
  change('post', id, { tags, title: 'Good noodles' }, { tags: [...tags, 'tag-travel'], title: 'Good noodles at home' });
  change('post', id, { visibility: 'unlisted' }, { visibility: 'public' });
  await ben('undo_changes', { post: id });
  const names = store.list('tag');
  expect(post(id).tags.map((tag: string) => names.find(({ id: other }) => other === tag)!.name)).toEqual(['Food', 'Travel']);
  expect(post(id)).toMatchObject({ title: 'Noodles at home', visibility: 'public', unread: null });
});

test('a new key leaves the old one be until the site has it', async () => {
  const read = async (key: string) => (await fetch(`${home}/api/site/posts`, { headers: { authorization: `Bearer ${key}` } })).status;
  const [first, second] = [sites.newKey('default'), sites.newKey('default')];
  // The site is told things under the key it has.
  expect(sites.key()).toBe('from-the-environment');
  expect(await read('from-the-environment')).toBe(200);
  expect(await read(first)).toBe(200);
  expect(sites.key()).toBe(first);
  expect(await read(second)).toBe(200);
  expect(sites.key()).toBe(second);
  // It may run in more than one place, so for a day both open.
  expect(await read(first)).toBe(200);
  const now = Date.now;
  Date.now = () => now() + 25 * 3_600_000;
  try {
    expect([await read(first), await read('from-the-environment'), await read(second)]).toEqual([401, 401, 200]);
  } finally { Date.now = now; }
  sites.dropKey('default');
  expect([await read(first), await read(second)]).toEqual([401, 401]);
});

test('what goes out is what whoever asked for it had before them', async () => {
  const [ada, ben] = [as('Ada'), as('Ben')];
  const out = (id: string) => app.releases.publishedAs(id)!;
  const id = await begin(ada, { title: 'Whole', markdown: 'A finished line.' });
  await ada('read_post', { post: id });
  owner(id, 'A finished line.\n\nA half fin');
  change('post', id, { title: 'Whole' }, { title: 'Whole and hal' });
  // One that has not read it is asked to, rather than sending half a sentence.
  expect(await ben('publish_post', { post: id })).toMatchObject({ published: false, message: expect.stringContaining('Read it') });
  expect(await ada('publish_post', { post: id })).toMatchObject({ published: true, not_in_it: expect.any(String) });
  expect(out(id)).toMatchObject({ slug: post(id).slug, texts: { en: { title: 'Whole', markdown: 'A finished line.' } } });
  // The rest is still to go out.
  expect(hasNews(post(id), store.revisions())).toBe(true);
  expect(post(id)).toMatchObject({ title: 'Whole and hal', status: 'published' });
  expect(post(id).live.fields.title).toBe('Whole');

  // A browser says how far it had come.
  const seen = { sync: store.last(), revisions: { [id]: store.body(id).rev } };
  owner(id, 'A finished line.\n\nA half finished o');
  change('post', id, { title: 'Whole and hal' }, { title: 'Whole and half' });
  await app.releases.publish(id, 'owner', seen);
  expect(out(id)).toMatchObject({ texts: { en: { title: 'Whole and hal', markdown: 'A finished line.\n\nA half fin' } } });
  expect(hasNews(post(id), store.revisions())).toBe(true);
  await app.releases.publish(id, 'owner', { sync: store.last(), revisions: { [id]: store.body(id).rev } });
  expect(out(id).texts.en!.markdown).toBe('A finished line.\n\nA half finished o');
  expect(hasNews(post(id), store.revisions())).toBe(false);
  // Nobody is at it any more, so it goes out as it stands.
  const quiet = await begin(ada, { markdown: 'One.' });
  expect(await ben('publish_post', { post: quiet })).toMatchObject({ published: false });
  const { busy } = store;
  store.busy = () => false;
  expect(await ben('publish_post', { post: quiet })).toMatchObject({ published: true });
  store.busy = busy;
});

test('a record can be told as it stood', async () => {
  const id = await begin(as('Ada'), { title: 'One' });
  const at = store.last();
  change('post', id, { title: 'One' }, { title: 'Two', 'title:zh': '二' });
  change('post', id, { title: 'Two' }, { title: 'Three', featured: true });
  expect(store.then('post', id, at)).toMatchObject({ title: 'One', 'title:zh': '', featured: false });
  expect(store.then('post', id, store.last())).toMatchObject({ title: 'Three', 'title:zh': '二', featured: true });
});

test('two tabs of one browser: a change that one sent while its writer went on with it in the other', async () => {
  const id = await begin(as('Ada'));
  create('tag', 'tag-soup', { name: 'Soup', slug: 'soup' });
  const sent = (part: string, was: object, set: object) => store.apply({ id: `one-change-of-mine-${id}${part}`, model: 'post', record: id, op: 'update', was, set, at: new Date().toISOString() } as any) as any;
  // Put on and taken off again before it was sent, but the other tab had sent the first half.
  sent('', { tags: [] }, { tags: ['tag-soup'] });
  sent('.2', { tags: [] }, { tags: [] });
  expect(post(id).tags).toEqual([]);
  // The first half once more, from a tab that is further behind.
  expect(sent('.1', { tags: [] }, { tags: ['tag-soup'] }).set.tags).toEqual([]);
  expect(post(id).tags).toEqual([]);

  // What others wrote in between stays.
  const title = post(id).title;
  change('post', id, { title }, { title: `${title} at home` });
  sent('.3', { title }, { title: `My ${title}` });
  sent('.4', { title }, { title: `My good ${title}` });
  expect(post(id).title).toBe(`My good ${title} at home`);
  sent('.5', { title }, { title });
  expect(post(id).title).toBe(`${title} at home`);
});
