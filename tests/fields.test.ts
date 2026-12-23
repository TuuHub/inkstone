// What a site asks of its posts besides: asked, checked, and told as what it is.

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

import { dataOf } from '../packages/astro/src/data.ts';
import type { Post as Told } from '../packages/reach.ts';
import { inkstone } from '../packages/site/src/index.ts';
import type { BlockField } from '#core/shared/blocks/define.ts';
import { asAnswer, fieldsFor, whyNotAnswer } from '#core/shared/fields.ts';
import { hasNews, MAIN, readFields, type Post } from '#core/shared/model.ts';
import { Exports } from '#core/server/export.ts';
import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { frontOf, frontTrouble, pagesOf, PROFILES } from '#core/server/pages.ts';

const folder = mkdtempSync(join(tmpdir(), 'inkstone-'));
writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
const origin = 'http://localhost:4786';
const { app, server } = start(readConfig({ PORT: '4786', ORIGIN: origin, SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(join(folder, 'media')) });
const { store, texts, releases } = app;
afterAll(() => void server.stop(true));

const FIELDS: BlockField[] = [
  { key: 'rating', label: 'Rating', type: 'number', min: 1, max: 5, required: true },
  { key: 'mood', label: 'Mood', type: 'choice', options: ['wet', 'dry'], start: 'wet' },
  { key: 'heard', label: '', type: 'list' },
  { key: 'seen', label: 'Seen', type: 'switch' },
  { key: 'place', label: 'Place', type: 'link' },
];
let made = 0;
const apply = (model: 'post' | 'space', record: string, set: Record<string, unknown>, op: 'create' | 'update' = 'update') => store.apply({ id: `change-${made += 1}`, model, record, op, set, at: new Date().toISOString() }, 'owner');
const post = () => store.get('post', 'post-rain')!;
apply('space', MAIN, { fields: FIELDS });
apply('post', 'post-rain', { title: 'Rain', slug: 'rain', lang: 'en', langs: ['zh'], 'title:zh': '雨' }, 'create');
for (const [body, words] of [['post-rain', 'It *rains*.'], ['post-rain:zh', '下雨了。']] as const) store.write(body, texts.difference(store.doc(body), texts.piece(words))!, 'owner');

test('a record takes an answer under a key, and nothing that only looks like one', () => {
  expect(readFields('post', { 'own:rating': '4' })).toEqual({ fields: { 'own:rating': '4' } });
  for (const bad of [{ own: '4' }, { 'own:': '4' }, { 'own:Rating': '4' }, { 'own:a:b': '4' }, { 'own:rating': 4 }]) expect(readFields('post', bad)).toHaveProperty('bad');
  expect(apply('space', MAIN, { fields: [{ key: 'a', label: '', type: 'colour' }] })).toHaveProperty('refused');
});

test('an answer is held against its field', () => {
  const [rating, mood, , , place] = FIELDS as [BlockField, BlockField, BlockField, BlockField, BlockField];
  expect(whyNotAnswer(rating, '4.5')).toBeNull();
  expect(whyNotAnswer(rating, '9')).toContain('Rating');
  expect(whyNotAnswer(rating, 'many')).toContain('many');
  expect(whyNotAnswer(rating, '')).toBeNull();
  expect(whyNotAnswer(mood, 'damp')).toContain('wet, dry');
  expect(whyNotAnswer(place, 'javascript:alert(1)')).not.toBeNull();
  // Quotes and brackets in an answer are the writer's own.
  expect(whyNotAnswer({ key: 'a', label: '', type: 'text' }, `"it's] [!so`)).toBeNull();
  expect([true, false, null, ['a', 'b'], 4].map(asAnswer)).toEqual(['on', 'off', '', 'a, b', '4']);
});

test('one that has to be there keeps a post in', async () => {
  expect(releases.check(post()).find(({ field }) => field === 'own:rating')).toMatchObject({ level: 'stop', message: 'Rating is empty' });
  expect(await releases.publish('post-rain', 'owner')).toHaveProperty('issues');
  apply('post', 'post-rain', { 'own:rating': '7' });
  expect(await releases.publish('post-rain', 'owner')).toHaveProperty('issues');
  apply('post', 'post-rain', { 'own:rating': '4', 'own:heard': 'thunder, 雨声、frogs' });
  expect(await releases.publish('post-rain', 'owner')).toHaveProperty('release');
});

test('a site is told each as what it is', async () => {
  const fields = { rating: 4, mood: 'wet', heard: ['thunder', '雨声', 'frogs'], seen: false };
  const ink = inkstone({ url: origin, key: 'secret' });
  expect((await ink.post('rain'))!.fields).toEqual(fields);
  expect((await ink.posts())[0]!.fields).toEqual(fields);
  const { posts } = await (await fetch(`${origin}/api/site/posts?brief`, { headers: { authorization: 'Bearer secret' } })).json() as { posts: Told[] };
  expect(posts[0]!.fields).toEqual(fields);
  expect(dataOf(posts[0]!, posts[0]!.texts.zh!, 'zh')).toMatchObject({ ...fields, title: '雨' });
  // A field called like something a theme knows does not take its place.
  expect(dataOf({ ...posts[0]!, fields: { title: 'No' } }, posts[0]!.texts.en!, 'en').title).toBe('Rain');
});

test('what was changed since is news, and a new field alone is not', () => {
  const news = () => hasNews(post(), store.revisions());
  expect(news()).toBeFalse();
  apply('space', MAIN, { fields: [...FIELDS, { key: 'later', label: 'Later', type: 'text' }] });
  expect(news()).toBeFalse();
  apply('post', 'post-rain', { 'own:rating': '5' });
  expect(news()).toBeTrue();
  apply('post', 'post-rain', { 'own:rating': '4' });
  expect(news()).toBeFalse();
  apply('space', MAIN, { fields: FIELDS });
});

test('a page of Markdown has them on top, where the template says or by their names', () => {
  const out = releases.publishedAs('rain')!;
  const front = (template: string) => {
    const [page] = pagesOf(out, { generator: 'hugo', place: PROFILES.hugo.place, front: template }, 'en', ({ html }) => ({ styles: {}, parts: [{ html, markdown: '', plain: '' }] }));
    return parse(page!.text.split('---\n')[1]!) as Record<string, unknown>;
  };
  expect(front(PROFILES.hugo.front)).toMatchObject({ title: 'Rain', rating: 4, mood: 'wet', heard: ['thunder', '雨声', 'frogs'], seen: false });
  const placed = front('title: {title}\nmood: calm\nparams: { stars: {fields.rating}, note: "{fields.rating} of 5", none: {fields.gone} }\n');
  expect(placed).toEqual({ title: 'Rain', mood: 'calm', params: { stars: 4, note: '4 of 5' }, heard: ['thunder', '雨声', 'frogs'], seen: false });
  expect(frontTrouble('a: {fields.rating}\nb: "{fields.x} y"')).toBeNull();
  expect(frontTrouble('a: {rating}')).toEqual({ blank: 'rating' });
  expect(frontOf('title: x\n', {} as never)).toBe('---\ntitle: x\n---\n');
});

test('a space of before there were any asks for nothing', () => {
  expect(fieldsFor(post(), [])).toEqual({});
  const exports = new Exports(store, texts, app.config, app.files);
  expect(exports.markdown(post(), 'en')).toContain('fields: {"rating":4,');
  expect(exports.markdown(post(), 'zh')).not.toContain('fields:');
});

test('an agent reads them, answers them and makes new ones', async () => {
  const { key } = app.auth.addAgent('Quill', 'publish')!;
  const call = async (name: string, args: object) => {
    const answer = await (await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json() as { result: { content: { text: string }[]; isError?: boolean } };
    const { text } = answer.result.content[0]!;
    return answer.result.isError ? text : JSON.parse(text) as Record<string, unknown>;
  };
  expect(await call('read_post', { post: 'rain' })).toMatchObject({ fields: { rating: 4 } });
  expect(await call('set_post', { post: 'rain', fields: { rating: 5, seen: true, heard: ['drops'] } })).toMatchObject({ fields: { rating: 5, seen: true, heard: ['drops'] } });
  expect((post() as Post)['own:heard']).toBe('drops');
  expect(await call('set_post', { post: 'rain', fields: { rating: 9 } })).toContain('from 1 to 5');
  expect(await call('set_post', { post: 'rain', fields: { stars: 5 } })).toContain('rating (Rating, number from 1 to 5, required)');
  expect(await call('create_post', { title: 'Snow', fields: { rating: 2 } })).toMatchObject({ fields: { rating: 2 } });
  expect(await call('save_space', { space: MAIN, fields: [{ key: 'Bad Key', label: '', type: 'text' }] })).toContain('Bad Key');
  expect(await call('save_space', { space: MAIN, fields: [...FIELDS, { key: 'author-note', label: 'Note', type: 'long' }] })).toMatchObject({ fields: [{ key: 'rating' }, {}, {}, {}, {}, { key: 'author-note' }] });
});
