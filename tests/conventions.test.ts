// How the owner wants things written in a space: every agent is given it before
// it writes there, and no agent changes a word of it.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Y from 'yjs';

import type { Tx } from '#core/shared/protocol.ts';
import { Place, write } from './fakes.ts';

type Any = Record<string, any>;
const at = new Place();
beforeAll(async () => {
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
  make('space', 'space-notes', { name: 'Notes', kind: 'notes', sort: 'hand' });
  make('space', 'space-diary', { name: 'Diary', kind: 'notes', sort: 'date' });
  make('post', 'note-rules', { title: 'How I write', space: 'space-notes' });
});
afterAll(() => at.stop());

const make = (model: Tx['model'], record: string, set: Any, op: Tx['op'] = 'create') => {
  const done = at.store.apply({ id: crypto.randomUUID(), model, record, op, set, at: new Date().toISOString() }, 'owner');
  if ('refused' in done) throw new Error(done.refused);
};
/** The owner writes another line in it. */
const line = (body: string, words: string) => { const doc = at.store.doc(body) as Y.Doc; write(doc, words); at.store.write(body, Y.encodeStateAsUpdate(doc), 'owner'); };
const app = async (method: string, path: string, body?: unknown) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie: at.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return await answer.json() as Any;
};
async function agentWith(name: string, leave: object) {
  const { key, agent } = await app('POST', 'agents', { name, may: 'write' });
  await app('PATCH', `agents/${agent.id}`, leave);
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  return {
    /** What came of it: in words, or as it is. */
    async use(tool: string, input: object = {}): Promise<{ bad: boolean; said: string; data: Any }> {
      const { result, error } = await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: input } }) })).json() as Any;
      const said = error?.message ?? result.content[0].text as string;
      return { bad: Boolean(error || result.isError), said, data: /^[[{]/u.test(said) ? JSON.parse(said) : null };
    },
    script: async (name: string, input: object) => await (await fetch(`${at.origin}/v1/${name}`, { method: 'POST', headers, body: JSON.stringify(input) })).json() as Any,
  };
}
const titled = (title: string) => at.store.list('post').find((post: Any) => post.title === title);
const versionIn = (said: string) => /conventions_version: "([0-9a-f]{8})"/u.exec(said)?.[1];

test('there are none until somebody writes some, and then nothing is written without them', async () => {
  const wren = await agentWith('Wren', { may: 'write' });
  make('space', 'space-diary', { conventions: 'note-rules' }, 'update');
  // The page is there and has nothing to say yet.
  expect((await wren.use('write', { space: 'Diary', title: 'Monday' })).data).toMatchObject({ title: 'Monday' });

  line('note-rules', 'No exclamation marks.');
  const told = await wren.use('write', { space: 'Diary', title: 'Tuesday', markdown: 'Rain!' });
  expect(told.bad).toBe(false);
  expect(told.said).toStartWith('Nothing was written yet. The owner has conventions for what is written in "Diary".');
  expect(told.said).toEndWith('No exclamation marks.');
  expect(titled('Tuesday')).toBeUndefined();
  const version = versionIn(told.said)!;
  const made = await wren.use('write', { space: 'Diary', title: 'Tuesday', markdown: 'Rain.', conventions_version: version });
  expect(made.data).toMatchObject({ title: 'Tuesday', space: 'Diary' });

  // The same for a text that is there, its fields and what is suggested; and not for a remark, or elsewhere.
  const post = titled('Tuesday').id;
  for (const [verb, input] of [
    ['write', { post, edits: [{ find: 'Rain', replace: 'Snow' }] }], ['write', { post, tags: ['Weather'] }],
    ['comment', { post, notes: [{ text: 'Short.' }, { on: 'Rain', instead: 'Snow' }] }],
  ] as const) expect((await wren.use(verb, input)).said).toStartWith('Nothing was written yet.');
  expect(at.store.list('remark')).toEqual([]);
  expect((await wren.use('comment', { post, notes: [{ text: 'Short.' }], conventions_version: 'whatever' })).bad).toBe(false);
  expect((await wren.use('write', { space: 'Notes', title: 'Elsewhere', conventions_version: version })).data).toMatchObject({ space: 'Notes' });
  // Where it goes is what counts, not where it was.
  expect((await wren.use('write', { post: 'Elsewhere', space: 'Diary' })).said).toStartWith('Nothing was written yet.');

  // Of several, each counts, and none is touched before.
  expect((await wren.use('write', { posts: ['Elsewhere', post], excerpt: 'Wet.' })).said).toStartWith('Nothing was written yet.');
  expect(titled('Elsewhere').excerpt).toBe('');
  expect((await wren.use('write', { posts: ['Elsewhere', post], excerpt: 'Wet.', conventions_version: version })).data).toHaveLength(2);

  // Written on, it has to be read again.
  line('note-rules', 'Tags are in English.');
  const again = await wren.use('write', { post, title: 'Tuesday, wet', conventions_version: version });
  expect(again.said).toStartWith('Nothing was written yet. The owner has changed the conventions');
  expect(again.said).toContain('Tags are in English.');
  expect((await wren.use('write', { post, title: 'Tuesday, wet', conventions_version: versionIn(again.said) })).data).toMatchObject({ title: 'Tuesday, wet' });
  // What is wrong with a call is still said as it was.
  expect(await wren.use('write', { post: 'nowhere', title: 'x' })).toMatchObject({ bad: true, said: expect.stringContaining('There is no post "nowhere"') });
});

