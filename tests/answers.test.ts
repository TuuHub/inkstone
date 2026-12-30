// What operations answer is told in the OpenAPI document and in the types of
// @tuuhub/inkstone/client, both written from the code by packages/client/make.ts.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { asText, FILES, readAnswers, writeTypes } from '../packages/client/make.ts';
import { inkstone, InkstoneError, type Operations } from '../packages/client/src/index.ts';
import ANSWERS from '#core/server/answers.json';
import { Place } from './fakes.ts';
import { misfits } from './fits.ts';

const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start({ copies: true }); });
afterAll(() => at.stop());

const app = async (method: string, path: string, body?: unknown) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie: at.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return await answer.json() as Record<string, any>;
};

test('both are as the code has it: `bun run operations` writes them', async () => {
  const answers = await readAnswers();
  expect(asText(answers) === readFileSync(FILES.answers, 'utf8')).toBe(true);
  expect(await writeTypes(answers) === readFileSync(FILES.types, 'utf8')).toBe(true);
}, 20_000);

// Held by the types (`bun run check`): a script names things on a board as an agent does.
export const onABoard: Parameters<Operations['edit_board']>[0] = { post: 'p', board: { id: 'plan', items: [{ id: 'a', text: 'Draft' }], parts: {} } };

test('a post from its beginning to its end, by a script, and each answer is what it is said to be', async () => {
  const { key } = await app('POST', 'agents', { name: 'Script', may: 'publish' });
  const wrong: string[] = [];
  const bare = inkstone({ url: at.origin, key });
  const ink = new Proxy(bare, { get: (all, name: keyof Operations) => async (...given: [never, never]) => {
    const answer: unknown = await all[name](...given);
    wrong.push(...misfits(answer, (ANSWERS.answers as Record<string, object>)[name]!, ANSWERS.schemas as Record<string, object>, name));
    return answer;
  } });

  await ink.set_settings({ music: true, credits: true, comments: true });
  await ink.save_tag({ name: 'Rain', slug: 'rain' });
  await ink.save_space({ space: 'default', fields: [{ key: 'rating', label: 'Rating', type: 'number' }] });
  const { space } = await ink.save_space({ name: 'Drawer', kind: 'notes', sort: 'hand', steps: true });
  const { id: post, issues } = await ink.create_post({ title: 'First rain', markdown: 'It rained.', tags: ['Rain'], fields: { rating: 4 }, share_image: 'https://a.example/rain.png' });
  expect(issues.map(({ level }) => level)).toContain('stop');
  const note = await ink.create_post({ title: 'A note', space, markdown: 'Keep.' });
  await ink.create_post({ title: 'Under it', space, under: note.id });
  await ink.share_note({ post: note.id, open: true, code: true });
  await ink.set_post({ post, slug: 'first-rain', excerpt: 'It rained.' });
  // Its own site has one address for it. Only another one can have been first.
  await expect(bare.set_post({ post, canonical: `${at.origin}/first-rain` })).rejects.toThrow('on its own site');
  await ink.set_post({ post, canonical: 'https://other.example/rain' });
  const read = await ink.read_post({ post });
  expect(read.canonical).toBe('https://other.example/rain');
  expect(read.version).toBeString();
  await ink.edit_post({ post, edits: [{ find: 'It rained.', replace: 'It rained all day.' }] });
  const { suggested } = await ink.suggest_edits({ post, edits: [{ find: 'all day', replace: 'all night' }] });
  await ink.add_comment({ post, on: 'rained', text: 'Did it?' });
  const { threads } = await ink.list_comments();
  expect(threads).toHaveLength(2);
  await ink.answer_suggestion({ comment: suggested[0]!.comment, take: true });
  await ink.wait_for_comments({ seconds: 1 });
  await ink.name_version({ post, name: 'Before' });
  const { versions } = await ink.list_versions({ post });
  await ink.read_version({ version: versions[0]!.version });
  await ink.check_post({ post });
  await ink.release_status({ post });
  expect((await ink.publish_post({ post })).published).toBe(true);
  await ink.release_status({ post });
  await ink.preview_post({ post });
  await ink.export_post({ post });
  await ink.export_post({ post, as: 'word' });
  expect((await ink.list_posts({ status: 'published' })).posts.map(({ title }) => title)).toEqual(['First rain']);
  await ink.unpublish_post({ post });
  await ink.delete({ post });
  await ink.list_trash();
  await ink.restore_post({ post });
  for (const look of [ink.list_posts, ink.list_spaces, ink.list_tags, ink.list_blocks, ink.get_settings, ink.export_all, ink.read_speech, ink.connect_storage, ink.connect_site, ink.set_backups, ink.set_preferences, ink.how_to_make_a_block, ink.how_to_make_a_widget]) await look();
  expect(wrong).toEqual([]);

  const missing = await bare.read_post({ post: 'nobody' }).catch((error: InkstoneError) => error);
  expect([missing instanceof InkstoneError, (missing as InkstoneError).code]).toEqual([true, 'missing']);
});

test('what is asked for again with the same name is done once, and whoever only looks sees how it is now', async () => {
  const { key, agent: { id } } = await app('POST', 'agents', { name: 'Again', may: 'write' });
  const ink = inkstone({ url: at.origin, key });
  const one = await ink.create_post({ title: 'Once' }, { once: 'a' });
  expect((await ink.create_post({ title: 'Once' }, { once: 'a' })).id).toBe(one.id);
  const count = async () => (await ink.list_posts({ query: 'twice' }, { once: 'b' })).total;
  expect(await count()).toBe(0);
  await ink.create_post({ title: 'Twice' });
  expect(await count()).toBe(1);
  // Two posts. Nothing is kept of what was only looked at.
  expect(at.up!.app.store.db.query('SELECT key FROM once WHERE agent = ?').all(id)).toHaveLength(2);
});
