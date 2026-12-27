// What is below a paywall is for those who may read it. By every way out of here
// a site has to ask for it by name, and nobody else gets a word of it.

import { afterAll, expect, test } from 'bun:test';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { unzip } from '#import/zip.ts';

import type { Shelf } from '#core/server/blocks.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-paywall-'));
process.env.DATA_DIR ??= folder;
const dist = join(folder, 'dist');
mkdirSync(dist);
copyFileSync(join(import.meta.dir, '../index.html'), join(dist, 'index.html'));

const { configFrom } = await import('#core/server/config.ts');
const { openDatabase, start, Folder } = await import('#core/server/machine.ts');
const { pagesOf, PROFILES } = await import('#core/server/pages.ts');
const { bodyId, langField, NEW_POST } = await import('#core/shared/model.ts');

const port = 4709;
const origin = `http://localhost:${port}`;
const { app, server } = start(configFrom({}, { PORT: String(port), ORIGIN: origin, SITE_TOKEN: 'site' }), { db: openDatabase(':memory:'), dist, ground: new Folder(join(folder, 'media')) });
afterAll(() => { app.close(); void server.stop(true); });
const cookie = (await fetch(`${origin}/api/login/link`, { method: 'POST', headers: { origin }, body: JSON.stringify({ code: new URL(app.auth.makeLink()).hash.slice(1) }) })).headers.get('set-cookie')!.split(';')[0]!;

const SIGN = '<!--members-only-->';
/** In every place below the line that something is made of by itself. */
const SECRET = /cellar|cellarage|hidden\.png/iu;
const TEXT = `It rained[^1].

## On the roof

A drop.

${SIGN}

## In the cellar

The cellar[^2] was dry.

![A cellar](https://example.com/hidden.png "Cellar")

> [!poem] Cellar
> Down the cellar stairs

[^1]: All day.

[^2]: Cellarage.`;

const post = (id: string, fields: object, texts: Record<string, string>) => {
  app.store.add('post', id, { ...NEW_POST, slug: id.slice(5), lang: 'en', langs: Object.keys(texts).filter((lang) => lang !== 'en'), ...fields });
  for (const [lang, text] of Object.entries(texts)) write(id, lang, text);
};
function write(id: string, lang: string, text: string) {
  const body = bodyId({ id, lang: 'en' }, lang);
  const doc = app.store.doc(body);
  app.store.write(body, app.texts.difference(doc, app.texts.fromMarkdown(text, app.texts.read(doc)))!, 'owner');
}
const ask = async (path: string, headers: Record<string, string> = { authorization: 'Bearer site' }) => { const answer = await fetch(`${origin}${path}`, { headers }); expect(answer.status).toBe(200); return await answer.text(); };

post('post-rain', { title: 'Rain' }, { en: TEXT });
post('post-whole', { title: 'Whole', paywall: 'members' }, { en: `${SIGN}\n\nThe cellar.` });
post('post-dry', { title: 'Dry' }, { en: 'Nothing fell.' });
for (const id of ['post-rain', 'post-whole', 'post-dry']) expect(await app.releases.publish(id, 'owner')).toHaveProperty('release');

test('a site gets the beginning and is told who may read on', async () => {
  for (const way of ['', '?parts', '?clean', '?plain', '?draws=*', '?parts&clean&draws=cards', '?brief']) {
    const said = await ask(`/api/site/posts${way}`);
    expect(said).not.toMatch(SECRET);
    const { posts } = JSON.parse(said) as { posts: { slug: string; access: string }[] };
    expect(Object.fromEntries(posts.map(({ slug, access }) => [slug, access]))).toEqual({ rain: 'paid', whole: 'members', dry: 'public' });
    if (way !== '?brief') expect(await ask(`/api/site/posts/rain${way}`)).not.toMatch(SECRET);
  }
  const { post: { texts: { en } } } = JSON.parse(await ask('/api/site/posts/rain')) as { post: { texts: Record<string, { html: string; headings: { id: string }[]; paid?: object }> } };
  expect(en!.html).toContain('A drop.');
  // The note it speaks of comes along, and no other.
  expect(en!.html).toContain('All day.');
  expect(en!.headings.map(({ id }) => id)).toEqual(['on-the-roof']);
  expect(en).not.toHaveProperty('paid');
});