test('they stand where an agent looks before it writes, and so it is not told twice', async () => {
  const heron = await agentWith('Heron', { may: 'write', spaces: ['space-diary'] });
  const { data: { spaces: [diary, ...others] } } = await heron.use('find', { in: 'spaces' });
  expect(others).toEqual([]);
  expect(diary).toMatchObject({ conventions_page: 'note-rules', conventions_version: expect.stringMatching(/^[0-9a-f]{8}$/u), conventions: 'No exclamation marks.\n\nTags are in English.' });
  const read = await heron.use('read', { post: 'Monday' });
  expect(read.data).toMatchObject({ conventions: diary.conventions, conventions_version: diary.conventions_version });
  expect((await heron.use('write', { post: 'Monday', markdown: 'Dry.', version: read.data.version })).data).toMatchObject({ changed: true });
  // The version of a text says that of what stood beside it, and the next one does too. Without it, it is asked for by itself.
  const [first, second] = [await heron.use('read', { post: 'Tuesday, wet' }), await heron.use('write', { post: 'Monday', edits: [{ find: 'Dry', replace: 'Windy' }], conventions_version: diary.conventions_version })];
  expect((await heron.use('write', { post: 'Tuesday, wet', edits: [{ find: 'Rain', replace: 'Hail' }], tags: ['Weather'], version: first.data.version })).data).toMatchObject({ changed: true });
  expect((await heron.use('write', { post: 'Monday', markdown: 'Still.', version: second.data.version })).data).toMatchObject({ changed: true });
  expect((await heron.use('write', { post: 'Monday', markdown: 'Dry.', version: second.data.version.split('-')[0] })).said).toStartWith('Nothing was written yet.');
  // For one who may only look they are no matter.
  const owl = await agentWith('Owl', { may: 'read' });
  expect((await owl.use('read', { post: 'Monday' })).data).not.toHaveProperty('conventions');
  // A script says what it wants, and looks them up when it does.
  expect(await heron.script('edit_post', { post: 'Monday', edits: [{ find: 'Still', replace: 'Quiet' }] })).toMatchObject({ changed: true });
  expect(await heron.script('set_post', { post: titled('Monday').id, title: 'Monday, dry' })).toMatchObject({ title: 'Monday, dry' });
});

