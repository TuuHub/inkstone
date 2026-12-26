// What is kept to be used again: templates that a post begins as, and snippets.
// They are texts like any other, but in no list of posts, and never go out.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { NEW_POST, type Post } from '#core/shared/model.ts';
import { isSetup } from '#typst/setup.ts';
import { answered, answersIn, begunAs, blanksFor, builtIns, calledIn, counted, filled, followed, rulesOf, turnedInto, withoutDays, type BuiltIn } from '#core/shared/templates.ts';
import { Place } from './fakes.ts';

type Any = Record<string, any>;
const at = new Place();
beforeAll(async () => {
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
});
afterAll(() => at.stop());

const post = (more: Partial<Post>): Post => ({ ...NEW_POST, id: 'one', ...more }) as Post;
const agent = () => at.up!.app.auth.addAgent(crypto.randomUUID(), 'publish').agent as Any;
/** An operation, as it is asked for over HTTP, and why it was not done. */
const ask = async (by: Any, name: string, input: Any): Promise<Any> => {
  const { result } = await at.up!.app.agents.answer({ method: 'tools/call', params: { name, arguments: input } }, by) as Any;
  const said = result.content[0].text as string;
  if (result.isError) throw new Error(said);
  return JSON.parse(said) as Any;
};

test('what is written in where it is used', () => {
  const now = new Date('2026-03-04T12:00:00Z');
  const blanks = blanksFor({ authors: [] }, { authors: [{ id: 'a', name: 'Ada', url: '', avatar: '', bio: '' }] }, 'en', 'UTC', now);
  expect(blanks).toEqual({ date: 'March 4, 2026', author: 'Ada' });
  const text = (said: string, ...marks: string[]) => ({ type: 'text', text: said, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
  const doc = { type: 'doc', content: [
    { type: 'paragraph', content: [text('{author}, {date}, {title}', 'bold')] },
    { type: 'paragraph', content: [text('{date}', 'code')] },
    { type: 'codeBlock', content: [text('{author}')] },
  ] };
  expect(filled(doc, blanks)).toEqual({ ...doc, content: [{ type: 'paragraph', content: [text('Ada, March 4, 2026, {title}', 'bold')] }, ...doc.content.slice(1)] });
  // Nobody to name leaves no piece of text without any.
  expect(filled({ type: 'paragraph', content: [text('{author}')] }, { ...blanks, author: '' })).toEqual({ type: 'paragraph', content: [] });
});

test('a post begins with what a template says, and not with what makes it that one', () => {
  const template = { ...post({}),
    keptAs: 'template', title: 'Week of {date}', 'title:zh': '{date}一周', excerpt: '', tags: ['t'], authors: ['a'], slug: 'week', space: 's', under: 'u',
    lang: 'en', langs: ['zh'], 'own:rain': 4, visibility: 'unlisted',
  } as unknown as Post;
  const say = (text: string, lang: string) => text.replace('{date}', lang);
  expect(begunAs(template, true, say)).toEqual({ title: 'Week of en', 'title:zh': 'zh一周', tags: ['t'], 'own:rain': 4, visibility: 'unlisted' } as Partial<Record<string, unknown>> as Partial<Post>);
  expect(begunAs({ ...template, sheet: { header: '{author}' } }, true, say).sheet).toEqual({ header: '{author}' });
  expect(begunAs(template, false)).not.toHaveProperty('own:rain');
});

test('those that are there from the start fit into a text', () => {
  const { schema } = at.up!.app.texts;
  for (const lang of ['en', 'zh', 'zh-Hant', 'de']) for (const { content, sheet } of builtIns(lang)) {
    schema.nodeFromJSON({ type: 'doc', content }).check();
    expect(isSetup(sheet ?? null)).toBe(true);
  }
  expect(builtIns('zh').map(({ title }) => title)).toEqual(['作业 {n}', '实验报告', '会议记录']);
});

const change = (record: string, op: string, set: Any) => at.store.apply({ id: crypto.randomUUID(), model: 'post', record, op, set, at: new Date().toISOString() });
const BLANKS = { date: 'March 4, 2026', author: 'Ada' };

test('the next in a row has the next number', () => {
  expect(counted('Homework {n}', [])).toBe('Homework 1');
  expect(counted('Homework {n}', ['Homework 2', 'Homework 10', 'Homework', 'Homework 3b', 'My Homework 40'])).toBe('Homework 11');
  expect(counted('第{n}周', ['第3周', '第4周总结'])).toBe('第4周');
  expect(counted('Field note', ['Field note'])).toBe('Field note');
  expect(['Homework {n}', 'Field note, {date}', '{date}', 'Plain '].map(calledIn)).toEqual(['Homework', 'Field note', '{date}', 'Plain']);
});

test('what was answered once is not asked again, but for a day', () => {
  const facts = (...all: [string, string][]) => all.map(([name, value]) => ({ name, value }));
  const asked = facts(['Course', ''], ['Name', '{author}'], ['Student number', ''], ['Due', ''], ['Date', '{date}'], ['', 'x']);
  const last = facts(['course', 'Physics'], ['Due', '14 March'], ['Date', '1 May 2025'], ['Student number', ''], ['Student number', '123']);
  expect(answered(asked, last, BLANKS)).toEqual(facts(['Course', 'Physics'], ['Name', 'Ada'], ['Student number', '123'], ['Due', ''], ['Date', 'March 4, 2026']));
  expect(withoutDays(last).map(({ value }) => value)).toEqual(['Physics', '', '', '', '123']);

  const posts = [
    post({ id: 'a', createdAt: '2026-01-01', follows: 'homework', facts: facts(['Course', 'Maths']) }),
    post({ id: 'b', createdAt: '2026-02-01', follows: 'report', facts: facts(['Course', 'Physics']) }),
    post({ id: 'c', createdAt: '2026-03-01', keptAs: 'template', facts: facts(['Course', 'none']) }),
  ];
  // First by those of the same kind, then by whichever is last.
  expect(answersIn(posts, 'homework').map(({ value }) => value)).toEqual(['Maths', 'Physics', 'Maths']);
  expect(answersIn(posts, 'meeting', 'b').map(({ value }) => value)).toEqual(['Maths']);

  const [homework, report] = builtIns('en') as [BuiltIn, BuiltIn];
  const turned = turnedInto({ facts: facts(['Course', 'Art'], ['Due', '14 March']) }, report, last, BLANKS);
  expect(turned).toMatchObject({ follows: 'report', numbering: 'sections', sheet: report.sheet! });
  expect(turned.facts).toContainEqual({ name: 'Course', value: 'Art' });
  expect(turned.facts.some(({ name }) => name === 'Due')).toBe(false);
  expect(turnedInto(turned, null, [], BLANKS)).toEqual({ follows: '', numbering: '', sheet: null, facts: [] });
  expect(homework).toMatchObject({ numbering: 'questions', sheet: { look: 'worksheet' } });
});

test('what a post has otherwise than its template is its own', () => {
  const was = rulesOf({ sheet: { look: 'worksheet', size: 12 }, numbering: 'questions', facts: [{ name: 'Course', value: '' }, { name: 'Name', value: '{author}' }] });
  const mine = { ...was, sheet: { look: 'worksheet', size: 10.5 } as const, facts: [{ name: 'Course', value: 'Physics' }, { name: 'Name', value: 'Ada' }] };
  expect(followed(mine, was, was, BLANKS)).toEqual({});
  expect(followed(mine, was, { ...was, sheet: { look: 'book', size: 9 } }, BLANKS)).toEqual({ sheet: { look: 'book', size: 10.5 } });
  expect(followed(mine, was, { ...was, numbering: 'sections' }, BLANKS)).toEqual({ numbering: 'sections' });
  expect(followed({ ...mine, numbering: '' }, was, { ...was, numbering: 'sections' }, BLANKS)).toEqual({});
  // Another name for one, one more, and one that is gone but was answered.
  expect(followed(mine, was, { ...was, facts: [{ name: 'Class', value: '' }, was.facts[1]!] }, BLANKS)).toEqual({ facts: [{ name: 'Class', value: 'Physics' }, { name: 'Name', value: 'Ada' }] });
  expect(followed(mine, was, { ...was, facts: [...was.facts, { name: 'Date', value: '{date}' }] }, BLANKS)).toEqual({ facts: [...mine.facts, { name: 'Date', value: 'March 4, 2026' }] });
  expect(followed(mine, was, { ...was, facts: [was.facts[1]!] }, BLANKS)).toEqual({ facts: [{ name: 'Name', value: 'Ada' }, { name: 'Course', value: 'Physics' }] });
});

test('drafts go along with their template, and what is out does not', () => {
  const { store } = at;
  change('week-kept', 'create', { keptAs: 'template', title: 'Week {n}', space: 'default', numbering: 'sections', facts: [{ name: 'Place', value: '' }] });
  for (const id of ['week-one', 'week-two']) change(id, 'create', { title: id, space: 'default', follows: 'week-kept', numbering: 'sections', facts: [{ name: 'Place', value: id }] });
  change('week-two', 'update', { numbering: '' });
  change('week-alone', 'create', { title: 'Alone', space: 'default', numbering: 'sections' });
  change('week-kept', 'update', { numbering: 'questions', sheet: { look: 'book' }, facts: [{ name: 'Place', value: '' }, { name: 'By', value: '' }] });
  expect(store.get('post', 'week-one')).toMatchObject({ numbering: 'questions', sheet: { look: 'book' }, facts: [{ name: 'Place', value: 'week-one' }, { name: 'By', value: '' }] });
  expect(store.get('post', 'week-two')).toMatchObject({ numbering: '', sheet: { look: 'book' } });
  expect(store.get('post', 'week-alone')).toMatchObject({ numbering: 'sections', sheet: null });
  change('week-one', 'update', { archivedAt: new Date().toISOString() });
  change('week-kept', 'update', { numbering: 'sections' });
  expect(store.get('post', 'week-one')).toMatchObject({ numbering: 'questions' });
  for (const id of ['week-kept', 'week-one', 'week-two', 'week-alone']) change(id, 'delete', {});
});

test('an agent writes homework as a person does', async () => {
  const wren = agent();
  const first = await ask(wren, 'create_post', { from: 'homework', sheet: { facts: { Course: 'Physics', 'Student number': '123' } }, markdown: '## Question 1. Limits {#sec:limits}\n\nOne.\n\n## Question 2. Sums\n\nSee [@sec:limits].' });
  const { id } = at.store.list('post').find(({ title }: Any) => title === 'Homework 1');
  // The number is in no text, or it would stand there twice.
  expect(await ask(wren, 'read_post', { post: id })).toMatchObject({ title: 'Homework 1', from: 'homework', sheet: { look: 'worksheet', numbering: 'questions', facts: { Course: 'Physics', 'Student number': '123', Due: '' } }, markdown: '## Limits {#sec:limits}\n\nOne.\n\n## Sums\n\nSee [@sec:limits].' });
  expect(JSON.stringify(first)).toContain('Homework 1');

  await ask(wren, 'create_post', { from: 'homework', lang: 'en' });
  const second = at.store.list('post').find(({ title }: Any) => title === 'Homework 2');
  expect(second.facts).toContainEqual({ name: 'Student number', value: '123' });
  // One answer changes, the others stay. Null takes one out.
  await ask(wren, 'set_post', { post: second.id, sheet: { facts: { due: '14 March', Course: null }, look: 'book' }, why: 'w' });
  expect((await ask(wren, 'read_post', { post: second.id })).sheet).toMatchObject({ look: 'book', numbering: 'questions', facts: { 'Student number': '123', Due: '14 March' } });
  expect(at.store.get('post', second.id).facts.some(({ name }: Any) => name === 'Course')).toBe(false);

  await ask(wren, 'set_post', { post: id, from: 'report', why: 'w' });
  expect(at.store.get('post', id)).toMatchObject({ title: 'Homework 1', follows: 'report', numbering: 'sections', sheet: { look: 'academic' } });
  expect(at.text(id)).toContain('Limits');
  await ask(wren, 'set_post', { post: id, from: '', why: 'w' });
  expect(at.store.get('post', id)).toMatchObject({ follows: '', numbering: '', sheet: null, facts: [] });

  for (const [sheet, why] of [[{}, 'numbering'], [{ numbering: 'roman' }, 'numbering'], [{ look: 'loud' }, 'look'], [{ facts: ['a'] }, 'facts']] as const) await expect(ask(wren, 'set_post', { post: id, sheet, why: 'w' })).rejects.toThrow(why);
  await expect(ask(wren, 'create_post', { markdown: 'A' })).rejects.toThrow('title');
  for (const one of [id, second.id]) change(one, 'delete', {});
});

test('an agent keeps one, finds it, and begins a post as it', async () => {
  const wren = agent();
  const kept = await ask(wren, 'create_post', { title: 'Week of {date}', markdown: '## Rain\n\nBy {author}.', excerpt: 'A week', kept_as: 'template' });
  const { id } = at.store.list('post').find(({ title }: Any) => title === 'Week of {date}');
  expect(JSON.stringify(kept)).toContain('template');
  // It is in no list of posts, and never goes out.
  expect((await ask(wren, 'list_posts', {})).posts ?? []).toEqual([]);
  const { posts } = await ask(wren, 'list_posts', { kept_as: 'template' });
  expect(posts).toMatchObject([{ id, kind: 'template' }]);
  expect(posts[0]).not.toHaveProperty('status');
  expect((await ask(wren, 'list_posts', { kept_as: 'snippet' })).posts).toEqual([]);
  await expect(ask(wren, 'publish_post', { post: id })).rejects.toThrow('never goes out');

  await ask(wren, 'create_post', { title: 'The first week', from: id });
  const first = at.store.list('post').find(({ title }: Any) => title === 'The first week');
  expect(first).toMatchObject({ excerpt: 'A week', status: 'draft' });
  expect(first.keptAs).toBeUndefined();
  expect(at.text(first.id)).toContain('Rain|By ');
  expect(at.text(first.id)).not.toContain('{author}');
  expect(at.text(id)).toContain('{author}');
  // What the owner begins in a space can start as one of them.
  const space = (set: object) => ask(wren, 'save_space', { space: 'default', ...set });
  expect(await space({ template: 'Week of {date}' })).toMatchObject({ template: 'Week of {date}' });
  expect(at.store.get('space', 'default').begins).toBe(id);
  expect(await space({ template: 'meeting' })).toMatchObject({ template: 'meeting' });
  await expect(space({ template: 'The first week' })).rejects.toThrow('no template');
  expect(await space({ template: '' })).toMatchObject({ template: '' });
  // Begun only as what is a template.
  await expect(ask(wren, 'create_post', { title: 'T', from: first.id })).rejects.toThrow('is no template');
});

test('what something is kept as stays, and nothing lies under it', () => {
  const { store } = at;
  expect(change('kept-one', 'create', { keptAs: 'snippet', title: 'Sign-off', space: 'default' })).not.toHaveProperty('refused');
  expect(change('plain-one', 'create', { title: 'Plain', space: 'default' })).not.toHaveProperty('refused');
  expect(change('odd-one', 'create', { keptAs: 'drawer', space: 'default' })).toHaveProperty('refused');
  expect(change('kept-one', 'update', { title: 'Goodbye' })).not.toHaveProperty('refused');
  expect(change('plain-one', 'update', { keptAs: 'template' })).toHaveProperty('refused');
  expect(change('plain-one', 'update', { under: 'kept-one' })).toHaveProperty('refused');
  expect(store.kindOf(store.get('post', 'kept-one'))).toBe('notes');
});

test('it is told apart in a copy of everything', async () => {
  const answer = await fetch(`${at.origin}/api/export`, { headers: { cookie: at.cookie } });
  expect(answer.status).toBe(200);
  const names = new TextDecoder('latin1').decode(await answer.arrayBuffer());
  expect(names).toMatch(/templates\/[^/]*\.md/u);
  expect(names).toMatch(/snippets\/[^/]*\.md/u);
});