test('all of it comes beside the beginning, once a site asks for that', async () => {
  for (const path of ['/api/site/posts/rain?paid&clean&parts', '/api/site/posts?paid&clean&parts']) {
    const said = JSON.parse(await ask(path)) as { post?: any; posts?: any[] };
    const { en } = (said.post ?? said.posts!.find(({ slug }) => slug === 'rain')).texts;
    expect(JSON.stringify({ ...en, paid: undefined })).not.toMatch(SECRET);
    expect(en.paid.html).toContain('Cellarage.');
    expect(en.paid.html).toContain('<p>It rained');
    expect(en.paid.markdown).toContain(SIGN);
    expect(en.paid.clean).toContain('The cellar');
    expect(en.paid.headings.map(({ id }: { id: string }) => id)).toEqual(['on-the-roof', 'in-the-cellar']);
    expect(en.paid.parts.length).toBeGreaterThan(en.parts.length);
  }
  const free = JSON.parse(await ask('/api/site/posts/dry?paid')) as { post: { texts: { en: object } } };
  expect(free.post.texts.en).not.toHaveProperty('paid');
});

test('nobody who comes by gets more than the beginning', async () => {
  for (const path of ['/read', '/read/rain', '/read/rain.md', '/read/whole', '/read/whole.md', '/read/feed.xml', '/read/sitemap.xml', '/read/llms.txt', '/llms.txt']) expect(await ask(path, {})).not.toMatch(SECRET);
  const page = await ask('/read/rain', {});
  expect(page).toContain('<p class="paywall">The rest is for paying readers</p>');
  const said = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/su)![1]!) as object;
  expect(said).toMatchObject({ isAccessibleForFree: false, hasPart: { '@type': 'WebPageElement', isAccessibleForFree: false, cssSelector: '.paywall' } });
  expect(await ask('/read/rain.md', {})).toContain('- Access: This is the beginning. The rest is for paying readers');
  expect(await ask('/read/dry', {})).not.toMatch(/isAccessibleForFree|class="paywall"/u);
});

test('neither does a repository, or whoever is told of a post', () => {
  const out = app.releases.out.whole('post-rain')!;
  const { shelf } = app.releases as unknown as { shelf: Shelf };
  for (const generator of Object.keys(PROFILES) as (keyof typeof PROFILES)[]) {
    const [page] = pagesOf(out, { generator, place: PROFILES[generator].place, front: 'title: {title}\nabout: {description}\naccess: {access}\n' }, 'en', (text) => shelf.whole(text));
    expect(page!.text).toContain('access: paid');
    expect(page!.text).not.toMatch(SECRET);
  }
  const { paid, ...told } = out.texts.en!;
  expect(JSON.stringify({ ...out, texts: told })).not.toMatch(SECRET);
  expect(paid!.html).toMatch(SECRET);
});

test('those who write see all of it, in a draft and in a file', async () => {
  const { drafts } = app;
  expect(await ask(new URL(drafts.open('post-rain', 'en')!).pathname, { cookie })).toMatch(SECRET);
  const file = await ask('/api/export/post-rain', { cookie });
  expect(file).toContain(SIGN);
  expect(file).toContain('access: "paid"');
  expect(await ask('/api/export/post-dry', { cookie })).not.toContain('access:');
  // On paper nothing stands where the line is.
  const sheet = await ask('/api/export/post-rain?as=typst', { cookie });
  expect(sheet).toContain('The cellar');
  expect(sheet).not.toContain('members-only');
  const word = await fetch(`${origin}/api/export/post-rain?as=word`, { headers: { cookie } });
  expect(word.status).toBe(200);
  const inside = await (await unzip(await word.blob())).get('word/document.xml')!.text();
  expect(inside).toContain('The cellar');
  expect(inside).not.toContain('members-only');
});

test('a language without the line holds the post back', async () => {
  post('post-two', { title: 'Two', [langField({ lang: 'en' }, 'title', 'fr')]: 'Deux' }, { en: TEXT, fr: 'La cave.' });
  const stops = async () => app.releases.check(app.store.get('post', 'post-two')!).filter(({ level }) => level === 'stop').map(({ lang }) => lang);
  expect(await stops()).toEqual(['fr']);
  expect(await app.releases.publish('post-two', 'owner')).not.toHaveProperty('release');
  write('post-two', 'fr', `Il pleut.\n\n${SIGN}\n\nLa cave.`);
  expect(await stops()).toEqual([]);
  // One that stays here lets nothing out.
  write('post-two', 'fr', 'La cave.');
  app.store.set('post', 'post-two', { keptBack: ['fr'] });
  expect(await stops()).toEqual([]);
});

test('without the line it is for everybody again', async () => {
  write('post-whole', 'en', 'The attic.');
  expect(await app.releases.publish('post-whole', 'owner')).toHaveProperty('release');
  const { post: { access, texts } } = JSON.parse(await ask('/api/site/posts/whole?paid')) as { post: { access: string; texts: { en: object } } };
  expect(access).toBe('public');
  expect(texts.en).not.toHaveProperty('paid');
});