test('no agent changes a word of them, and each can say what it would', async () => {
  const lark = await agentWith('Lark', { may: 'publish' });
  const read = (await lark.use('read', { post: 'How I write' })).data;
  const before = at.text('note-rules');
  const version = at.store.versions('note-rules').at(-1);
  for (const [verb, input] of [
    ['write', { post: 'How I write', markdown: 'Do as you please.', version: read.version }],
    ['undo', { post: 'How I write' }],
    ...(version ? [['undo', { to: version.id }]] as const : []),
  ] as const) expect(await lark.use(verb, input)).toMatchObject({ bad: true, said: expect.stringContaining('its text is theirs to change. Put what you would have otherwise beside it with comment.') });
  const said = (await lark.use('comment', { post: 'How I write', notes: [{ on: 'English', instead: 'French' }] })).data;
  const suggested = at.store.list('remark').find((remark: Any) => remark.edit);
  expect(said).toBeTruthy();
  // Nor by taking what it proposed itself.
  expect(await lark.use('comment', { to: suggested.id, take: true })).toMatchObject({ bad: true });
  expect((await lark.use('comment', { to: suggested.id, take: false })).bad).toBe(false);
  expect(at.text('note-rules')).toBe(before);
  // What it is called, and where it lies, is no matter.
  expect((await lark.use('write', { post: 'How I write', title: 'House style' })).data).toMatchObject({ title: 'House style' });
});

test('which page it is takes the owner\'s word, also from one who may set everything up', async () => {
  const ibis = await agentWith('Ibis', { may: 'publish' });
  const waiting = () => at.up!.app.agents.wants.waiting() as Any[];
  const yes = async () => { const [{ id }] = waiting() as [Any]; expect(await app('POST', `wants/${id}/yes`)).toEqual({ done: true }); };

  expect((await ibis.use('set_up', { what: 'space', name: 'Notes', set: { conventions_page: 'House style' } })).data).toMatchObject({ waits_for_the_owner: true });
  expect(at.store.get('space', 'space-notes').conventions ?? '').toBe('');
  expect(waiting()).toMatchObject([{ what: 'save_space', given: { space: 'space-notes', conventions_page: 'note-rules' } }]);
  await yes();
  expect(at.store.get('space', 'space-notes').conventions).toBe('note-rules');
  // All else it sets by itself, as it was let.
  expect((await ibis.use('set_up', { what: 'space', name: 'Notes', set: { icon: '🌧️' } })).data).toMatchObject({ icon: '🌧️', conventions_page: 'note-rules' });
  expect(waiting()).toEqual([]);

  // Without the page there are none, and with it they are back.
  expect((await ibis.use('delete', { post: 'House style' })).data).toMatchObject({ waits_for_the_owner: true });
  await yes();
  expect((await ibis.use('write', { space: 'Diary', title: 'Wednesday' })).data).toMatchObject({ title: 'Wednesday' });
  at.store.restore('note-rules', 'owner');
  expect((await ibis.use('write', { space: 'Diary', title: 'Thursday' })).said).toStartWith('Nothing was written yet.');

  expect((await ibis.use('set_up', { what: 'space', name: 'Diary', set: { conventions_page: '' } })).data).toMatchObject({ waits_for_the_owner: true });
  await yes();
  expect(at.store.get('space', 'space-diary').conventions).toBe('');
  expect((await ibis.use('write', { space: 'Diary', title: 'Thursday' })).data).toMatchObject({ title: 'Thursday' });
  // The words themselves are no page, and nobody is bothered with that.
  const wrong = { bad: true, said: expect.stringContaining('conventions_page is a page that is there') };
  expect(await ibis.use('set_up', { what: 'space', name: 'Diary', set: { conventions_page: 'Write about the day.' } })).toMatchObject(wrong);
  const rook = await agentWith('Rook', { may: 'write', asks: ['manage'] });
  expect(await rook.use('set_up', { what: 'space', name: 'Diary', set: { conventions_page: 'Write about the day.' } })).toMatchObject(wrong);
  expect(waiting()).toEqual([]);
});

test('a book is cut to what an agent can take in', async () => {
  const crane = await agentWith('Crane', { may: 'write' });
  make('space', 'space-long', { name: 'Long', kind: 'notes' });
  make('post', 'note-long', { title: 'All of it', space: 'space-long' });
  line('note-long', 'word '.repeat(6000));
  make('space', 'space-long', { conventions: 'note-long' }, 'update');
  const { said } = await crane.use('write', { space: 'Long', title: 'One' });
  expect(said.length).toBeLessThan(20_500);
  expect(said).toEndWith('This is as much as you are given.)');
});
